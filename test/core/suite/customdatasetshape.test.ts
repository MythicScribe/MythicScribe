import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { URI } from 'vscode-uri';
import type { CompletionItem } from 'vscode-languageserver-types';

import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import { type ExternalTool, type ToolHook } from '../../../src/core/datasets/types/generated';
import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import { type Enum } from '../../../src/core/datasets/types/Enum';
import { type SchemaOption } from '../../../src/core/datasets/types/Schema';
import { mechanicHoverText } from '../../../src/core/hoverText';
import { getKeySchema, type SchemaKeys } from '../../../src/core/objectInfos';
import { setLogger } from '../../../src/core/log';
import { quiet } from '../quietLogger';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';
import { checkoutRoot, shippedDatasets } from '../shippedDatasets';
import { customDatasetFile, nameInLog } from '../testDatasets';
import type { LoadReport } from '../../../src/core/datasets/datasetFiles';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

/** A Mechanic of a Custom dataset, with the empty values of what it does not say. */
function mechanic(name: string, description = '') {
    return { class: name, name: [name], description, link: '', attributes: [] };
}

/** A Placeholder of a Custom dataset. */
function placeholder(description: string, returnType = 'ZZZTYPE', aliases: string[] = []) {
    return { aliases, description, returnType };
}

/** A Meta keyword of a Custom dataset, which returns a `STRING`. */
function metaKeyword(keyword: string, originType: string, returnValue: string) {
    return { keyword, originType, returnType: 'STRING', returnValue };
}

/** The completions at the end of `<` and the text of a placeholder being written. */
function placeholderCompletions(written: string): CompletionItem[] {
    return (
        datasetsInUse().placeholders.completionsAt(
            `<${written}`,
            written.length + 1,
            noNodesInUse
        ) ?? []
    );
}

/** What a completion shows: its description and the type it returns. */
function shownWith(item: CompletionItem | undefined) {
    const documentation = item?.documentation;
    const text = typeof documentation === 'object' ? documentation.value : documentation;
    return { text, type: item?.detail };
}

/** The completion of this label at the end of a placeholder being written. */
function completionOf(written: string, label: string): CompletionItem | undefined {
    return placeholderCompletions(written).find((item) => item.label === label);
}

/** The completion of a whole placeholder: of its last segment, after the segments before it. */
function completionOfPlaceholder(name: string): CompletionItem | undefined {
    const dot = name.lastIndexOf('.');
    return completionOf(name.slice(0, dot + 1), name.slice(dot + 1).toLowerCase());
}

/** A placeholder of plain segments: none is an Enum, as `[Stat]`, or has attributes. */
function isPlain(name: string): boolean {
    return !/[[{]/.test(name);
}

/** The Plugins with shipped Placeholders, in the order of the list of Plugins. */
function pluginsWithPlaceholders(): string[] {
    const { plugins, placeholders } = shippedDatasets();
    const rank = (plugin: string) =>
        plugins.includes(plugin) ? plugins.indexOf(plugin) : plugins.length;
    return Object.keys(placeholders).sort((a, b) => rank(a) - rank(b));
}

/** The shipped Placeholders of a Plugin. */
function builtInPlaceholders(plugin: string) {
    return shippedDatasets().placeholders[plugin];
}

/** The shipped Special characters, as `[tag, character]`: at least two, whose characters are no tag. */
function shippedSpecialCharacters(): [string, string][] {
    const found = Object.entries(shippedDatasets().specialCharacters).filter(
        ([, character]) => !character.includes('<')
    );
    assert.ok(found.length >= 2, 'the shipped Datasets have two Special characters');
    return found;
}

/** Whether each Minecraft version has every one of these values, as it has when none says otherwise. */
function isOfEachVersion(values: NonNullable<Enum['values']>): boolean {
    const listed = Object.values(values);
    return listed.length > 0 && listed.every((value) => !Array.isArray(value) && !value.versions);
}

/** The names of the values of the Enum in use of this name, in order: none without the Enum. */
function enumKeys(name: string): string[] | undefined {
    const found = datasetsInUse().enums.getEnum(name);
    return found && [...found.getDataset(noNodesInUse).keys()];
}

// Custom datasets written in the Dataset shape, `{ "shape": …, "datasets": { … } }`, read by the
// loader on top of the Datasets that the extension ships.
suite('Custom datasets in the Dataset shape', () => {
    let folder: string;
    let customDatasets: CustomDataset[];
    let disabled: Set<string>;
    /** The Plugins that the loader asked `isPluginEnabled` about. */
    let asked: Set<string>;
    let warnings: string[];
    /** The warnings that show a message, as those that are not `silent` do. */
    let shownWarnings: string[];
    let errors: string[];
    /** The Minecraft versions that the shipped Datasets have, the one in use first. */
    let versions: string[];

    suiteSetup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        versions = shippedDatasets().minecraftVersions;
        setSettings(
            defaultSettings({
                customDatasets: () => Promise.resolve(customDatasets),
                isPluginEnabled: (plugin) => {
                    if (plugin !== undefined) {
                        asked.add(plugin);
                    }
                    return plugin === undefined || !disabled.has(plugin);
                },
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

    setup(() => {
        customDatasets = [];
        disabled = new Set();
        asked = new Set();
        warnings = [];
        shownWarnings = [];
        errors = [];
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
    });

    teardown(() => setLogger(quiet));

    /** Writes a file in the test's folder, and gives its URI. */
    function write(name: string, content: unknown): string {
        const file = path.join(folder, name);
        fs.writeFileSync(file, JSON.stringify(content));
        return URI.file(file).toString();
    }

    /** Loads the shipped Datasets with these Custom datasets, as the extension does: its report. */
    async function load(...entries: CustomDataset[]): Promise<LoadReport> {
        customDatasets = entries;
        const report = await readAndUseDatasets(nodeDatasetHost(folder));
        assert.ok(report, 'a later load replaced it');
        return report;
    }

    /** An entry of the setting without `elementType`, which is read by its content. */
    function entryOf(name: string, content: unknown): CustomDataset {
        return { source: 'File', pathOrUrl: write(name, content) };
    }

    /** An entry of the setting for a sample of the schemas for authors. */
    function sample(name: string): CustomDataset {
        const file = path.join(checkoutRoot(), 'test/fixtures/datasets/good', name);
        return { source: 'File', pathOrUrl: URI.file(file).toString() };
    }

    test('the example of the page wiki/Custom-Datasets.md loads each of its Datasets, with no line in the log', async function () {
        this.timeout(60000);
        await load(sample('readme-example.mythicdatasets.json'));

        const mechanics = datasetsInUse().registries.of('mechanic')!;
        const loaded = mechanics.getMechanicByName('mymechanic');
        assert.strictEqual(loaded?.plugin, 'MyPlugin');
        assert.strictEqual(loaded.getAttributeByName('conditions')?.lines, 'condition');
        assert.ok(enumKeys('mymode')?.includes('FIRST'));
        assert.ok(enumKeys('sound')?.includes('my.custom.sound'));
        assert.strictEqual(
            datasetsInUse().schemas.get('mywidget').Mode.description,
            'What it starts in'
        );
        assert.ok(datasetsInUse().fileTypes.isNodeKind('mywidget'));
        assert.ok(completionOf('caster.', 'mystat'));
        assert.ok(completionOf('caster.mystat.', 'twice'));
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    for (const name of ['object-types', 'readme-object-types']) {
        test(`${name}, with Object types of its own, loads with their Mechanics, and no line in the log`, async function () {
            this.timeout(60000);
            await load(sample(`${name}.mythicdatasets.json`));

            assert.ok(datasetsInUse().fileTypes.isNodeKind('quest'));
            assert.strictEqual(
                datasetsInUse().registries.of('objective')!.getMechanicByName('kill')?.plugin,
                'MyQuests'
            );
            assert.strictEqual(
                datasetsInUse().registries.of('reward')!.getMechanicByName('money')?.plugin,
                'MyQuests'
            );
            assert.deepStrictEqual([...warnings, ...errors], []);
        });
    }

    test('a file with a Mechanic, an aura component, a versionless Enum and an Enum of one Minecraft version loads them all', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'all.json',
                customDatasetFile({
                    objects: {
                        mechanic: { Custom: [mechanic('zzzmechanic')] },
                        auracomponent: { Custom: [mechanic('zzzaura')] },
                    },
                    enums: {
                        zzzversionless: { values: { ONE: { description: '' } } },
                        zzzversioned: {
                            values: { TWO: { description: '', versions: [versions[0]] } },
                        },
                    },
                })
            )
        );

        assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzmechanic'));
        assert.ok(datasetsInUse().registries.of('auracomponent')!.getMechanicByName('zzzaura'));
        assert.deepStrictEqual(enumKeys('zzzversionless'), ['ONE']);
        assert.deepStrictEqual(enumKeys('zzzversioned'), ['TWO']);
        assert.deepStrictEqual(errors, []);
    });

    test('a Mechanic of a built-in Plugin with a built-in name replaces it, and one of a new Plugin is added', async function () {
        this.timeout(60000);
        const [[plugin, [builtIn]]] = Object.entries(shippedDatasets().objects.mechanic);
        const [name] = builtIn.name;
        await load(
            entryOf(
                'merged.json',
                customDatasetFile({
                    objects: {
                        mechanic: {
                            [plugin]: [mechanic(name, 'the custom one')],
                            ZzzNewPlugin: [mechanic('zzznewplugin')],
                        },
                    },
                })
            )
        );

        assert.strictEqual(
            datasetsInUse().registries.of('mechanic')!.getMechanicByName(name)?.description,
            'the custom one'
        );
        assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzznewplugin'));
        assert.deepStrictEqual(errors, []);
    });

    /** The first names of the attributes of a Mechanic in use, its own and inherited alike. */
    function attributesOf(name: string): string[] | undefined {
        return datasetsInUse()
            .registries.of('mechanic')!
            .getMechanicByName(name)
            ?.getAttributes()
            .map((attribute) => attribute.name[0]);
    }

    /** A Mechanic of this class that extends another, with one attribute of its own. */
    const extending = (name: string, className: string, parent: string, attribute: string) => ({
        ...mechanic(name),
        class: className,
        extends: parent,
        attributes: [{ name: [attribute], description: '', default_value: null }],
    });

    test('a Mechanic that extends its own class, as an override of a built-in one can, has its own attributes alone, and the log names it', async function () {
        this.timeout(60000);
        const builtIn = Object.values(shippedDatasets().objects.mechanic)
            .flat()
            .find(({ attributes }) => attributes.length > 0)!;
        const [name] = builtIn.name;
        const override = extending(name, builtIn.class, builtIn.class, 'zzzown');
        await load(
            entryOf('self.json', customDatasetFile({ objects: { mechanic: { Zzz: [override] } } }))
        );

        assert.deepStrictEqual(attributesOf(name), ['zzzown']);
        assert.ok(
            datasetsInUse().fileTypes.isNodeKind('mob'),
            'the rest of the Datasets is in use'
        );
        assert.deepStrictEqual(errors, []);
        assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        assert.ok(warnings[0].startsWith(`${builtIn.class} of Zzz extends itself`), warnings[0]);
    });

    test('of Mechanics that extend each other in a loop, each has its own attributes alone, and one that extends them inherits those of its parent', async function () {
        this.timeout(60000);
        const datasets: Datasets = {
            objects: {
                mechanic: {
                    Zzz: [
                        extending('zzza', 'ZzzA', 'targeter:ZzzB', 'ofa'),
                        extending('zzzc', 'ZzzC', 'ZzzA', 'ofc'),
                    ],
                },
                targeter: { Zzz: [extending('zzzb', 'ZzzB', 'mechanic:ZzzA', 'ofb')] },
            },
        };
        await load(entryOf('loop.json', customDatasetFile(datasets)));

        assert.deepStrictEqual(attributesOf('zzza'), ['ofa']);
        assert.deepStrictEqual(attributesOf('zzzc'), ['ofc', 'ofa']);
        assert.deepStrictEqual(errors, []);
        assert.deepStrictEqual(
            warnings.map((warning) => warning.split(' extends itself')[0]).sort(),
            ['ZzzA of Zzz', 'ZzzB of Zzz']
        );
    });

    test('a Mechanic that extends one of an Object type that no Dataset has loads with its own attributes alone, and the log names it', async function () {
        this.timeout(60000);
        const orphan = extending('zzzorphan', 'ZzzOrphan', 'zzznosuch:Foo', 'zzzown');
        const datasets = { objects: { mechanic: { Zzz: [orphan, mechanic('zzzsibling')] } } };
        await load(entryOf('orphan.json', customDatasetFile(datasets)));

        assert.deepStrictEqual(attributesOf('zzzorphan'), ['zzzown']);
        assert.deepStrictEqual(attributesOf('zzzsibling'), []);
        assert.deepStrictEqual(errors, []);
        assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        assert.ok(warnings[0].startsWith('ZzzOrphan of Zzz extends zzznosuch:Foo'), warnings[0]);
    });

    /** A section of a Custom Schema that extends another, with one option of its own. */
    const section = (parent: string, option: string): SchemaOption => ({
        type: 'section',
        description: '',
        extends: parent,
        keys: { [option]: { type: 'string', description: '' } },
    });

    /** The names of the options of a section of the `mob` Schema in use, its own and inherited alike. */
    function optionsOf(key: string): string[] {
        const { keys } = datasetsInUse().schemas.get('mob')[key] as { keys: SchemaKeys };
        return Object.keys(getKeySchema(keys));
    }

    test('a section of a Schema that extends itself has its own options alone, and the log names it', async function () {
        this.timeout(60000);
        const datasets = { schemas: { mob: { ZZ: section('mob.ZZ', 'zzzown') } } };
        await load(entryOf('self.json', customDatasetFile(datasets)));

        assert.deepStrictEqual(optionsOf('ZZ'), ['zzzown']);
        assert.deepStrictEqual(errors, []);
        assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        assert.ok(warnings[0].startsWith('The section mob.ZZ extends itself'), warnings[0]);
    });

    test('of sections that extend each other in a loop, each has its own options alone, and one that extends them inherits those of its parent', async function () {
        this.timeout(60000);
        const datasets = {
            schemas: {
                mob: {
                    ZzzA: section('mob.ZzzB', 'ofa'),
                    ZzzB: section('mob.ZzzA', 'ofb'),
                    ZzzC: section('mob.ZzzA', 'ofc'),
                },
            },
        };
        await load(entryOf('loop.json', customDatasetFile(datasets)));

        assert.deepStrictEqual(optionsOf('ZzzA'), ['ofa']);
        assert.deepStrictEqual(optionsOf('ZzzB'), ['ofb']);
        assert.deepStrictEqual(optionsOf('ZzzC'), ['ofa', 'ofc']);
        assert.deepStrictEqual(errors, []);
        assert.deepStrictEqual(
            warnings.map((warning) => warning.split(' extends itself')[0]).sort(),
            ['The section mob.ZzzA', 'The section mob.ZzzB']
        );
    });

    test('an Enum value of a built-in Enum is replaced, and the others stay', async function () {
        this.timeout(60000);
        const [identifier, values] = Object.entries(shippedDatasets().enums)
            .map(([name, { values = {} }]) => [name, values] as const)
            .find(([, values]) => isOfEachVersion(values))!;
        const builtIn = Object.keys(values);
        const [replaced] = builtIn;
        await load(
            entryOf(
                'enum.json',
                customDatasetFile({
                    enums: {
                        [identifier]: { values: { [replaced]: { description: 'the custom one' } } },
                    },
                })
            )
        );

        const inUse = datasetsInUse().enums.getEnum(identifier)!.getDataset(noNodesInUse);
        assert.strictEqual(inUse.get(replaced)?.description, 'the custom one');
        for (const kept of builtIn) {
            assert.ok(inUse.has(kept), kept);
        }
        assert.deepStrictEqual(errors, []);
    });

    test('an Enum of a Minecraft version, Sounds included, is used with that version alone', async function () {
        this.timeout(60000);
        const [inUse, other] = versions;
        await load(
            entryOf(
                'versions.json',
                customDatasetFile({
                    enums: {
                        sound: {
                            values: {
                                'zzz.custom.sound': { description: '', versions: [inUse] },
                                'zzz.other.sound': { description: '', versions: [other] },
                            },
                        },
                        zzzotherversion: {
                            values: { ONE: { description: '', versions: [other] } },
                        },
                    },
                })
            )
        );

        const sounds = datasetsInUse().enums.getEnum('sound')!.getDataset(noNodesInUse);
        assert.ok(sounds.has('zzz.custom.sound'));
        assert.ok(!sounds.has('zzz.other.sound'));
        assert.deepStrictEqual(enumKeys('zzzotherversion'), []);
        assert.deepStrictEqual(errors, []);
    });

    for (const shape of [2, 3]) {
        test(`a file of shape ${shape}, with a path for each Dataset, is left out, with an error that names the file, its shape and the one that is read`, async function () {
            this.timeout(60000);
            await load(
                entryOf(`shape${shape}.json`, {
                    shape,
                    datasets: { 'mechanics/Custom.json': [mechanic(`zzzshape${shape}`)] },
                }),
                entryOf(
                    'beside.json',
                    customDatasetFile({
                        objects: { mechanic: { Custom: [mechanic('zzzbeside')] } },
                    })
                )
            );

            assert.strictEqual(
                datasetsInUse().registries.of('mechanic')!.getMechanicByName(`zzzshape${shape}`),
                undefined
            );
            assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbeside'));
            assert.strictEqual(errors.length, 1, errors.join('\n'));
            assert.ok(errors[0].includes(`shape${shape}.json`), errors[0]);
            assert.ok(
                errors[0].includes(`its shape is ${shape}, and the one that is read is 4`),
                errors[0]
            );
        });
    }

    test('`plugins`, `minecraftVersions` and a section of no known name are left out and logged without a message, and the rest of the file loads', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'leftout.json',
                customDatasetFile({
                    plugins: ['ZzzPlugin'],
                    minecraftVersions: ['99.1'],
                    nowhere: { Custom: {} },
                    objects: { mechanic: { Custom: [mechanic('zzzbesideleftout')] } },
                } as Datasets)
            )
        );

        assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesideleftout'));
        for (const section of ['plugins', 'minecraftVersions', 'nowhere']) {
            assert.ok(
                warnings.some((warning) =>
                    warning.includes(`leftout.json has ${section}, which is left out`)
                ),
                `${section} in ${warnings.join('\n')}`
            );
        }
        assert.deepStrictEqual(shownWarnings, []);
        assert.deepStrictEqual(errors, []);
    });

    test('an Object type or a File type that cannot be read is left out, with an error that names it, and the others of its section load', async function () {
        this.timeout(60000);
        const fileType = (folder: string) => ({ title: folder, plugin: 'Zzz', folder });
        const datasets = {
            objectTypes: {
                zzzbefore: {},
                zzzlist: { signs: ['$'] },
                zzznull: null,
                zzzafter: {},
            },
            fileTypes: {
                zzzfirst: fileType('ZzzFirst'),
                zzzuntitled: { folder: 'ZzzUntitled' },
                zzzlast: fileType('ZzzLast'),
            },
        } as unknown as Datasets;
        await load(entryOf('entries.json', customDatasetFile(datasets)));

        assert.deepStrictEqual(
            datasetsInUse()
                .objectTypes.ids()
                .filter((id) => id.startsWith('zzz')),
            ['zzzbefore', 'zzzafter']
        );
        const typeIn = (folder: string) =>
            datasetsInUse().fileTypes.getFileType(`file:///w/MythicMobs/${folder}/a.yml`)?.key;
        assert.deepStrictEqual(['ZzzFirst', 'ZzzUntitled', 'ZzzLast'].map(typeIn), [
            'zzzfirst',
            undefined,
            'zzzlast',
        ]);
        assert.deepStrictEqual(
            errors.map((error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]),
            ['objectTypes.zzzlist', 'objectTypes.zzznull', 'fileTypes.zzzuntitled']
        );
    });

    test('a Custom Enum `conditionaction` adds a condition action', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'conditionaction.json',
                customDatasetFile({
                    enums: {
                        conditionaction: {
                            values: { ZZZACTION: { description: '', name: ['zzzshort'] } },
                        },
                    },
                })
            )
        );

        assert.ok(datasetsInUse().conditionActions.has('zzzaction'));
        assert.ok(datasetsInUse().conditionActions.has('zzzshort'));
        // The built-in ones stay.
        for (const builtIn of Object.keys(shippedDatasets().enums.conditionaction.values!)) {
            assert.ok(datasetsInUse().conditionActions.has(builtIn), builtIn);
        }
        assert.deepStrictEqual(errors, []);
    });

    test("turning the Custom dataset's Plugin off in MythicScribe.enabledPlugins hides its Mechanics", async function () {
        this.timeout(60000);
        const entry = entryOf(
            'plugin.json',
            customDatasetFile({ objects: { mechanic: { ZzzPlugin: [mechanic('zzzofplugin')] } } })
        );
        await load(entry);
        const mechanics = datasetsInUse().registries.of('mechanic')!;
        assert.ok(mechanics.getMechanicByName('zzzofplugin'));

        disabled = new Set(['ZzzPlugin']);
        await load(entry);

        const registry = datasetsInUse().registries.of('mechanic')!;
        assert.strictEqual(registry.getMechanicByName('zzzofplugin'), undefined);
        assert.deepStrictEqual(registry.disabledPluginsOf('zzzofplugin'), ['ZzzPlugin']);
        assert.deepStrictEqual(errors, []);
    });

    test("a Custom dataset's wikiSources adds a Plugin to Stellius: its Mechanic's hover links there, and the built-in Plugins' links still go to Stellius", async function () {
        this.timeout(60000);
        const builtIn = (name: string) =>
            shippedDatasets().wikiSources.find((source) => source.name === name)?.wikis ?? {};
        const [[plugin, [stelliusBase]]] = Object.entries(builtIn('Stellius'));
        const [gitLabBase] = builtIn('MythicCraft')[plugin];
        await load(
            entryOf(
                'wikis.json',
                customDatasetFile({
                    objects: {
                        mechanic: {
                            ZzzWikiPlugin: [
                                {
                                    ...mechanic('zzzwiki'),
                                    link: 'https://git.lumine.io/mythiccraft/zzzwikiplugin/-/wikis/Mechanics/zzzwiki',
                                },
                                { ...mechanic('zzzbuiltinwiki'), link: `${gitLabBase}Page` },
                            ],
                        },
                    },
                    wikiSources: [
                        {
                            name: 'Stellius',
                            wikis: {
                                ZzzWikiPlugin: ['https://wiki.stellius.studio/zzzwikiplugin/'],
                            },
                        },
                        {
                            name: 'MythicCraft',
                            wikis: {
                                ZzzWikiPlugin: [
                                    'https://git.lumine.io/mythiccraft/zzzwikiplugin/-/wikis/',
                                ],
                            },
                        },
                    ],
                })
            )
        );

        const hoverOf = (name: string) => {
            const found = datasetsInUse().registries.of('mechanic')!.getMechanicByName(name);
            assert.ok(found, name);
            return mechanicHoverText(found);
        };
        const hover = hoverOf('zzzwiki');
        assert.ok(
            hover.includes('](https://wiki.stellius.studio/zzzwikiplugin/Mechanics/zzzwiki?utm_'),
            hover
        );
        const ofBuiltIn = hoverOf('zzzbuiltinwiki');
        assert.ok(ofBuiltIn.includes(`](${stelliusBase}Page?utm_`), ofBuiltIn);
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('a wikiSources with a wiki of no URL is left out, with an error that names it, and the rest of the file loads', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'badwikis.json',
                customDatasetFile({
                    objects: { mechanic: { Custom: [mechanic('zzzbesidebadwikis')] } },
                    wikiSources: [{ name: 'Stellius', wikis: { ZzzPlugin: ['not a URL'] } }],
                })
            )
        );

        assert.ok(
            datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesidebadwikis')
        );
        assert.deepStrictEqual(
            errors.map((error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]),
            ['wikiSources']
        );
    });

    test('a wikiSources with a base that is not an http(s) URL ending in a slash is left out, with an error that names it', async function () {
        this.timeout(60000);
        for (const base of ['https://a.b/wiki', 'mailto:x', 'https://a.b/wiki/ x/', 'ftp://a.b/']) {
            errors.length = 0;
            await load(
                entryOf(
                    'unslashedwikis.json',
                    customDatasetFile({
                        objects: { mechanic: { Custom: [mechanic('zzzbesideunslashed')] } },
                        wikiSources: [{ name: 'Stellius', wikis: { ZzzPlugin: [base] } }],
                    })
                )
            );

            assert.ok(
                datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesideunslashed')
            );
            assert.deepStrictEqual(
                errors.map(
                    (error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]
                ),
                ['wikiSources'],
                base
            );
        }
    });

    test("a Custom dataset's base replaces the built-in one of the same source and Plugin", async function () {
        this.timeout(60000);
        const [[plugin]] = Object.entries(
            shippedDatasets().wikiSources.find((source) => source.name === 'Stellius')?.wikis ?? {}
        );
        const [gitLabBase] =
            shippedDatasets().wikiSources.find((source) => source.name === 'MythicCraft')?.wikis[
                plugin
            ] ?? [];
        const replacement = 'https://replaced.example/wiki/';
        await load(
            entryOf(
                'replacewiki.json',
                customDatasetFile({
                    objects: {
                        mechanic: {
                            Custom: [{ ...mechanic('zzzreplaced'), link: `${gitLabBase}Page` }],
                        },
                    },
                    wikiSources: [{ name: 'Stellius', wikis: { [plugin]: [replacement] } }],
                })
            )
        );

        const found = datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzreplaced');
        assert.ok(found);
        const hover = mechanicHoverText(found);
        assert.ok(hover.includes(`](${replacement}Page?utm_`), hover);
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('a later Custom dataset wins over an earlier one for the base of the same source and Plugin', async function () {
        this.timeout(60000);
        const [[plugin]] = Object.entries(
            shippedDatasets().wikiSources.find((source) => source.name === 'Stellius')?.wikis ?? {}
        );
        const [gitLabBase] =
            shippedDatasets().wikiSources.find((source) => source.name === 'MythicCraft')?.wikis[
                plugin
            ] ?? [];
        const wikiOf = (base: string) => ({
            objects: {
                mechanic: {
                    Custom: [{ ...mechanic('zzzlater'), link: `${gitLabBase}Page` }],
                },
            },
            wikiSources: [{ name: 'Stellius', wikis: { [plugin]: [base] } }],
        });
        const earlier = entryOf(
            'earlierwiki.json',
            customDatasetFile(wikiOf('https://earlier.example/'))
        );
        const later = entryOf(
            'laterwiki.json',
            customDatasetFile(wikiOf('https://later.example/'))
        );
        await load(earlier, later);

        const found = datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzlater');
        assert.ok(found);
        const hover = mechanicHoverText(found);
        assert.ok(hover.includes('](https://later.example/Page?utm_'), hover);
        assert.ok(!hover.includes('earlier.example'), hover);
    });

    /** A Tool hook that a Custom dataset can read. */
    const toolHook: ToolHook = {
        name: 'preview',
        form: 'hover',
        title: 'Open in zzz',
        shown: true,
        match: { text: true },
        query: { input: { value: true }, mode: { constant: 'lore' }, vol: { attribute: 'v' } },
        anchor: {},
    };

    /** An External tool of a Custom dataset, with no Tool hook. */
    function externalTool(name: string, description = `What ${name} does`): ExternalTool {
        return { name, author: 'Zzz', url: 'https://tool.example/', description };
    }

    test("a Custom dataset's External tool is listed after the built-in ones, with no line in the log", async function () {
        this.timeout(60000);
        const tool = externalTool('zzztool');
        await load(entryOf('tools.json', customDatasetFile({ externalTools: [tool] })));

        assert.deepStrictEqual(datasetsInUse().externalTools, [
            ...shippedDatasets().externalTools,
            tool,
        ]);
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test("a Custom dataset's External tool of the name of a built-in one takes its place, whole, and a later Custom dataset's wins", async function () {
        this.timeout(60000);
        // A built-in tool with Tool hooks: the one that replaces it has none.
        const builtIn = shippedDatasets().externalTools;
        const replaced = builtIn.findIndex(({ hooks }) => hooks?.length);
        assert.ok(replaced >= 0, 'a built-in External tool with Tool hooks');
        const earlier = externalTool(builtIn[replaced].name, 'The earlier one');
        const later = externalTool(builtIn[replaced].name, 'The later one');
        await load(
            entryOf('earliertool.json', customDatasetFile({ externalTools: [earlier] })),
            entryOf('latertool.json', customDatasetFile({ externalTools: [later] }))
        );

        assert.deepStrictEqual(
            datasetsInUse().externalTools,
            builtIn.map((tool, index) => (index === replaced ? later : tool))
        );
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test("a Custom dataset's External tool keeps its Tool hooks, with their parameters by Text kind", async function () {
        this.timeout(60000);
        const tool = {
            ...externalTool('zzzhooked'),
            hooks: [
                toolHook,
                { ...toolHook, name: 'mark', form: 'mark', scope: 'node' } as const,
                {
                    ...toolHook,
                    name: 'bykind',
                    query: {
                        mode: { byTextKind: { lore: 'zlore', zzzwhisper: 'z' }, otherwise: 'zz' },
                        bare: { byTextKind: {} },
                    },
                },
            ],
        };
        await load(entryOf('hooked.json', customDatasetFile({ externalTools: [tool] })));

        assert.deepStrictEqual(datasetsInUse().externalTools.at(-1), tool);
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('a Custom dataset with no externalTools leaves the built-in External tools', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'notools.json',
                customDatasetFile({ objects: { mechanic: { Custom: [mechanic('zzznotools')] } } })
            )
        );

        assert.deepStrictEqual(datasetsInUse().externalTools, shippedDatasets().externalTools);
    });

    test('an externalTools with an External tool that cannot be read is left out, with an error that names it, and the rest of the file loads', async function () {
        this.timeout(60000);
        const broken: unknown[] = [
            { ...externalTool('zzznourl'), url: 'not a URL' },
            { ...externalTool('zzzmailto'), url: 'mailto:zzz@example.com' },
            { ...externalTool('zzznoauthor'), author: undefined },
            { ...externalTool('zzznodescription'), description: 7 },
            { ...externalTool(''), name: '' },
            { ...externalTool('zzzbadhooks'), hooks: 'preview' },
            ...[
                { name: 'pre.view' },
                { form: 'popup' },
                { form: 'mark' },
                { form: 'mark', scope: 'file' },
                { scope: 'line' },
                { title: undefined },
                { shown: 'yes' },
                { match: { enum: 7 } },
                { match: { text: false } },
                { query: { input: { value: false } } },
                { anchor: { input: 'value' } },
                { query: { mode: { byTextKind: 'lore' } } },
                { query: { mode: { byTextKind: { lore: 1 } } } },
                { query: { mode: { byTextKind: { lore: 'zlore' }, otherwise: 2 } } },
                { query: { mode: { otherwise: 'zlore' } } },
            ].map((broken) => ({
                ...externalTool('zzzbadhook'),
                hooks: [{ ...toolHook, ...broken }],
            })),
        ];
        for (const tool of broken) {
            errors.length = 0;
            await load(
                entryOf(
                    'badtools.json',
                    customDatasetFile({
                        objects: { mechanic: { Custom: [mechanic('zzzbesidebadtools')] } },
                        externalTools: [externalTool('zzzgoodtool'), tool] as ExternalTool[],
                    })
                )
            );

            assert.ok(
                datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesidebadtools')
            );
            assert.deepStrictEqual(datasetsInUse().externalTools, shippedDatasets().externalTools);
            assert.deepStrictEqual(
                errors.map(
                    (error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]
                ),
                ['externalTools'],
                JSON.stringify(tool)
            );
        }
    });

    test('a Tool hook parameter with the keys of two forms, or of none, is left out with its External tool, with an error that names externalTools', async function () {
        this.timeout(60000);
        const parameters: unknown[] = [
            { attribute: 7, constant: 'zzz' },
            { attribute: 'v', constant: 'zzz' },
            { value: true, attribute: 'v' },
            { constant: 'zzz', byTextKind: { lore: 'zlore' } },
            { value: true, otherwise: 'zzz' },
            { value: true, zzz: 'zzz' },
            { byTextKind: { lore: 'zlore' }, zzz: 'zzz' },
            {},
        ];
        for (const parameter of parameters) {
            errors.length = 0;
            await load(
                entryOf(
                    'mixedtools.json',
                    customDatasetFile({
                        externalTools: [
                            {
                                ...externalTool('zzzmixedhook'),
                                hooks: [{ ...toolHook, query: { input: parameter } }],
                            } as ExternalTool,
                        ],
                    })
                )
            );

            assert.deepStrictEqual(datasetsInUse().externalTools, shippedDatasets().externalTools);
            assert.deepStrictEqual(
                errors.map(
                    (error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]
                ),
                ['externalTools'],
                JSON.stringify(parameter)
            );
        }
    });

    test("a Custom dataset's Special character of a built-in tag wins, a later Custom dataset's over it, and a new tag is added", async function () {
        this.timeout(60000);
        const [[replaced], [kept, keptCharacter]] = shippedSpecialCharacters();
        await load(
            entryOf(
                'earlierchars.json',
                customDatasetFile({ specialCharacters: { [replaced]: '!', '<&zzz>': 'Z' } })
            ),
            entryOf(
                'laterchars.json',
                customDatasetFile({ specialCharacters: { [replaced]: '?' } })
            )
        );

        assert.strictEqual(
            datasetsInUse().specialCharacters.turnedBack(`a${replaced}b<&zzz>c${kept}`),
            `a?bZc${keptCharacter}`
        );
        assert.deepStrictEqual([...warnings, ...errors], []);
    });

    test('a specialCharacters that cannot be read is left out, with an error that names it, and the rest of the file loads', async function () {
        this.timeout(60000);
        // Each with a good Special character of a built-in tag, which is left out with the rest.
        const [[builtIn, character]] = shippedSpecialCharacters();
        const broken: unknown[] = [
            [builtIn, '!'],
            { [builtIn]: '!', zzz: 'Z' },
            { [builtIn]: '!', '<&z z>': 'Z' },
            { [builtIn]: '!', '<<&zzz>': 'Z' },
            { [builtIn]: '!', '<&zzz>': '' },
            { [builtIn]: '!', '<&zzz>': 7 },
        ];
        for (const specialCharacters of broken) {
            errors.length = 0;
            await load(
                entryOf(
                    'badchars.json',
                    customDatasetFile({
                        objects: { mechanic: { Custom: [mechanic('zzzbesidebadchars')] } },
                        specialCharacters,
                    } as Datasets)
                )
            );

            assert.ok(
                datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesidebadchars')
            );
            assert.strictEqual(
                datasetsInUse().specialCharacters.turnedBack(`a${builtIn}b`),
                `a${character}b`
            );
            assert.deepStrictEqual(
                errors.map(
                    (error) => /^Couldn't load (\S+) of the custom dataset /.exec(error)?.[1]
                ),
                ['specialCharacters'],
                JSON.stringify(specialCharacters)
            );
        }
    });

    test('a Placeholder of a new Plugin completes, with its description and the type it returns', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'placeholders.json',
                customDatasetFile({
                    placeholders: {
                        ZzzPlugin: { 'zzzscope.zzzname': placeholder('the custom one') },
                    },
                })
            )
        );

        assert.ok(completionOf('', 'zzzscope'));
        assert.deepStrictEqual(shownWith(completionOf('zzzscope.', 'zzzname')), {
            text: 'the custom one',
            type: 'ZZZTYPE',
        });
        assert.deepStrictEqual(errors, []);
    });

    test('a Placeholder with a built-in name replaces it, even in the Dataset of a Plugin merged before', async function () {
        this.timeout(60000);
        const plugins = pluginsWithPlaceholders();
        const [first, last] = [plugins[0], plugins[plugins.length - 1]];
        const name = Object.keys(builtInPlaceholders(last)).find(isPlain)!;
        await load(
            entryOf(
                'replaced.json',
                customDatasetFile({
                    placeholders: { [first]: { [name]: placeholder('the custom one') } },
                })
            )
        );

        assert.deepStrictEqual(shownWith(completionOfPlaceholder(name)), {
            text: 'the custom one',
            type: 'ZZZTYPE',
        });
        assert.deepStrictEqual(errors, []);
    });

    test("a later Custom dataset's Placeholder under a listed Plugin wins over an earlier one's of the same name under an unlisted Plugin", async function () {
        this.timeout(60000);
        const [listed] = shippedDatasets().plugins;
        await load(
            entryOf(
                'earlierplaceholder.json',
                customDatasetFile({
                    placeholders: {
                        ZzzPlugin: { 'zzzscope.zzzname': placeholder('the earlier one') },
                    },
                })
            ),
            entryOf(
                'laterplaceholder.json',
                customDatasetFile({
                    placeholders: {
                        [listed]: { 'zzzscope.zzzname': placeholder('the later one') },
                    },
                })
            )
        );

        assert.deepStrictEqual(shownWith(completionOf('zzzscope.', 'zzzname')), {
            text: 'the later one',
            type: 'ZZZTYPE',
        });
        assert.deepStrictEqual(errors, []);
    });

    test("turning a Placeholder Dataset's Plugin off hides its Placeholders, a Custom one's", async function () {
        this.timeout(60000);
        const entry = entryOf(
            'pluginplaceholders.json',
            customDatasetFile({
                placeholders: { ZzzPlugin: { 'zzzscope.zzzname': placeholder('') } },
            })
        );
        await load(entry);
        assert.ok(completionOf('', 'zzzscope'));

        disabled = new Set(['ZzzPlugin']);
        await load(entry);

        assert.strictEqual(completionOf('', 'zzzscope'), undefined);
        assert.deepStrictEqual(errors, []);
    });

    test("turning a Placeholder Dataset's Plugin off hides its Placeholders, a built-in one's", async function () {
        this.timeout(60000);
        const plugins = pluginsWithPlaceholders();
        /** The first segments of the Placeholders of a Plugin, as completions offer them. */
        const firstSegments = (plugin: string) =>
            Object.entries(builtInPlaceholders(plugin))
                .flatMap(([name, { aliases }]) => [name, ...aliases])
                .map((written) => written.split('.')[0].toLowerCase())
                .filter(isPlain);
        const [plugin, own] = plugins
            .map((each): [string, string[]] => {
                const others = new Set(
                    plugins.filter((other) => other !== each).flatMap(firstSegments)
                );
                const segments = new Set(firstSegments(each));
                return [each, [...segments].filter((segment) => !others.has(segment))];
            })
            .find(([, segments]) => segments.length > 0)!;
        const offered = () => placeholderCompletions('').map(({ label }) => label);
        await load();
        for (const segment of own) {
            assert.ok(offered().includes(segment), segment);
        }

        disabled = new Set([plugin]);
        await load();

        assert.deepStrictEqual(
            own.filter((segment) => offered().includes(segment)),
            []
        );
        assert.deepStrictEqual(errors, []);
    });

    test('turning Plugins on and off asks of each Placeholder Dataset its Plugin as the data names it, which the load reports, so MythicScribe.enabledPlugins gains no lower-case key', async function () {
        this.timeout(60000);
        const entry = entryOf(
            'askedplugins.json',
            customDatasetFile({
                placeholders: { ZzzPlugin: { 'zzzscope.zzzname': placeholder('') } },
            })
        );
        const plugins = [...pluginsWithPlaceholders(), 'ZzzPlugin'];
        await load(entry);
        disabled = new Set(plugins);
        const report = await load(entry);

        for (const plugin of plugins) {
            assert.ok(asked.has(plugin), plugin);
            assert.ok(report.plugins.includes(plugin), plugin);
            const otherCase = [...asked, ...report.plugins].filter(
                (name) => name !== plugin && name.toLowerCase() === plugin.toLowerCase()
            );
            assert.deepStrictEqual(otherCase, [], plugin);
        }
    });

    test('a Meta keyword completes after a Placeholder of its type, with what it returns', async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'metakeywords.json',
                customDatasetFile({
                    placeholders: { ZzzPlugin: { 'zzzscope.zzzname': placeholder('') } },
                    metaKeywords: [metaKeyword('zzzkeyword', 'ZZZTYPE', 'the custom one')],
                })
            )
        );

        assert.deepStrictEqual(shownWith(completionOf('zzzscope.zzzname.', 'zzzkeyword')), {
            text: 'the custom one',
            type: 'STRING',
        });
        assert.deepStrictEqual(errors, []);
    });

    test('a Meta keyword with a built-in keyword replaces it', async function () {
        this.timeout(60000);
        const { keyword } = shippedDatasets().metaKeywords.find(
            (builtIn) => builtIn.originType === 'ALL' && isPlain(builtIn.keyword)
        )!;
        await load(
            entryOf(
                'replacedkeyword.json',
                customDatasetFile({
                    placeholders: { ZzzPlugin: { 'zzzscope.zzzname': placeholder('') } },
                    metaKeywords: [metaKeyword(keyword, 'ALL', 'the custom one')],
                })
            )
        );

        const completion = completionOf('zzzscope.zzzname.', keyword.toLowerCase());
        assert.deepStrictEqual(shownWith(completion), { text: 'the custom one', type: 'STRING' });
        assert.deepStrictEqual(errors, []);
    });

    test("a later Custom dataset's Meta keyword wins over an earlier one's of the same keyword", async function () {
        this.timeout(60000);
        await load(
            entryOf(
                'earlierkeyword.json',
                customDatasetFile({
                    placeholders: { ZzzPlugin: { 'zzzscope.zzzname': placeholder('') } },
                    metaKeywords: [metaKeyword('zzzkeyword', 'ZZZTYPE', 'the earlier one')],
                })
            ),
            entryOf(
                'laterkeyword.json',
                customDatasetFile({
                    metaKeywords: [metaKeyword('zzzkeyword', 'ZZZTYPE', 'the later one')],
                })
            )
        );

        assert.deepStrictEqual(shownWith(completionOf('zzzscope.zzzname.', 'zzzkeyword')), {
            text: 'the later one',
            type: 'STRING',
        });
        assert.deepStrictEqual(errors, []);
    });

    test('a Placeholder Dataset or Meta keywords that cannot be read are left out, with an error that names them, and the built-in Placeholders stay', async function () {
        this.timeout(60000);
        const [plugin] = pluginsWithPlaceholders();
        const name = Object.keys(builtInPlaceholders(plugin)).find(isPlain)!;
        const placeholders = {
            placeholders: { ZzzPlugin: { 'zzzscope.zzzname': { aliases: 'zzz' } } },
        } as unknown as Datasets;
        const metaKeywords = { metaKeywords: [{ keyword: 'zzzkeyword' }] } as Datasets;
        await load(
            entryOf(
                'broken.json',
                customDatasetFile({
                    ...placeholders,
                    ...metaKeywords,
                })
            )
        );

        assert.strictEqual(completionOf('', 'zzzscope'), undefined);
        assert.ok(completionOfPlaceholder(name), name);
        assert.strictEqual(errors.length, 2, errors.join('\n'));
        assert.ok(errors[0].includes(nameInLog(placeholders)), errors[0]);
        assert.ok(errors[1].includes(nameInLog(metaKeywords)), errors[1]);
    });

    test("a Placeholder named like a built-in Placeholder's alias is its own, and the built-in one loses that alias", async function () {
        this.timeout(60000);
        const [name, { aliases, description }] = Object.values(shippedDatasets().placeholders)
            .flatMap((placeholders) => Object.entries(placeholders))
            .find(([written, entry]) => isPlain(written) && entry.aliases.some(isPlain))!;
        const alias = aliases.find(isPlain)!;
        await load(
            entryOf(
                'alias.json',
                customDatasetFile({
                    placeholders: { ZzzPlugin: { [alias]: placeholder('the custom one') } },
                })
            )
        );

        assert.deepStrictEqual(shownWith(completionOfPlaceholder(alias)), {
            text: 'the custom one',
            type: 'ZZZTYPE',
        });
        assert.strictEqual(shownWith(completionOfPlaceholder(name)).text, description);
        assert.deepStrictEqual(errors, []);
    });

    test('an entry without elementType that points at a Bundle loads the files it lists, of the Dataset shape and of the old format', async function () {
        this.timeout(60000);
        write(
            'bundled.json',
            customDatasetFile({ objects: { targeter: { Custom: [mechanic('zzzbundled')] } } })
        );
        write('old.json', [{ plugin: 'MythicMobs', ...mechanic('zzzold') }]);
        write('inner.json', [{ source: 'File', pathOrUrl: './bundled.json' }]);
        await load(
            entryOf('bundle.json', [
                { source: 'File', pathOrUrl: './inner.json' },
                { elementType: 'Mechanic', source: 'File', pathOrUrl: './old.json' },
            ])
        );

        assert.ok(datasetsInUse().registries.of('targeter')!.getMechanicByName('zzzbundled'));
        assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzold'));
        assert.deepStrictEqual(errors, []);
    });

    test('an entry without elementType of the old format is left out, with an error that names it', async function () {
        this.timeout(60000);
        await load(entryOf('oldwithout.json', { version: 2, data: [mechanic('zzzoldwithout')] }));

        assert.strictEqual(
            datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzoldwithout'),
            undefined
        );
        assert.strictEqual(errors.length, 1, errors.join('\n'));
        assert.ok(errors[0].includes('oldwithout.json'), errors[0]);
    });

    test('a Bundle without elementType that lists itself is reported once, and the rest loads', async function () {
        this.timeout(60000);
        write(
            'beside.json',
            customDatasetFile({ objects: { mechanic: { Custom: [mechanic('zzzbesideself')] } } })
        );
        await load(
            entryOf('self.json', [
                { source: 'File', pathOrUrl: './self.json' },
                { source: 'File', pathOrUrl: './beside.json' },
            ])
        );

        assert.ok(datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzzbesideself'));
        assert.strictEqual(errors.length, 1, errors.join('\n'));
        assert.match(errors[0], /Circular/);
    });
});
