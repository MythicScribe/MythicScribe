import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { URI } from 'vscode-uri';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';
import { quiet } from '../quietLogger';
import {
    shippedDatasets,
    shippedFileTypes,
    shippedNodeFileTypeOfOtherPlugin,
} from '../shippedDatasets';
import { customDatasetFile } from '../testDatasets';
import { completionsAt } from '../../../src/core/completions';
import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import { getScribeEnumHandler, setColorInserter } from '../../../src/core/datasets/ScribeEnum';
import { type SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import { getSchema } from '../../../src/core/datasets/schemaDatasets';
import {
    getFileType,
    getNodeFileType,
    isMythicFile,
    isNodeKind,
    nodeKinds,
} from '../../../src/core/fileType';
import { findLinks } from '../../../src/core/links';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setLogger } from '../../../src/core/log';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';

const description = '';

/** A file of the folder of the File type, below `MythicMobs/`. */
function fileIn(folder: string, name = 'custom.yml'): string {
    return URI.file(`/srv/MythicMobs/${folder}/${name}`).toString();
}

/** A file of mobs. */
const mobFile = () => fileIn(shippedFileTypes().mob.folder!);

/** The shipped Schema of mobs. */
const mobSchema = () => shippedDatasets().schemas[shippedFileTypes().mob.schema!];

/** These options, for the Schema of mobs. */
const ofMobs = (options: SchemaDataset) => ({ [shippedFileTypes().mob.schema!]: options });

/** The labels of the completions at the `|` of the text of a file. */
function labelsAt(uri: string, textWithCursor: string, trigger?: string): string[] {
    const { text, offset } = splitCursor(textWithCursor);
    const fileType = getFileType(uri);
    assert.ok(fileType, `${uri} has no File type`);
    return (
        completionsAt(text, offset, fileType, trigger, new NodeStore(), { indent: 2 }) ?? []
    ).map(({ label }) => label);
}

// Custom datasets in the Dataset shape that add Schemas, File types and Composed Enums, read by
// the loader on top of the Datasets that the extension ships.
suite('Custom Schemas, File types and Composed Enums', () => {
    let folder: string;
    let customDatasets: CustomDataset[];
    let warnings: string[];
    let errors: string[];

    suiteSetup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        setSettings(defaultSettings({ customDatasets: () => Promise.resolve(customDatasets) }));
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
        warnings = [];
        errors = [];
        setLogger({
            ...quiet,
            warn: (message) => warnings.push(message),
            error: (error, message) => errors.push(`${message}: ${String(error)}`),
        });
    });

    teardown(() => setLogger(quiet));

    /** Loads the shipped Datasets with a Custom dataset of these Datasets, as the extension does. */
    async function load(datasets: Datasets, name = 'custom.json') {
        const file = path.join(folder, name);
        fs.writeFileSync(file, JSON.stringify(customDatasetFile(datasets)));
        customDatasets = [{ source: 'File', pathOrUrl: URI.file(file).toString() }];
        assert.ok(await readAndUseDatasets(nodeDatasetHost(folder)));
    }

    suite('Schemas merge by Option', () => {
        test('one option in a Custom Schema of mobs is offered in a mob, next to the built-in options', async function () {
            this.timeout(60000);
            const [builtIn] = Object.keys(mobSchema());
            await load({
                schemas: ofMobs({ ZzzOption: { type: 'string', description } }),
            });

            const offered = labelsAt(mobFile(), 'a:\n  |');
            assert.ok(offered.includes('ZzzOption'), offered.join());
            assert.ok(offered.includes(builtIn), offered.join());
            assert.deepStrictEqual(errors, []);
        });

        /** The built-in options of mobs that have Aliases, with them. */
        function optionsWithAliases(): [string, string[]][] {
            return Object.entries(mobSchema()).flatMap(
                ([key, { aliases }]): [string, string[]][] =>
                    aliases?.length ? [[key, aliases]] : []
            );
        }

        test('an option of the same key replaces the whole built-in one', async function () {
            this.timeout(60000);
            const [, [replaced, aliases]] = optionsWithAliases();
            await load({
                schemas: ofMobs({ [replaced]: { type: 'string', description: 'zzz custom' } }),
            });

            const mob = getSchema(shippedFileTypes().mob.schema!);
            assert.strictEqual(mob[replaced].description, 'zzz custom');
            // It brings all its fields: it has no Aliases, as it lists none.
            assert.strictEqual(mob[replaced].aliases, undefined);
            for (const alias of aliases) {
                assert.strictEqual(mob[alias], undefined, alias);
            }
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom option whose key is an Alias of a built-in option is offered as its own option, and the built-in one loses that Alias', async function () {
            this.timeout(60000);
            const [[option, [alias, ...otherAliases]]] = optionsWithAliases();
            await load({
                schemas: ofMobs({ [alias]: { type: 'string', description: 'zzz its own' } }),
            });

            const mob = getSchema(shippedFileTypes().mob.schema!);
            assert.strictEqual(mob[alias].description, 'zzz its own');
            assert.strictEqual(mob[alias].aliasOf, undefined);
            assert.ok(!(mob[option].aliases ?? []).includes(alias), String(mob[option].aliases));
            for (const kept of otherAliases) {
                assert.strictEqual(mob[kept].aliasOf, option, kept);
            }
            const offered = labelsAt(mobFile(), 'a:\n  |');
            assert.ok(offered.includes(alias), offered.join());
            assert.ok(offered.includes(option), offered.join());
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom Option with template: true holds the names of templates', async function () {
            this.timeout(60000);
            await load({
                schemas: ofMobs({
                    ZzzParents: { type: 'csv', of: 'mob', template: true, description },
                }),
            });

            const mob = getFileType(mobFile())!;
            assert.deepStrictEqual(
                findLinks('a:\n  ZzzParents: A, B\n', mob, new NodeStore()).map(
                    ({ kind, nodeKinds, name }) => `${kind} ${nodeKinds.join('|')} ${name}`
                ),
                ['template mob A', 'template mob B']
            );
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom Schema option with triggers offers the Triggers that implement its type, a Custom one among them', async function () {
            this.timeout(60000);
            const trigger = (name: string, types: string[]) => ({
                class: name,
                name: [name],
                description,
                link: '',
                attributes: [],
                implements: types,
            });
            await load({
                schemas: ofMobs({
                    ZzzSkills: {
                        type: 'list',
                        lines: 'mechanic',
                        triggers: ['ZzzType'],
                        description,
                    },
                }),
                objects: {
                    trigger: {
                        ZzzPlugin: [
                            trigger('onZzz', ['ZzzType']),
                            trigger('onZzzOther', ['ZzzOtherType']),
                        ],
                    },
                },
            });

            assert.deepStrictEqual(labelsAt(mobFile(), 'a:\n  ZzzSkills:\n  - message ~|', '~'), [
                'onZzz',
            ]);
            assert.deepStrictEqual(errors, []);
        });
    });

    suite('Composed Enums', () => {
        /** The values of the Enum in use of this name, in order. */
        function valuesOf(name: string): string[] {
            return [
                ...(getScribeEnumHandler().getEnum(name)?.getDataset(noNodesInUse).keys() ?? []),
            ];
        }

        test('a Custom Composed Enum `item` adds its parts after those of the built-in one', async function () {
            this.timeout(60000);
            const { parts } = shippedDatasets().enums.item;
            const enumPart = parts?.find((part) => part.source === 'enum');
            assert.ok(enumPart?.source === 'enum', 'the built-in item has a part of an Enum');
            const [builtInValue] = valuesOf(enumPart.enum);
            await load({
                enums: { item: { parts: [{ source: 'values', values: ['ZZZADDED'] }] } },
            });

            const values = valuesOf('item');
            assert.ok(values.includes(builtInValue), builtInValue);
            assert.strictEqual(values.at(-1), 'ZZZADDED');
            assert.deepStrictEqual(errors, []);
        });

        test('one of a new name adds an Enum that an Option of a Custom Schema can name', async function () {
            this.timeout(60000);
            await load({
                enums: {
                    zzzcomposed: { parts: [{ source: 'values', values: ['ZZZONE', 'ZZZTWO'] }] },
                },
                schemas: ofMobs({ ZzzPick: { type: 'enum', enum: 'zzzcomposed', description } }),
            });

            assert.deepStrictEqual(valuesOf('zzzcomposed'), ['ZZZONE', 'ZZZTWO']);
            const offered = labelsAt(mobFile(), 'a:\n  ZzzPick: |');
            assert.ok(offered.includes('ZZZONE') && offered.includes('ZZZTWO'), offered.join());
            assert.deepStrictEqual(errors, []);
        });

        /** A shipped Enum with `values` alone, none of them in some Minecraft versions only. */
        function listedEnum(): [name: string, values: string[]] {
            const found = Object.entries(shippedDatasets().enums).find(
                ([, { parts, values }]) =>
                    !parts &&
                    Object.values(values ?? {}).some(
                        (value) => !Array.isArray(value) && !value.versions
                    )
            )!;
            return [found[0], valuesOf(found[0])];
        }

        test('one at the name of a built-in Enum with `values` adds its parts to it: the Enum holds the values of both', async function () {
            this.timeout(60000);
            await load({});
            const [name, before] = listedEnum();
            await load({
                enums: { [name]: { parts: [{ source: 'values', values: ['ZZZADDED'] }] } },
                schemas: ofMobs({ ZzzPick: { type: 'enum', enum: name, description } }),
            });

            assert.deepStrictEqual(valuesOf(name), [...before, 'ZZZADDED']);
            const offered = labelsAt(mobFile(), 'a:\n  ZzzPick: |');
            assert.ok(offered.includes(before[0]) && offered.includes('ZZZADDED'), offered.join());
            assert.deepStrictEqual([...warnings, ...errors], []);
        });

        test('one that draws from Nodes makes Links of the names of a built-in Enum with `values`', async function () {
            this.timeout(60000);
            await load({});
            const [name] = listedEnum();
            await load({
                enums: { [name]: { parts: [{ source: 'nodes', fileType: 'mob' }] } },
                schemas: ofMobs({ ZzzPick: { type: 'enum', enum: name, description } }),
            });

            assert.deepStrictEqual(
                findLinks('a:\n  ZzzPick: Zed\n', getFileType(mobFile())!, new NodeStore()).map(
                    ({ nodeKinds, name: named }) => `${nodeKinds.join('|')} ${named}`
                ),
                ['mob Zed']
            );
        });

        test('one at the name of an Enum that opens the colour picker is left out, with an error that names it', async function () {
            this.timeout(60000);
            const inserted: string[] = [];
            setColorInserter((color) => {
                inserted.push(color);
                return Promise.resolve();
            });
            try {
                await load({
                    enums: { color: { parts: [{ source: 'values', values: ['ZZZNOT'] }] } },
                });
                assert.deepStrictEqual(inserted, []);
                assert.deepStrictEqual(valuesOf('color'), []);
                assert.strictEqual(errors.length, 1, errors.join('\n'));
                assert.match(errors[0], /enums\.color of the custom dataset .*custom\.json/);
            } finally {
                setColorInserter(() => Promise.resolve());
            }
        });
    });

    suite('File types merge by key', () => {
        const widget = {
            title: 'ZzzWidget',
            plugin: 'MythicMobs',
            folder: 'ZzzWidgets',
            schema: 'zzzwidget',
            nodes: true,
            builtInNames: 'zzzwidgetnames',
        };
        /** A File type of widgets, whose Nodes name each other, with its Schema and Enums. */
        const widgets = {
            fileTypes: { zzzwidget: widget },
            schemas: {
                zzzwidget: {
                    Parent: { type: 'enum', enum: 'zzzwidget', description: 'the parent' },
                },
            },
            enums: {
                zzzwidget: { parts: [{ source: 'nodes', fileType: 'zzzwidget' }] },
                zzzwidgetnames: { values: { BUILTIN: { description } } },
            },
        } satisfies Datasets;

        teardown(() =>
            setSettings(defaultSettings({ customDatasets: () => Promise.resolve(customDatasets) }))
        );

        test('a Custom File type and its Schema give completions in a file of that type', async function () {
            this.timeout(60000);
            await load(widgets);

            assert.strictEqual(getFileType(fileIn('ZzzWidgets'))?.key, 'zzzwidget');
            assert.deepStrictEqual(labelsAt(fileIn('ZzzWidgets'), 'a:\n  |'), ['Parent']);
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom File type with nodes and builtInNames makes the top-level keys of its files Nodes, with Links and Findings, and a Built-in name is a Link only while a file defines it', async function () {
            this.timeout(60000);
            setSettings(
                defaultSettings({
                    customDatasets: () => Promise.resolve(customDatasets),
                    checkLevel: () => 'warning',
                })
            );
            await load(widgets);
            const fileType = getNodeFileType(fileIn('ZzzWidgets'));
            assert.strictEqual(fileType?.kind, 'zzzwidget');
            const store = new NodeStore();
            const uri = fileIn('ZzzWidgets', 'w.yml');
            store.replaceDocument(
                uri,
                fileType,
                'Gear:\n  Parent: Cog\nCog:\n  Parent: Missing\nBolt:\n  Parent: BUILTIN\n'
            );
            const linksOf = (name: string) =>
                store
                    .linksOf(store.getNode('zzzwidget', name)!)
                    .map(({ link }) => `${link.nodeKinds.join('|')} ${link.name}`);

            assert.deepStrictEqual(
                store
                    .nodesOf('zzzwidget')
                    .map(({ name }) => name.text)
                    .sort(),
                ['Bolt', 'Cog', 'Gear']
            );
            assert.deepStrictEqual(linksOf('Gear'), ['zzzwidget Cog']);
            assert.deepStrictEqual(
                store.findingsOf(uri).map(({ check, message }) => `${check}: ${message}`),
                ['missing-node: Unresolved zzzwidget at Cog -> Missing']
            );
            assert.deepStrictEqual(linksOf('Bolt'), []);

            store.replaceDocument(
                fileIn('ZzzWidgets', 'b.yml'),
                fileType,
                'BUILTIN:\n  Parent: Cog\n'
            );

            assert.deepStrictEqual(linksOf('Bolt'), ['zzzwidget BUILTIN']);
            assert.deepStrictEqual(errors, []);
        });

        for (const [namesIgnoreCase, finding] of [
            [true, 'name-case: Zzzwidget `COG` is written `Cog` where it is defined'],
            [undefined, 'missing-node: Unresolved zzzwidget at Gear -> COG'],
        ] as const) {
            test(`a Custom File type ${namesIgnoreCase ? 'with' : 'without'} namesIgnoreCase finds its Nodes by ${namesIgnoreCase ? 'their names whatever the capital letters' : 'the exact name'}`, async function () {
                this.timeout(60000);
                setSettings(
                    defaultSettings({
                        customDatasets: () => Promise.resolve(customDatasets),
                        checkLevel: () => 'warning',
                    })
                );
                await load({
                    ...widgets,
                    fileTypes: {
                        zzzwidget: { ...widget, ...(namesIgnoreCase && { namesIgnoreCase }) },
                    },
                });
                const store = new NodeStore();
                const uri = fileIn('ZzzWidgets', 'w.yml');
                store.replaceDocument(
                    uri,
                    getNodeFileType(uri)!,
                    'Gear:\n  Parent: COG\nCog:\n  Parent: Gear\n'
                );

                assert.deepStrictEqual(
                    store.findingsOf(uri).map(({ check, message }) => `${check}: ${message}`),
                    [finding]
                );
                assert.deepStrictEqual(errors, []);
            });
        }

        test('a Custom File type at a built-in key replaces the whole entry: without nodes, its files hold no Nodes', async function () {
            this.timeout(60000);
            const { nodes, ...withoutNodes } = shippedFileTypes().mob;
            assert.strictEqual(nodes, true);
            await load({ fileTypes: { mob: withoutNodes } });

            assert.strictEqual(getFileType(mobFile())?.key, 'mob');
            assert.strictEqual(getNodeFileType(mobFile()), undefined);
            assert.deepStrictEqual(errors, []);
        });
    });

    suite('File types follow MythicScribe.enabledPlugins', () => {
        /** A File type of widgets, with nodes, of a Plugin of its own. */
        const widgets = {
            fileTypes: {
                zzzwidget: {
                    title: 'ZzzWidget',
                    plugin: 'ZzzPlugin',
                    folder: 'ZzzWidgets',
                    nodes: true,
                },
            },
        };

        teardown(() =>
            setSettings(defaultSettings({ customDatasets: () => Promise.resolve(customDatasets) }))
        );

        /** Loads these Datasets with the Plugins `off` turned off, and every other one on. */
        async function loadWithPluginsOff(datasets: Datasets, ...off: string[]) {
            setSettings(
                defaultSettings({
                    customDatasets: () => Promise.resolve(customDatasets),
                    isPluginEnabled: (plugin) => plugin === undefined || !off.includes(plugin),
                })
            );
            await load(datasets);
        }

        test('a file of a built-in File type whose Plugin is off is a MythicMobs file with no File type, and its kind is no kind of Node, until the Plugin is turned back on', async function () {
            this.timeout(60000);
            const [kind, { plugin, folder }] = shippedNodeFileTypeOfOtherPlugin();
            const file = fileIn(folder);

            await loadWithPluginsOff({}, plugin);

            assert.ok(isMythicFile(file));
            assert.strictEqual(getFileType(file), undefined);
            assert.strictEqual(getNodeFileType(file), undefined);
            assert.ok(!isNodeKind(kind));
            assert.ok(!nodeKinds().includes(kind));

            await loadWithPluginsOff({});

            assert.strictEqual(getNodeFileType(file)?.kind, kind);
            assert.ok(nodeKinds().includes(kind));
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom File type with nodes whose Plugin is off makes no Nodes, until the Plugin is turned back on', async function () {
            this.timeout(60000);
            const file = fileIn('ZzzWidgets');

            await loadWithPluginsOff(widgets, 'ZzzPlugin');

            assert.ok(isMythicFile(file));
            assert.strictEqual(getFileType(file), undefined);
            assert.strictEqual(getNodeFileType(file), undefined);
            assert.ok(!isNodeKind('zzzwidget'));
            const store = new NodeStore();
            /** Reads the file into the store as the workspace sync does: a file with no kind of Node is skipped. */
            const read = () => {
                const found = getNodeFileType(file);
                if (found) {
                    store.replaceDocument(file, found, 'Gear:\n  Size: 1\n');
                }
            };
            const gears = () => store.nodesOf('zzzwidget').map(({ name }) => name.text);
            read();
            assert.deepStrictEqual(gears(), []);

            await loadWithPluginsOff(widgets);

            assert.strictEqual(getNodeFileType(file)?.kind, 'zzzwidget');
            read();
            assert.deepStrictEqual(gears(), ['Gear']);
            assert.deepStrictEqual(errors, []);
        });

        test('a File type whose Plugin is off keeps its files from a File type that matches later in their path', async function () {
            this.timeout(60000);
            const [, { folder }] = shippedNodeFileTypeOfOtherPlugin();
            const file = fileIn(`ZzzWidgets/${folder}`);

            await loadWithPluginsOff(widgets, 'ZzzPlugin');

            assert.ok(isMythicFile(file));
            assert.strictEqual(getFileType(file), undefined);
            assert.deepStrictEqual(errors, []);
        });
    });
});
