import * as assert from 'assert';

import { URI } from 'vscode-uri';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { quiet } from '../quietLogger';
import {
    shippedDatasets,
    shippedFileTypes,
    shippedNodeFileTypeOfOtherPlugin,
} from '../shippedDatasets';
import { useDatasets } from '../useDatasets';
import { completionsAt } from '../../../src/core/completions';
import { setColorInserter } from '../../../src/core/datasets/ScribeEnum';
import { type SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import { findLinks } from '../../../src/core/links';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setLogger } from '../../../src/core/log';
import { setSettings } from '../../../src/core/settings';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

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
    const fileType = datasetsInUse().fileTypes.getFileType(uri);
    assert.ok(fileType, `${uri} has no File type`);
    return (
        completionsAt(text, offset, fileType, trigger, new NodeStore(), { indent: 2 }) ?? []
    ).map(({ label }) => label);
}

// Custom datasets in the Dataset shape that add Schemas, File types and Composed Enums, read by
// the loader on top of the Datasets that the extension ships.
suite('Custom Schemas, File types and Composed Enums', () => {
    let warnings: string[];
    let errors: string[];

    suiteSetup(() => setSettings(defaultSettings()));

    suiteTeardown(() => {
        setSettings(defaultSettings());
        useDatasets();
    });

    setup(() => {
        warnings = [];
        errors = [];
        setLogger({
            ...quiet,
            warn: (message) => warnings.push(message),
            error: (error, message) => errors.push(`${message}: ${String(error)}`),
        });
    });

    teardown(() => setLogger(quiet));

    /** Puts in use the shipped Datasets with a Custom dataset of these Datasets, as the loader does. */
    function load(datasets: Datasets) {
        useDatasets({}, { shipped: 'all', custom: [datasets] });
    }

    suite('Schemas merge by Option', () => {
        test('one option in a Custom Schema of mobs is offered in a mob, next to the built-in options', () => {
            const [builtIn] = Object.keys(mobSchema());
            load({
                schemas: ofMobs({ ZzzOption: { type: 'string', description } }),
            });

            const offered = labelsAt(mobFile(), 'a:\n  |');
            assert.ok(offered.includes('ZzzOption'), offered.join());
            assert.ok(offered.includes(builtIn), offered.join());
            assert.deepStrictEqual(errors, []);
        });

        /** Loads this Custom Schema of mobs over the shipped one with this option, as built in. */
        function loadOver(builtIn: SchemaDataset, custom: SchemaDataset) {
            useDatasets(
                { schemas: ofMobs({ ...mobSchema(), ...builtIn }) },
                { shipped: 'all', custom: [{ schemas: ofMobs(custom) }] }
            );
        }

        test('an option of the same key replaces the whole built-in one', () => {
            const replaced = 'ZzzOption';
            const aliases = ['ZzzAlias', 'ZzzOther'];
            loadOver(
                { [replaced]: { type: 'integer', description, aliases } },
                { [replaced]: { type: 'string', description: 'zzz custom' } }
            );

            const mob = datasetsInUse().schemas.get(shippedFileTypes().mob.schema!);
            assert.strictEqual(mob[replaced].description, 'zzz custom');
            // It brings all its fields: it has no Aliases, as it lists none.
            assert.strictEqual(mob[replaced].aliases, undefined);
            for (const alias of aliases) {
                assert.strictEqual(mob[alias], undefined, alias);
            }
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom option whose key is an Alias of a built-in option is offered as its own option, and the built-in one loses that Alias', () => {
            const option = 'ZzzOption';
            const [alias, kept] = ['ZzzAlias', 'ZzzOther'];
            loadOver(
                { [option]: { type: 'integer', description, aliases: [alias, kept] } },
                { [alias]: { type: 'string', description: 'zzz its own' } }
            );

            const mob = datasetsInUse().schemas.get(shippedFileTypes().mob.schema!);
            assert.strictEqual(mob[alias].description, 'zzz its own');
            assert.strictEqual(mob[alias].aliasOf, undefined);
            assert.ok(!(mob[option].aliases ?? []).includes(alias), String(mob[option].aliases));
            assert.strictEqual(mob[kept].aliasOf, option);
            const offered = labelsAt(mobFile(), 'a:\n  |');
            assert.ok(offered.includes(alias), offered.join());
            assert.ok(offered.includes(option), offered.join());
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom Option with template: true holds the names of templates', () => {
            load({
                schemas: ofMobs({
                    ZzzParents: { type: 'csv', of: 'mob', template: true, description },
                }),
            });

            const mob = datasetsInUse().fileTypes.getFileType(mobFile())!;
            assert.deepStrictEqual(
                findLinks(fileTextOf('a:\n  ZzzParents: A, B\n', mob, new NodeStore())).map(
                    ({ kind, nodeKinds, name }) => `${kind} ${nodeKinds.join('|')} ${name}`
                ),
                ['template mob A', 'template mob B']
            );
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom Schema option with triggers offers the Triggers that implement its type, a Custom one among them', () => {
            const trigger = (name: string, types: string[]) => ({
                class: name,
                name: [name],
                description,
                link: '',
                attributes: [],
                implements: types,
            });
            load({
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
                ...(datasetsInUse().enums.getEnum(name)?.getDataset(noNodesInUse).keys() ?? []),
            ];
        }

        test('a Custom Composed Enum `item` adds its parts after those of the built-in one', () => {
            const { parts } = shippedDatasets().enums.item;
            const enumPart = parts?.find((part) => part.source === 'enum');
            assert.ok(enumPart?.source === 'enum', 'the built-in item has a part of an Enum');
            const [builtInValue] = valuesOf(enumPart.enum);
            load({
                enums: { item: { parts: [{ source: 'values', values: ['ZZZADDED'] }] } },
            });

            const values = valuesOf('item');
            assert.ok(values.includes(builtInValue), builtInValue);
            assert.strictEqual(values.at(-1), 'ZZZADDED');
            assert.deepStrictEqual(errors, []);
        });

        test('one of a new name adds an Enum that an Option of a Custom Schema can name', () => {
            load({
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

        test('one at the name of a built-in Enum with `values` adds its parts to it: the Enum holds the values of both', () => {
            load({});
            const [name, before] = listedEnum();
            load({
                enums: { [name]: { parts: [{ source: 'values', values: ['ZZZADDED'] }] } },
                schemas: ofMobs({ ZzzPick: { type: 'enum', enum: name, description } }),
            });

            assert.deepStrictEqual(valuesOf(name), [...before, 'ZZZADDED']);
            const offered = labelsAt(mobFile(), 'a:\n  ZzzPick: |');
            assert.ok(offered.includes(before[0]) && offered.includes('ZZZADDED'), offered.join());
            assert.deepStrictEqual([...warnings, ...errors], []);
        });

        test('one that draws from Nodes makes Links of the names of a built-in Enum with `values`', () => {
            load({});
            const [name] = listedEnum();
            load({
                enums: { [name]: { parts: [{ source: 'nodes', fileType: 'mob' }] } },
                schemas: ofMobs({ ZzzPick: { type: 'enum', enum: name, description } }),
            });

            assert.deepStrictEqual(
                findLinks(
                    fileTextOf(
                        'a:\n  ZzzPick: Zed\n',
                        datasetsInUse().fileTypes.getFileType(mobFile())!,
                        new NodeStore()
                    )
                ).map(({ nodeKinds, name: named }) => `${nodeKinds.join('|')} ${named}`),
                ['mob Zed']
            );
        });

        test('one at the name of an Enum that opens the colour picker is left out, with an error that names it', () => {
            const inserted: string[] = [];
            setColorInserter((color) => {
                inserted.push(color);
                return Promise.resolve();
            });
            try {
                load({
                    enums: { color: { parts: [{ source: 'values', values: ['ZZZNOT'] }] } },
                });
                assert.deepStrictEqual(inserted, []);
                assert.deepStrictEqual(valuesOf('color'), []);
                assert.strictEqual(errors.length, 1, errors.join('\n'));
                assert.match(errors[0], /enums\.color of the custom dataset custom-1\.json/);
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

        teardown(() => setSettings(defaultSettings()));

        test('a Custom File type and its Schema give completions in a file of that type', () => {
            load(widgets);

            assert.strictEqual(
                datasetsInUse().fileTypes.getFileType(fileIn('ZzzWidgets'))?.key,
                'zzzwidget'
            );
            assert.deepStrictEqual(labelsAt(fileIn('ZzzWidgets'), 'a:\n  |'), ['Parent']);
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom File type with nodes and builtInNames makes the top-level keys of its files Nodes, with Links and Findings, and a Built-in name is a Link only while a file defines it', () => {
            setSettings(
                defaultSettings({
                    checkLevel: () => 'warning',
                })
            );
            load(widgets);
            const fileType = datasetsInUse().fileTypes.getNodeFileType(fileIn('ZzzWidgets'));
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
            test(`a Custom File type ${namesIgnoreCase ? 'with' : 'without'} namesIgnoreCase finds its Nodes by ${namesIgnoreCase ? 'their names whatever the capital letters' : 'the exact name'}`, () => {
                setSettings(
                    defaultSettings({
                        checkLevel: () => 'warning',
                    })
                );
                load({
                    ...widgets,
                    fileTypes: {
                        zzzwidget: { ...widget, ...(namesIgnoreCase && { namesIgnoreCase }) },
                    },
                });
                const store = new NodeStore();
                const uri = fileIn('ZzzWidgets', 'w.yml');
                store.replaceDocument(
                    uri,
                    datasetsInUse().fileTypes.getNodeFileType(uri)!,
                    'Gear:\n  Parent: COG\nCog:\n  Parent: Gear\n'
                );

                assert.deepStrictEqual(
                    store.findingsOf(uri).map(({ check, message }) => `${check}: ${message}`),
                    [finding]
                );
                assert.deepStrictEqual(errors, []);
            });
        }

        test('a Custom File type at a built-in key replaces the whole entry: without nodes, its files hold no Nodes', () => {
            const { nodes, ...withoutNodes } = shippedFileTypes().mob;
            assert.strictEqual(nodes, true);
            load({ fileTypes: { mob: withoutNodes } });

            assert.strictEqual(datasetsInUse().fileTypes.getFileType(mobFile())?.key, 'mob');
            assert.strictEqual(datasetsInUse().fileTypes.getNodeFileType(mobFile()), undefined);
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

        teardown(() => setSettings(defaultSettings()));

        /** Loads these Datasets with the Plugins `off` turned off, and every other one on. */
        function loadWithPluginsOff(datasets: Datasets, ...off: string[]) {
            setSettings(
                defaultSettings({
                    isPluginEnabled: (plugin) => plugin === undefined || !off.includes(plugin),
                })
            );
            load(datasets);
        }

        test('a file of a built-in File type whose Plugin is off is a MythicMobs file with no File type, and its kind is no kind of Node, until the Plugin is turned back on', () => {
            const [kind, { plugin, folder }] = shippedNodeFileTypeOfOtherPlugin();
            const file = fileIn(folder);

            loadWithPluginsOff({}, plugin);

            assert.ok(datasetsInUse().fileTypes.isMythicFile(file));
            assert.strictEqual(datasetsInUse().fileTypes.getFileType(file), undefined);
            assert.strictEqual(datasetsInUse().fileTypes.getNodeFileType(file), undefined);
            assert.ok(!datasetsInUse().fileTypes.isNodeKind(kind));
            assert.ok(!datasetsInUse().fileTypes.nodeKinds().includes(kind));

            loadWithPluginsOff({});

            assert.strictEqual(datasetsInUse().fileTypes.getNodeFileType(file)?.kind, kind);
            assert.ok(datasetsInUse().fileTypes.nodeKinds().includes(kind));
            assert.deepStrictEqual(errors, []);
        });

        test('a Custom File type with nodes whose Plugin is off makes no Nodes, until the Plugin is turned back on', () => {
            const file = fileIn('ZzzWidgets');

            loadWithPluginsOff(widgets, 'ZzzPlugin');

            assert.ok(datasetsInUse().fileTypes.isMythicFile(file));
            assert.strictEqual(datasetsInUse().fileTypes.getFileType(file), undefined);
            assert.strictEqual(datasetsInUse().fileTypes.getNodeFileType(file), undefined);
            assert.ok(!datasetsInUse().fileTypes.isNodeKind('zzzwidget'));
            const store = new NodeStore();
            /** Reads the file into the store as the workspace sync does: a file with no kind of Node is skipped. */
            const read = () => {
                const found = datasetsInUse().fileTypes.getNodeFileType(file);
                if (found) {
                    store.replaceDocument(file, found, 'Gear:\n  Size: 1\n');
                }
            };
            const gears = () => store.nodesOf('zzzwidget').map(({ name }) => name.text);
            read();
            assert.deepStrictEqual(gears(), []);

            loadWithPluginsOff(widgets);

            assert.strictEqual(datasetsInUse().fileTypes.getNodeFileType(file)?.kind, 'zzzwidget');
            read();
            assert.deepStrictEqual(gears(), ['Gear']);
            assert.deepStrictEqual(errors, []);
        });

        test('a File type whose Plugin is off keeps its files from a File type that matches later in their path', () => {
            const [, { folder }] = shippedNodeFileTypeOfOtherPlugin();
            const file = fileIn(`ZzzWidgets/${folder}`);

            loadWithPluginsOff(widgets, 'ZzzPlugin');

            assert.ok(datasetsInUse().fileTypes.isMythicFile(file));
            assert.strictEqual(datasetsInUse().fileTypes.getFileType(file), undefined);
            assert.deepStrictEqual(errors, []);
        });
    });
});
