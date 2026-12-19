import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { URI } from 'vscode-uri';

import { completionsAt } from '../../../src/core/completions';
import { onDidPutInUse, readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import { getLogger, setLogger } from '../../../src/core/log';
import { findLinks } from '../../../src/core/links';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { type NodeFile, NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { readNodes } from '../../../src/core/mythicnodes/readNodes';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { drawsFromEveryNodeOf } from '../../../src/core/datasets/composedEnums';

const skills = 'file:///w/MythicMobs/Skills/lambda.yml';
/** A metaskill that says it is a mechanic, with one parameter. */
const fireStrike = [
    '# @mechanic',
    '# Strikes with fire.',
    '# @param {number} power How hard',
    'FireStrike:',
    '  Skills:',
    '  - damage{amount=<skill.power>}',
    '',
].join('\n');

// The Datasets that the extension ships, loaded as activate() loads them, and a store of plain
// text, as the extension's.
suite('Lambda Mechanics and a new set of Datasets', () => {
    let storage: string;
    let customDatasets: CustomDataset[];
    let store: NodeStore;
    let stopReadingAgain: () => void;

    /** Loads a new set of Datasets, as adding or removing a Custom dataset does. */
    async function reload(): Promise<void> {
        assert.ok(await readAndUseDatasets(nodeDatasetHost(storage)), 'a later load replaced it');
    }

    /** The mechanics in use. */
    function mechanics() {
        return datasetsInUse().registries.of('mechanic')!;
    }

    /** Reads a document into the store with the file type that its path has now. */
    function read(uri: string, text: string): void {
        const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
        assert.ok(fileType, `${uri} is no file of Nodes`);
        store.replaceDocument(uri, fileType, text);
    }

    suiteSetup(async function () {
        this.timeout(60000);
        storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        customDatasets = [];
        setSettings(
            defaultSettings({
                customDatasets: () => Promise.resolve(customDatasets),
                checkLevel: () => 'warning',
            })
        );
        await reload();
    });

    suiteTeardown(async function () {
        this.timeout(60000);
        customDatasets = [];
        await reload();
        setSettings(defaultSettings());
        fs.rmSync(storage, { recursive: true });
    });

    // As the extension does: the store gives each read its Lambda Mechanics, and reads its
    // documents again when a new set of Datasets is put in use.
    setup(() => {
        store = new NodeStore();
        stopReadingAgain = onDidPutInUse(() =>
            store.readAllAgain((uri) => datasetsInUse().fileTypes.getNodeFileType(uri))
        );
    });

    teardown(async function () {
        this.timeout(60000);
        stopReadingAgain();
        if (customDatasets.length > 0) {
            customDatasets = [];
            await reload();
        }
    });

    /** Adds a Custom dataset of the Enum `material` with one more value. */
    function addCustomMaterial(value: string): void {
        const file = path.join(storage, 'material.json');
        fs.writeFileSync(
            file,
            JSON.stringify({ version: 2, data: { [value]: { description: '' } } })
        );
        customDatasets = [
            { elementType: 'Enum', source: 'File', pathOrUrl: URI.file(file).toString() },
        ];
    }

    test('a metaskill with an @mechanic comment is a mechanic', () => {
        read(skills, fireStrike);

        const mechanic = mechanics().mechanicNamed('skill:FireStrike', store);
        assert.strictEqual(mechanic?.description, 'Strikes with fire.');
        assert.deepStrictEqual(
            mechanic.getMyAttributes().map(({ name }) => name[0]),
            ['power']
        );
    });

    test('a mechanic whose parameter lists its values offers them, and leaves the Enums in use as they were', () => {
        const before = datasetsInUse().enums.getEnumList();
        read(
            skills,
            [
                '# @mechanic',
                '# @param {zzzfire,zzzice} element What it strikes with',
                'ElementStrike:',
                '  Skills:',
                '  - delay 1',
                '',
            ].join('\n')
        );

        const element = mechanics()
            .mechanicNamed('skill:ElementStrike', store)
            ?.getAttributeByName('element');
        assert.deepStrictEqual([...element!.enum!.getDataset(store).keys()], ['zzzfire', 'zzzice']);
        assert.deepStrictEqual(datasetsInUse().enums.getEnumList(), before);
    });

    // MythicMobs reads `meta:Name`, in any case, as `skill:Name`. The plain `skill` mechanic has
    // an attribute `power` too, with many others: only the Lambda Mechanic has `power` alone.
    test('a line names it with `skill:` or `meta:`, in any case', () => {
        read(skills, fireStrike);

        for (const prefix of ['skill:', 'SKILL:', 'Skill:', 'meta:', 'META:', 'Meta:']) {
            const text = `a:\n  Skills:\n  - ${prefix}FireStrike{`;
            const offered =
                completionsAt(
                    text,
                    text.length,
                    datasetsInUse().fileTypes.getFileType(skills),
                    '{',
                    store
                ) ?? [];
            assert.deepStrictEqual(
                offered.map(({ label }) => label),
                ['power'],
                prefix
            );
        }
    });

    test('`skill:` or `meta:` before its name is a Link to the metaskill, and keeps its attributes', () => {
        read(skills, fireStrike);

        for (const prefix of ['skill:', 'meta:']) {
            const text = `a:\n  Skills:\n  - ${prefix}FireStrike{power=2}`;
            const skillLinks = findLinks(
                fileTextOf(text, datasetsInUse().fileTypes.getFileType(skills)!, store)
            )
                .filter(({ kind }) => kind === 'skill')
                .map(({ nodeKinds, name, start, end }) => {
                    assert.strictEqual(text.substring(start, end), name);
                    return `${nodeKinds.join('|')} ${name}`;
                });
            assert.deepStrictEqual(skillLinks, ['metaskill FireStrike'], prefix);
            const attributes = `a:\n  Skills:\n  - ${prefix}FireStrike{`;
            const offered = completionsAt(
                attributes,
                attributes.length,
                datasetsInUse().fileTypes.getFileType(skills),
                '{',
                store
            );
            assert.deepStrictEqual(
                offered?.map(({ label }) => label),
                ['power'],
                prefix
            );
        }
    });

    test('it stays a mechanic, of the new registry, when a new set of Datasets is in use (B5)', async function () {
        this.timeout(60000);
        read(skills, fireStrike);

        addCustomMaterial('CUSTOMSTONE');
        await reload();

        const mechanic = mechanics().mechanicNamed('skill:FireStrike', store);
        assert.ok(mechanic, 'the Lambda Mechanic is lost');
        assert.strictEqual(mechanic.registry, mechanics());
        assert.ok(
            mechanics().mechanicsWith(store).includes(mechanic),
            'the registry does not list it'
        );
    });

    test('one that extends a registry that does not exist stops no new set of Datasets', async function () {
        this.timeout(60000);
        const broken = 'file:///w/MythicMobs/Skills/broken.yml';
        read(broken, '# @mechanic\n# @extend nosuch:Foo\nBroken:\n  Skills:\n  - delay 1\n');
        read(skills, fireStrike);

        await reload();

        assert.deepStrictEqual(
            mechanics()
                .mechanicNamed('skill:Broken', store)
                ?.getAttributes()
                .map(({ name }) => name[0]),
            []
        );
        assert.deepStrictEqual(
            mechanics()
                .mechanicNamed('skill:FireStrike', store)
                ?.getMyAttributes()
                .map(({ name }) => name[0]),
            ['power']
        );
    });

    test('forgetting the document takes it away', () => {
        read(skills, fireStrike);
        store.forgetDocument(skills);

        assert.strictEqual(mechanics().mechanicNamed('skill:FireStrike', store), undefined);
    });

    test('a new set of Datasets reads the store again: its Links use the Built-in names of the set', async function () {
        this.timeout(60000);
        const mobs = 'file:///w/MythicMobs/Mobs/rider.yml';
        read(mobs, 'Rider:\n  Variables:\n    # @item\n    drop: CUSTOMSTONE\n');
        const findings = () => store.findingsOf(mobs).map(({ message }) => message);
        assert.deepStrictEqual(findings(), ['Unresolved item at Rider -> CUSTOMSTONE']);

        addCustomMaterial('CUSTOMSTONE');
        await reload();

        assert.deepStrictEqual(findings(), []);
    });

    // `Runner`, a Lambda Mechanic whose `run` names a metaskill, and the lines that call it: one
    // that names a metaskill no file defines has a Finding only where the line is read as calling
    // the Lambda, not the plain `skill`.
    const runnerUri = 'file:///w/MythicMobs/Skills/runner.yml';
    const callerUri = 'file:///w/MythicMobs/Skills/caller.yml';
    const unresolved = 'Unresolved metaskill at Caller -> NoSuchSkill';

    /**
     * `Runner`, a metaskill whose `run` is of the type, by default the shipped Enum of every
     * metaskill, with the description, and a Lambda Mechanic unless `mechanic` is false; and
     * `Target`, one to run.
     */
    function runner({
        run,
        about = 'The metaskill to run',
        mechanic = true,
    }: { run?: string; about?: string; mechanic?: boolean } = {}): string {
        const metaskills = [...datasetsInUse().enums.enums.keys()].find((name) =>
            drawsFromEveryNodeOf(datasetsInUse().enums, name, 'metaskill')
        );
        assert.ok(metaskills, 'a shipped Enum holds every metaskill');
        return [
            ...(mechanic ? ['# @mechanic', `# @param {${run ?? metaskills}} run ${about}`] : []),
            'Runner:',
            '  Skills:',
            '  - skill{s=<skill.run>} @self',
            'Target:',
            '  Skills:',
            '  - delay 1',
            '',
        ].join('\n');
    }

    const caller = [
        'Caller:',
        '  Skills:',
        '  - skill:Runner{run=Target} @self',
        '  - skill:Runner{run=NoSuchSkill} @self',
        '',
    ].join('\n');

    function document(uri: string, text: string): NodeFile {
        const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
        assert.ok(fileType, `${uri} is no file of Nodes`);
        return { uri, fileType, text };
    }

    /**
     * A store that reads the caller, the first time, with the Lambda Mechanics of another store
     * that holds `runnerText` alone, and every other document with its own.
     */
    function readingCallerFirstWith(runnerText: string): NodeStore {
        const elsewhere = new NodeStore();
        const { fileType } = document(runnerUri, runnerText);
        elsewhere.replaceDocument(runnerUri, fileType, runnerText);
        let first = true;
        return new NodeStore({
            read: (text, type, uri, nodes) => {
                const withElsewhere = first && uri === callerUri;
                first &&= !withElsewhere;
                return readNodes(text, type, uri, withElsewhere ? elsewhere : nodes);
            },
        });
    }

    /** The messages of the Findings of every document of the store. */
    function allFindings(): string[] {
        return [runnerUri, callerUri].flatMap((uri) =>
            store.findingsOf(uri).map(({ message }) => message)
        );
    }

    suite('a scan knows every Lambda Mechanic before it reads any Link', () => {
        test('with the Lambda in a document read before the caller', () => {
            store.replaceAll([document(runnerUri, runner()), document(callerUri, caller)]);

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test("with the Lambda in the caller's own document", () => {
            store.replaceAll([document(callerUri, `${runner()}${caller}`)]);

            assert.deepStrictEqual(
                store.findingsOf(callerUri).map(({ message }) => message),
                [unresolved]
            );
        });

        test('with the Lambda in a document read after the caller', () => {
            store.replaceAll([document(callerUri, caller), document(runnerUri, runner())]);

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test('read again, with the Lambda in a document read after the caller', () => {
            read(callerUri, caller);
            read(runnerUri, runner());

            store.readAllAgain((uri) => datasetsInUse().fileTypes.getNodeFileType(uri));

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });
    });

    suite('an edit that changes a Lambda Mechanic reads again the lines that call it', () => {
        test('in another document, when the Lambda comes', () => {
            read(callerUri, caller);
            read(runnerUri, runner());

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test('in another document that calls it `META:`, when the Lambda comes', () => {
            read(callerUri, caller.replaceAll('skill:', 'META:'));
            read(runnerUri, runner());

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test('in another document, when the Lambda changes', () => {
            read(runnerUri, runner({ run: 'number' }));
            read(callerUri, caller);
            assert.deepStrictEqual(allFindings(), []);

            read(runnerUri, runner());

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test('in another document, when the Lambda goes', () => {
            read(runnerUri, runner());
            read(callerUri, caller);
            assert.deepStrictEqual(allFindings(), [unresolved]);

            read(runnerUri, runner({ mechanic: false }));

            assert.deepStrictEqual(allFindings(), []);
        });

        test('in another document, when the document of the Lambda is forgotten', () => {
            read(runnerUri, runner());
            read(callerUri, caller);

            store.forgetDocument(runnerUri);

            assert.deepStrictEqual(allFindings(), [
                'Unresolved metaskill at Caller -> Runner',
                'Unresolved metaskill at Caller -> Runner',
            ]);
        });

        test("in the Lambda's own document, on its first read", () => {
            read(callerUri, `${runner()}${caller}`);

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        test("in the Lambda's own document, on the edit that takes the Lambda away", () => {
            read(callerUri, `${runner()}${caller}`);

            read(callerUri, `${runner({ mechanic: false })}${caller}`);

            assert.deepStrictEqual(allFindings(), []);
        });

        test('a document read again keeps the place of its Nodes among those of their names', () => {
            const otherUri = 'file:///w/MythicMobs/Skills/other.yml';
            const shared = 'Shared:\n  Skills:\n  - delay 1\n';
            read(callerUri, `${caller}${shared}`);
            read(otherUri, shared);

            read(runnerUri, runner());

            assert.deepStrictEqual(allFindings(), [unresolved]);
            assert.deepStrictEqual(
                store.getNodes('metaskill', 'Shared').map(({ uri }) => uri),
                [callerUri, otherUri]
            );
        });

        test('an edit that changes no Lambda reads no other document again', () => {
            // The caller is read with the Lambda Mechanics of another store, whose `Runner` names
            // a metaskill: read again, it would have no Finding.
            store = readingCallerFirstWith(runner());
            read(runnerUri, runner({ run: 'number' }));
            read(callerUri, caller);
            assert.deepStrictEqual(allFindings(), [unresolved]);

            read(runnerUri, runner({ run: 'number' }).replace('delay 1', 'delay 2'));

            assert.deepStrictEqual(allFindings(), [unresolved]);
        });

        // `Runner` extends `Base`, both Lambdas, in two documents: an edit of `Base` alone gives
        // `Runner` an attribute, which the caller uses.
        suite('in another document, when a Lambda that it extends changes', () => {
            const baseUri = 'file:///w/MythicMobs/Skills/base.yml';

            /** `Base`, a Lambda Mechanic, with a `run` of every metaskill if `run` is true. */
            function base(run: boolean): string {
                const metaskills = [...datasetsInUse().enums.enums.keys()].find((name) =>
                    drawsFromEveryNodeOf(datasetsInUse().enums, name, 'metaskill')
                );
                return [
                    '# @mechanic',
                    ...(run ? [`# @param {${metaskills}} run The metaskill to run`] : []),
                    'Base:',
                    '  Skills:',
                    '  - delay 1',
                    '',
                ].join('\n');
            }

            /** `Runner`, a Lambda Mechanic that extends `Base`, through `Middle` if `through`. */
            function extending(through: boolean): string {
                return [
                    ...(through
                        ? ['# @mechanic', '# @extend λBase', 'Middle:', '  Skills:', '  - delay 1']
                        : []),
                    '# @mechanic',
                    `# @extend ${through ? 'λMiddle' : 'λBase'}`,
                    'Runner:',
                    '  Skills:',
                    '  - delay 1',
                    'Target:',
                    '  Skills:',
                    '  - delay 1',
                    '',
                ].join('\n');
            }

            /** The Findings of the caller, were the workspace read again. */
            function findingsReadAgain(through: boolean): string[] {
                const again = new NodeStore();
                again.replaceAll([
                    document(baseUri, base(true)),
                    document(runnerUri, extending(through)),
                    document(callerUri, caller),
                ]);
                return again.findingsOf(callerUri).map(({ message }) => message);
            }

            for (const through of [false, true]) {
                test(through ? 'through another Lambda' : 'directly', () => {
                    read(baseUri, base(false));
                    read(runnerUri, extending(through));
                    read(callerUri, caller);
                    assert.deepStrictEqual(allFindings(), []);

                    read(baseUri, base(true));

                    assert.deepStrictEqual(allFindings(), [unresolved]);
                    assert.deepStrictEqual(
                        store.findingsOf(callerUri).map(({ message }) => message),
                        findingsReadAgain(through)
                    );
                });
            }
        });

        test('a read that throws leaves every caller as it was, and the log says so', () => {
            const otherCallerUri = 'file:///w/MythicMobs/Skills/othercaller.yml';
            let throwsOn: string | undefined;
            store = new NodeStore({
                read: (text, type, uri, nodes) => {
                    if (uri === throwsOn) {
                        throw new Error(`no read of ${uri}`);
                    }
                    return readNodes(text, type, uri, nodes);
                },
            });
            const logger = getLogger();
            const errors: string[] = [];
            setLogger({ ...logger, error: (error) => errors.push(String(error)) });
            try {
                read(runnerUri, runner({ run: 'number' }));
                read(callerUri, caller);
                read(otherCallerUri, caller.replace('Caller:', 'OtherCaller:'));
                const before = store.nodesIn([callerUri, otherCallerUri]);
                throwsOn = otherCallerUri;

                read(runnerUri, runner());

                const after = store.nodesIn([callerUri, otherCallerUri]);
                assert.strictEqual(after.length, before.length);
                assert.ok(
                    after.every((node, i) => node === before[i]),
                    'a caller was read again'
                );
                assert.deepStrictEqual(allFindings(), []);
                assert.deepStrictEqual(errors, [`Error: no read of ${otherCallerUri}`]);
            } finally {
                setLogger(logger);
            }
        });
    });

    suite('two metaskills that define a Lambda Mechanic of one name: the first one wins', () => {
        const secondUri = 'file:///w/MythicMobs/Skills/second.yml';

        /** The description of the `run` of the `Runner` that the registry finds. */
        function runAbout(): (string | null)[] | undefined {
            return mechanics()
                .mechanicNamed('skill:Runner', store)
                ?.getMyAttributes()
                .map(({ description }) => description);
        }

        test('an edit of the first that keeps its Lambda keeps it first, and reads no other document again', () => {
            // The caller is read with the Lambda Mechanics of another store, whose `Runner` takes
            // a number: read again, it would have a Finding.
            store = readingCallerFirstWith(runner({ run: 'number' }));
            read(runnerUri, runner());
            read(secondUri, runner({ run: 'number', about: 'How far' }));
            read(callerUri, caller);
            assert.deepStrictEqual(allFindings(), []);

            read(runnerUri, runner().replace('delay 1', 'delay 2'));

            assert.deepStrictEqual(runAbout(), ['The metaskill to run']);
            assert.deepStrictEqual(allFindings(), []);
        });

        test("an edit of the first's Lambda gives its callers the new definition", () => {
            read(runnerUri, runner({ run: 'number' }));
            read(secondUri, runner());
            read(callerUri, caller);
            assert.deepStrictEqual(allFindings(), []);

            read(runnerUri, runner({ run: 'number', about: 'How far' }));

            assert.deepStrictEqual(runAbout(), ['How far']);
            assert.deepStrictEqual(allFindings(), []);
        });
    });
});
