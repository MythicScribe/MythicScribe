import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { CompletionItem } from 'vscode-languageserver-types';
import { URI } from 'vscode-uri';

import { completionsAt } from '../../../src/core/completions';
import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import type { Attribute } from '../../../src/core/datasets/types/Attribute';
import { type FileTypeInfo } from '../../../src/core/fileType';
import { hoverAt } from '../../../src/core/hover';
import { findLinks } from '../../../src/core/links';
import { setLogger } from '../../../src/core/log';
import {
    fileTextOf,
    keysOfLines,
    linesOfKeys,
    readMechanicLine,
} from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';
import { quiet } from '../quietLogger';
import { checkoutRoot, shippedDatasets, shippedSigns } from '../shippedDatasets';
import { customDatasetFile } from '../testDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

const mobs = 'file:///w/MythicMobs/Mobs/a.yml';
const quests = 'file:///w/MythicMobs/Quests/q.yml';

/** A Custom dataset with the Object types `objective` and `reward`, whose sign is `$`. */
const questDataset: CustomDataset = {
    source: 'File',
    pathOrUrl: URI.file(
        path.join(checkoutRoot(), 'test/fixtures/datasets/good/object-types.mythicdatasets.json')
    ).toString(),
};

/** A Mechanic of a Custom dataset, with attributes of these names. */
function mechanic(name: string, attributes: string[] = []) {
    return {
        class: `Zzz${name}`,
        name: [name],
        description: `the ${name}`,
        link: '',
        attributes: attributes.map((attribute): Attribute => ({
            name: [attribute],
            description: '',
            default_value: null,
        })),
    };
}

/** An object of a type that the extension ships, after a sign of the type, as a line has it. */
interface ShippedObject {
    /** With no cursor in it. */
    written: string;
    /** With the cursor in its name. */
    withCursor: string;
    /** What `objectAt` says of it. */
    known: string;
}

/** The first object of the type in the shipped Datasets, after this sign, or after its shortest. */
function shippedObject(type: string, sign?: string): ShippedObject {
    const [[first]] = Object.values(shippedDatasets().objects[type]);
    const [name] = first.name;
    const [shortest] = shippedSigns(type).sort((a, b) => a.length - b.length);
    const start = sign ?? shortest;
    return {
        written: start + name,
        withCursor: `${start}${name[0]}|${name.substring(1)}`,
        known: `${type}:${name} known`,
    };
}

/** The shipped signs of a type that completions offer for it: those that no shorter one starts. */
function offeredSigns(type: string): string[] {
    const signs = shippedSigns(type);
    return signs.filter((sign) => !signs.some((other) => other !== sign && sign.startsWith(other)));
}

/** The labels, in the order that the tests compare them in. */
function sorted(...labels: string[]): string[] {
    return labels.sort((a, b) => a.localeCompare(b));
}

// The Object types of the Datasets that the extension ships, and those that Custom datasets add,
// read by the loader as activate() reads them.
suite('Object types', () => {
    let folder: string;
    let customDatasets: CustomDataset[] = [];
    let warnings: string[] = [];
    /** The warnings that show a message, as those that are not `silent` do. */
    let shownWarnings: string[] = [];
    let errors: string[] = [];

    suiteSetup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        setSettings(
            defaultSettings({
                customDatasets: () => Promise.resolve(customDatasets),
                checkLevel: () => 'warning',
            })
        );
    });

    suiteTeardown(async function () {
        this.timeout(60000);
        setLogger(quiet);
        setSettings(defaultSettings());
        await readAndUseDatasets(nodeDatasetHost(folder));
        fs.rmSync(folder, { recursive: true });
    });

    /** Loads the shipped Datasets with these Custom datasets, as the extension does. */
    async function load(...entries: CustomDataset[]): Promise<void> {
        customDatasets = entries;
        [warnings, shownWarnings, errors] = [[], [], []];
        setLogger({
            ...quiet,
            warn: (message, options) => {
                warnings.push(message);
                if (!options?.silent) {
                    shownWarnings.push(message);
                }
            },
            error: (error, message) => errors.push(`${message}: ${String(error)}`),
        });
        assert.ok(await readAndUseDatasets(nodeDatasetHost(folder)));
        setLogger(quiet);
    }

    /** A Custom dataset of a file with these Datasets. */
    function custom(name: string, datasets: Datasets): CustomDataset {
        const file = path.join(folder, name);
        fs.writeFileSync(file, JSON.stringify(customDatasetFile(datasets)));
        return { source: 'File', pathOrUrl: URI.file(file).toString() };
    }

    /** The one line of the log that names this place of a Custom dataset as left out, and no error. */
    function assertLeftOut(place: string, why: RegExp): void {
        const found = warnings.filter((warning) =>
            warning.includes(` has ${place}, which is left out`)
        );
        assert.strictEqual(found.length, 1, `${place} in ${warnings.join('\n')}`);
        assert.match(found[0], why);
        assert.deepStrictEqual(shownWarnings, []);
        assert.deepStrictEqual(errors, []);
    }

    function fileTypeOf(uri: string): FileTypeInfo {
        const fileType = datasetsInUse().fileTypes.getFileType(uri);
        assert.ok(fileType, `${uri} has no file type`);
        return fileType;
    }

    /** The object at the `|`, as `type:name`, with `known` after it when a Dataset has it. */
    function objectAt(textWithCursor: string, uri = mobs): string | undefined {
        const { text, offset } = splitCursor(textWithCursor);
        const here = readMechanicLine(text, offset, linesOfKeys(fileTypeOf(uri)), new NodeStore());
        const object = here?.on === 'object' ? here.object : undefined;
        return object && `${object.type}:${object.name}${object.mechanic ? ' known' : ''}`;
    }

    /** The object at the `|` of an entry of `Objectives` of a quest. */
    const inObjectives = (line: string) => objectAt(`a:\n  Objectives:\n  - ${line}`, quests);
    /** The key of a mob that holds lines of AI goals. */
    function goalsKey(): string {
        const [key] = keysOfLines(fileTypeOf(mobs), 'aigoal');
        assert.ok(key, 'a mob has lines of AI goals');
        return key;
    }
    /** The object at the `|` of an entry of `Skills` of a mob. */
    const inSkills = (line: string) => objectAt(`a:\n  Skills:\n  - ${line}`);

    function itemsAt(textWithCursor: string, trigger?: string, uri = mobs): CompletionItem[] {
        const { text, offset } = splitCursor(textWithCursor);
        return completionsAt(text, offset, fileTypeOf(uri), trigger, new NodeStore()) ?? [];
    }

    /** The labels of the completions at the end of an entry of `Objectives` of a quest, sorted. */
    function offeredInObjectives(line: string, trigger?: string): string[] {
        const items = itemsAt(`a:\n  Objectives:\n  - ${line}|`, trigger, quests);
        return sorted(...items.map(({ label }) => label));
    }

    /** The Findings of a text, as `check: message` up to its first stop. */
    function findings(text: string, uri: string): string[] {
        const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
        assert.ok(fileType, `${uri} is no file of Nodes`);
        const store = new NodeStore();
        store.replaceDocument(uri, fileType, text);
        return store
            .findingsOf(uri)
            .map(({ check, message }) => `${check}: ${message.split('.')[0]}`);
    }

    suite('of the shipped Datasets', () => {
        suiteSetup(function () {
            this.timeout(60000);
            return load();
        });

        test('`?@` and `?@!` start a condition, as the other signs of one do', () => {
            const signs = shippedSigns('condition');
            assert.ok(signs.includes('?@') && signs.includes('?@!'), signs.join(' '));
            for (const sign of signs) {
                const { withCursor, known } = shippedObject('condition', sign);
                assert.strictEqual(inSkills(`damage{a=1} ${withCursor}{h=>10}`), known, sign);
            }
        });

        test('in a list that no Schema knows, every sign starts an object', () => {
            const read = (line: string) => objectAt(`a:\n  Zzz:\n  - ${line}`);
            const targeter = shippedObject('targeter');
            const trigger = shippedObject('trigger');
            assert.strictEqual(
                read(`x{a=1} ${targeter.withCursor} ${trigger.written}:20`),
                targeter.known
            );
            assert.strictEqual(
                read(`x{a=1} ${targeter.written} ${trigger.withCursor}:20`),
                trigger.known
            );
            for (const sign of shippedSigns('condition')) {
                const { withCursor, known } = shippedObject('condition', sign);
                assert.strictEqual(read(`x{a=1} ${withCursor}{h=>10}`), known, sign);
            }
        });

        test('in a value, only the sign of a targeter starts an object', () => {
            const inValue = (type: string) =>
                inSkills(`damage{a=${shippedObject(type).withCursor}}`);
            assert.strictEqual(inValue('targeter'), shippedObject('targeter').known);
            assert.strictEqual(inValue('trigger'), undefined);
            assert.strictEqual(inValue('condition'), undefined);
        });
    });

    suite('of a Custom dataset', () => {
        suiteSetup(function () {
            this.timeout(60000);
            return load(questDataset);
        });

        test('a line of its Object type is read, with what follows it', () => {
            assert.strictEqual(inObjectives('ki|ll{mob=A} $money{a=50}'), 'objective:kill known');
            assert.strictEqual(inObjectives('kill{mob=A} $mon|ey{a=50}'), 'reward:money known');
            for (const type of ['targeter', 'condition']) {
                const { withCursor, known } = shippedObject(type);
                assert.strictEqual(inObjectives(`kill{mob=A} ${withCursor}{r=20}`), known);
            }
        });

        test('what does not follow its Object type is no object there', () => {
            const { withCursor } = shippedObject('trigger');
            assert.strictEqual(inObjectives(`kill{mob=A} ${withCursor}:20`), undefined);
            assert.strictEqual(inSkills('damage{a=1} $mon|ey'), undefined);
        });

        test('a hover on an object of it has its title, its description and its attributes', () => {
            const { text, offset } = splitCursor(
                'A:\n  Objectives:\n  - kill{mob=B} $mon|ey{a=50}\n'
            );
            const hover = hoverAt(text, offset, fileTypeOf(quests), new NodeStore(), quests);
            const markdown = (hover?.contents ?? []).join('\n');
            assert.match(markdown, /### \[Reward\]/);
            assert.match(markdown, /Gives money/);
            assert.match(markdown, /amount/);
        });

        test('its objects complete after the dash, and after its sign, typed or not', () => {
            assert.deepStrictEqual(offeredInObjectives('', ' '), ['kill']);
            assert.deepStrictEqual(offeredInObjectives('kill{mob=A} $', '$'), ['money']);
            assert.deepStrictEqual(offeredInObjectives('kill{mob=A} $mo'), ['money']);
            assert.deepStrictEqual(offeredInObjectives('kill{mob=A} $money{'), ['amount, a']);
        });

        test('after an object, the signs of what follows its type, and no second targeter', () => {
            const conditions = offeredSigns('condition');
            assert.deepStrictEqual(
                offeredInObjectives('kill{mob=A} ', ' '),
                sorted(...conditions, ...offeredSigns('targeter'), '$')
            );
            for (const type of ['targeter', 'condition']) {
                const { written } = shippedObject(type);
                assert.deepStrictEqual(
                    offeredInObjectives(`kill{mob=A} ${written}{r=20} `, ' '),
                    sorted(...conditions, '$')
                );
            }
        });

        test('the item of a sign says what it adds, and what the sign means', () => {
            const reward = itemsAt('a:\n  Objectives:\n  - kill{mob=A} |', ' ', quests).find(
                ({ label }) => label === '$'
            );
            assert.strictEqual(reward?.detail, 'Add a reward to the objective line');
            assert.strictEqual(reward.documentation, 'Given when the objective is done');
        });

        test('a name of it that no Dataset knows is a Finding, in the words of its title', () => {
            assert.deepStrictEqual(
                findings('A:\n  Objectives:\n  - kill $mony{a=50}\n  - kil $money\n', quests),
                ['unknown-name: Unknown reward `mony`', 'unknown-name: Unknown objective `kil`']
            );
        });

        test('an attribute of it names a Node: a Link', () => {
            const text = 'A:\n  Objectives:\n  - kill{mob=SkeletonKing} @PIR{r=20} $money{a=50}\n';
            assert.deepStrictEqual(
                findLinks(fileTextOf(text, fileTypeOf(quests), new NodeStore())).map(
                    ({ nodeKinds, name }) => ({
                        nodeKinds,
                        name,
                    })
                ),
                [{ nodeKinds: ['mob'], name: 'SkeletonKing' }]
            );
        });

        test('a built-in type that it adds a follower to keeps what it had', () => {
            const read = (line: string) => objectAt(`a:\n  ${goalsKey()}:\n  - ${line}`);
            const { withCursor, known } = shippedObject('targeter');
            assert.strictEqual(read('1 meleeattack $mon|ey'), 'reward:money known');
            assert.strictEqual(read(`1 meleeattack ${withCursor}`), known);
        });

        test('a new set of Datasets without it has none of it', async function () {
            this.timeout(60000);
            assert.deepStrictEqual(fileTypeOf(quests).lineKeys('objective'), ['Objectives']);
            await load();
            try {
                assert.strictEqual(datasetsInUse().registries.of('reward'), undefined);
                assert.strictEqual(datasetsInUse().fileTypes.getFileType(quests), undefined);
                assert.deepStrictEqual(datasetsInUse().schemas.lineKeys('quest', 'objective'), []);
                // Any sign starts an object there, and `$` is none any more.
                assert.strictEqual(objectAt('a:\n  Zzz:\n  - x $mon|ey'), undefined);
                assert.strictEqual(
                    objectAt(`a:\n  ${goalsKey()}:\n  - meleeattack $mon|ey`),
                    undefined
                );
                assert.deepStrictEqual(itemsAt(`a:\n  ${goalsKey()}:\n  - meleeattack |`, ' '), []);
            } finally {
                await load(questDataset);
            }
        });
    });

    /** Two Object types, in one file: `zzzgift` starts with the signs given. */
    const gift = (signs: Record<string, string>): Datasets => ({
        objectTypes: {
            mechanic: { followedBy: ['zzzgift'] },
            zzzgift: { title: 'gift', signs },
        },
        objects: { zzzgift: { Zzz: [mechanic('coin', ['amount'])] } },
    });

    test('a Custom Object type can follow a mechanic, and takes nothing from its line', async function () {
        this.timeout(60000);
        await load(custom('gift.json', gift({ '+': '' })));

        const { written, withCursor, known } = shippedObject('targeter');
        assert.strictEqual(
            inSkills(`damage{a=1} ${written} +co|in{amount=1}`),
            'zzzgift:coin known'
        );
        assert.strictEqual(inSkills(`damage{a=1} ${withCursor} +coin`), known);
        const labels = itemsAt('a:\n  Skills:\n  - damage{a=1} |', ' ').map(({ label }) => label);
        const builtIn = shippedDatasets().objectTypes.mechanic.followedBy!.flatMap(offeredSigns);
        assert.deepStrictEqual(sorted(...labels), sorted(...builtIn, '+'));
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('the longest sign wins, whichever type it is of', async function () {
        this.timeout(60000);
        await load(custom('longest.json', gift({ '?$': '' })));

        assert.strictEqual(inSkills('damage ?$co|in'), 'zzzgift:coin known');
        const { withCursor, known } = shippedObject('condition', '?');
        assert.strictEqual(inSkills(`damage ${withCursor}`), known);
        const labels = itemsAt('a:\n  Skills:\n  - damage ?|', '?').map(({ label }) => label);
        assert.ok(labels.includes('$'), 'the rest of `?$` is offered after `?`');
    });

    test('a sign that another type has stays with that type, and the log names the other', async function () {
        this.timeout(60000);
        await load(
            custom('taken.json', gift({ '@': '', $: '' })),
            custom('later.json', { objectTypes: { zzzlater: { signs: { $: '' } } } })
        );

        assertLeftOut('objectTypes.zzzgift.signs.@', /it is a sign of targeter/);
        assertLeftOut('objectTypes.zzzlater.signs.$', /it is a sign of zzzgift/);
        const { withCursor, known } = shippedObject('targeter', '@');
        assert.strictEqual(inSkills(`damage ${withCursor}`), known);
        assert.strictEqual(inSkills('damage $co|in'), 'zzzgift:coin known');
    });

    test('a sign with a letter, or with a character that a line has for something else, is left out and logged', async function () {
        this.timeout(60000);
        const left = ['$a', '=', '<', '%', '.', '-', ''];
        await load(
            custom(
                'letters.json',
                gift(Object.fromEntries([...left, '$'].map((sign) => [sign, ''])))
            )
        );

        for (const sign of left) {
            assertLeftOut(`objectTypes.zzzgift.signs.${sign}`, /a sign is made of/);
        }
        assert.strictEqual(inSkills('damage $aco|in'), 'zzzgift:acoin');
        assert.strictEqual(inSkills('damage =5|0%'), undefined);
    });

    test('a type with a capital in its name, and a follower that is no type, are left out and logged', async function () {
        this.timeout(60000);
        await load(
            custom('names.json', {
                objectTypes: {
                    ZzzCapital: { signs: { $: '' } },
                    zzztask: { followedBy: ['condition', 'zzznosuch'] },
                },
            })
        );

        assertLeftOut('objectTypes.ZzzCapital', /lower-case letters and digits/);
        assertLeftOut('objectTypes.zzztask.followedBy', /no Object type is called zzznosuch/);
        assert.strictEqual(datasetsInUse().registries.of('ZzzCapital'), undefined);
        assert.ok(datasetsInUse().registries.of('zzztask'));
    });

    test('the Mechanics, the signs and the followers of a type can be in files before the one that has it', async function () {
        this.timeout(60000);
        const child = { ...mechanic('child'), extends: 'zzzlate:ZzzParent' };
        await load(
            custom('first.json', {
                objects: {
                    mechanic: { Zzz: [child] },
                    zzzlate: { Zzz: [{ ...mechanic('parent', ['ofparent']), class: 'ZzzParent' }] },
                },
                objectTypes: { mechanic: { followedBy: ['zzzlate'] } },
            }),
            custom('last.json', {
                objectTypes: { zzzlate: { title: 'late one', signs: { $: '' } } },
            })
        );

        assert.strictEqual(inSkills('damage $par|ent'), 'zzzlate:parent known');
        assert.ok(
            datasetsInUse()
                .registries.of('mechanic')
                ?.getMechanicByName('child')
                ?.getAttributeByName('ofparent'),
            'a Mechanic extends one of the type'
        );
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('a type without a title is called by its name', async function () {
        this.timeout(60000);
        await load(
            custom('untitled.json', {
                objectTypes: {
                    mechanic: { followedBy: ['zzzuntitled'] },
                    zzzuntitled: { signs: { $: '' } },
                },
            })
        );

        assert.deepStrictEqual(findings('A:\n  Skills:\n  - damage{a=1} $x\n', mobs), [
            'unknown-name: Unknown zzzuntitled `x`',
        ]);
    });

    test('of a built-in type, a Custom dataset changes no title, no `once` and no `inValues`', async function () {
        this.timeout(60000);
        await load(
            custom('builtin.json', {
                objectTypes: {
                    condition: { title: 'check', once: true, inValues: true },
                    targeter: { once: false },
                },
            })
        );

        const { written, withCursor } = shippedObject('condition');
        assert.strictEqual(inSkills(`damage{a=${withCursor}}`), undefined);
        assert.deepStrictEqual(findings('A:\n  Skills:\n  - damage{a=1} ?zzznosuch\n', mobs), [
            'unknown-name: Unknown condition `zzznosuch`',
        ]);
        const after = (line: string) =>
            itemsAt(`a:\n  Skills:\n  - ${line} |`, ' ').map(({ label }) => label);
        assert.deepStrictEqual(after(`damage ${written}`), offeredSigns('condition'));
        const targeters = offeredSigns('targeter');
        const afterTargeter = after(`damage ${shippedObject('targeter').written}`);
        assert.ok(afterTargeter.length > 0);
        assert.ok(!afterTargeter.some((label) => targeters.includes(label)));
    });

    test('the lines of a list that are of no Object type are logged, and are no Mechanic lines', async function () {
        this.timeout(60000);
        await load(
            custom('lines.json', {
                schemas: {
                    mob: { ZzzLines: { type: 'list', lines: 'zzznosuch', description: '' } },
                },
                objects: {
                    mechanic: {
                        Zzz: [
                            {
                                ...mechanic('holder'),
                                attributes: [
                                    {
                                        name: ['zzzin'],
                                        type: 'list',
                                        lines: 'zzznosuch',
                                        description: '',
                                        default_value: null,
                                    },
                                ],
                            },
                        ],
                    },
                },
            })
        );

        for (const of of ['A list of the Schema mob', 'The attribute zzzin of Zzzholder']) {
            const line = `${of} has lines of zzznosuch, which is no Object type`;
            assert.ok(
                warnings.some((warning) => warning.startsWith(line)),
                warnings.join('\n')
            );
        }
        assert.strictEqual(inSkills('holder{zzzin=[ - dam|age ]}'), 'undefined:damage');
        assert.deepStrictEqual(shownWarnings, []);
        assert.deepStrictEqual(findings('A:\n  ZzzLines:\n  - nosuch{a=1}\n', mobs), []);
    });

    test('a list in a value has the lines of the Object type that its attribute says', async function () {
        this.timeout(60000);
        const list: Attribute = {
            name: ['gifts'],
            type: 'list',
            lines: 'zzzgift',
            description: '',
            default_value: null,
        };
        const datasets = gift({ $: '' });
        await load(
            custom('inavalue.json', {
                ...datasets,
                objects: {
                    ...datasets.objects,
                    mechanic: { Zzz: [{ ...mechanic('give'), attributes: [list] }] },
                },
            })
        );

        assert.strictEqual(inSkills('give{gifts=[ - co|in{amount=1} ]}'), 'zzzgift:coin known');
        const [item] = itemsAt('a:\n  Skills:\n  - give{gifts=[|', '[');
        assert.strictEqual(item.label, 'Gifts');
        assert.strictEqual(item.detail, 'Generate the syntax for a list of gifts');
    });

    test('a Lambda Mechanic that extends a Mechanic of a type stops no set of Datasets without the type', async function () {
        this.timeout(60000);
        const store = new NodeStore();
        await load(questDataset);
        const skills = 'file:///w/MythicMobs/Skills/lambda.yml';
        store.replaceDocument(
            skills,
            datasetsInUse().fileTypes.getNodeFileType(skills)!,
            '# @mechanic\n# @extend objective:Kill\nSlay:\n  Skills:\n  - delay 1\n'
        );
        const slay = () =>
            datasetsInUse().registries.of('mechanic')?.mechanicNamed('skill:Slay', store);
        assert.ok(slay()?.getAttributeByName('mob'));

        await load();

        assert.deepStrictEqual(errors, []);
        assert.strictEqual(datasetsInUse().registries.of('objective'), undefined);
        assert.deepStrictEqual(slay()?.getAttributes(), []);
    });
});
