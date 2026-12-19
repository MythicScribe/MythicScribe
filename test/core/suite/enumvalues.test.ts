import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { URI } from 'vscode-uri';

import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import {
    type Datasets,
    PUBLISHED_DATASETS_FILE,
} from '../../../src/core/datasets/publishedDatasets';
import { getScribeEnumHandler, setColorInserter } from '../../../src/core/datasets/ScribeEnum';
import { ScribeMechanicHandler } from '../../../src/core/datasets/ScribeMechanic';
import { type Enum } from '../../../src/core/datasets/types/Enum';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';
import { customDatasetFile, publishedText } from '../testDatasets';

// Published datasets of this test alone, read by the loader as the Bundled copy is, with Custom
// datasets on top.
suite('The values of an Enum', () => {
    let folder: string;

    setup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
    });

    teardown(async function () {
        this.timeout(60000);
        setSettings(defaultSettings());
        await readAndUseDatasets(nodeDatasetHost(folder));
        fs.rmSync(folder, { recursive: true });
    });

    /**
     * Puts these Datasets in use, with this Minecraft version in the settings, and a Custom
     * dataset of each of the `custom` ones, in their order.
     */
    async function load(datasets: Datasets, minecraftVersion?: string, ...custom: Datasets[]) {
        fs.writeFileSync(path.join(folder, PUBLISHED_DATASETS_FILE), publishedText(datasets));
        const customDatasets = custom.map((each, index): CustomDataset => {
            const file = path.join(folder, `custom${index}.json`);
            fs.writeFileSync(file, JSON.stringify(customDatasetFile(each)));
            return { source: 'File', pathOrUrl: URI.file(file).toString() };
        });
        setSettings(
            defaultSettings({
                minecraftVersion: () => minecraftVersion,
                customDatasets: () => Promise.resolve(customDatasets),
            })
        );
        const bundledFolder = URI.file(folder).toString();
        assert.ok(await readAndUseDatasets({ ...nodeDatasetHost(folder), bundledFolder }));
    }

    /** Each value of the Enum in use of this name, with its description. */
    function valuesOf(name: string): Record<string, string | undefined> {
        const values = getScribeEnumHandler().getEnum(name)?.getDataset(noNodesInUse) ?? new Map();
        return Object.fromEntries([...values].map(([key, about]) => [key, about.description]));
    }

    const minecraftVersions = ['3', '2', '1'];

    test('a value with `versions` is there in those Minecraft versions alone, with a gap between them too', async () => {
        const datasets: Datasets = {
            minecraftVersions,
            enums: {
                zzzenum: {
                    values: {
                        ALWAYS: { description: 'in each' },
                        GAP: { description: 'in two', versions: ['3', '1'] },
                    },
                },
            },
        };

        await load(datasets, '3');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each', GAP: 'in two' });
        await load(datasets, '2');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each' });
        await load(datasets, '1');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each', GAP: 'in two' });
    });

    test('a value with variants is the variant of the Minecraft version, and is not there when none is of it', async () => {
        const datasets: Datasets = {
            minecraftVersions,
            enums: {
                zzzenum: {
                    values: {
                        BUTTON: [
                            { description: 'the new one', versions: ['3'] },
                            { description: 'the old one', versions: ['1'] },
                        ],
                    },
                },
            },
        };

        await load(datasets, '3');
        assert.deepStrictEqual(valuesOf('zzzenum'), { BUTTON: 'the new one' });
        await load(datasets, '1');
        assert.deepStrictEqual(valuesOf('zzzenum'), { BUTTON: 'the old one' });
        await load(datasets, '2');
        assert.deepStrictEqual(valuesOf('zzzenum'), {});
    });

    test('in a Minecraft version that the data lacks, and with none, an Enum has the values of every version alone', async () => {
        const datasets: Datasets = {
            minecraftVersions,
            enums: {
                zzzenum: {
                    values: {
                        ALWAYS: { description: '' },
                        SOME: { description: '', versions: ['3'] },
                        VARIED: [
                            { description: 'a', versions: ['3', '2'] },
                            { description: 'b', versions: ['1'] },
                        ],
                    },
                },
            },
        };

        await load(datasets, '99');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: '' });
        await load(datasets);
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: '' });
    });

    test('an Enum with `parts` and `values` has both, and one of its values wins over that of a part', async () => {
        await load(
            {
                minecraftVersions,
                enums: {
                    zzzboth: {
                        parts: [
                            { source: 'enum', enum: 'zzzother' },
                            { source: 'values', values: ['WRITTEN'] },
                        ],
                        values: {
                            SHARED: { description: 'its own' },
                            OWN: { description: 'listed' },
                            OLD: { description: '', versions: ['1'] },
                        },
                    },
                    zzzother: {
                        values: {
                            SHARED: { description: "the part's" },
                            OTHER: { description: 'of the part' },
                        },
                    },
                },
            },
            '3'
        );

        assert.deepStrictEqual(valuesOf('zzzboth'), {
            SHARED: 'its own',
            OTHER: 'of the part',
            WRITTEN: '',
            OWN: 'listed',
        });
    });

    const attribute = { description: '', default_value: null };

    /** These Datasets, with a Mechanic `zzz` whose attribute `shape` is of this Enum. */
    function withMechanicOf(enumName: string, datasets: Datasets): Datasets {
        const shape = { ...attribute, name: ['shape'], type: 'enum' as const, enum: enumName };
        const mechanic = { class: 'Zzz', name: ['zzz'], description: '', link: '' };
        return {
            ...datasets,
            objectTypes: { mechanic: {} },
            objects: { mechanic: { MythicMobs: [{ ...mechanic, attributes: [shape] }] } },
        };
    }

    /** Whether the Mechanic `zzz` has the attribute. */
    function hasAttribute(name: string): boolean {
        const mechanic = ScribeMechanicHandler.registry.mechanic.getMechanicByName('zzz');
        assert.ok(mechanic);
        return mechanic.getAttributeByName(name) !== undefined;
    }

    test('the attributes of the values of an Enum with `parts` are those of a Mechanic with an attribute of it', async () => {
        const enums: Datasets['enums'] = {
            zzzboth: {
                parts: [{ source: 'values', values: ['WRITTEN'] }],
                values: { SPHERE: { attributes: [{ ...attribute, name: ['radius'] }] } },
            },
        };
        await load(withMechanicOf('zzzboth', { minecraftVersions, enums }), '3');

        assert.ok(hasAttribute('radius'));
    });

    /** Datasets with this Enum alone. */
    const ofEnum = (zzzenum: Enum): Datasets => ({ minecraftVersions, enums: { zzzenum } });

    test('a Custom value with `versions` replaces the built-in one in those Minecraft versions alone', async () => {
        const builtIn = ofEnum({
            values: {
                SHARED: { description: 'built-in' },
                VARIED: [
                    { description: 'built-in, new', versions: ['3', '2'] },
                    { description: 'built-in, old', versions: ['1'] },
                ],
            },
        });
        const custom = ofEnum({
            values: {
                SHARED: { description: 'custom', versions: ['3', '1'] },
                VARIED: [{ description: 'custom, old', versions: ['1'] }],
            },
        });

        await load(builtIn, '3', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), { SHARED: 'custom', VARIED: 'built-in, new' });
        await load(builtIn, '2', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), {
            SHARED: 'built-in',
            VARIED: 'built-in, new',
        });
        await load(builtIn, '1', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), { SHARED: 'custom', VARIED: 'custom, old' });
    });

    test('a value called as a field that every object has, such as `__proto__`, is a value', async () => {
        const names = ['__proto__', 'constructor', 'A'];
        const values = Object.fromEntries(names.map((name) => [name, { description: name }]));

        await load(ofEnum({ values }), '3');

        assert.deepStrictEqual(
            [...getScribeEnumHandler().getEnum('zzzenum')!.getDataset(noNodesInUse).keys()],
            names
        );
    });

    test('the parts of a Custom Enum win over the values of the built-in one, its own values over its parts, and a later Custom dataset over both', async () => {
        const described = (description: string, ...names: string[]): Enum['values'] =>
            Object.fromEntries(names.map((name) => [name, { description }]));
        const of = (source: string) => [{ source: 'enum' as const, enum: source }];

        await load(
            ofEnum({ values: described('built-in', 'A', 'B', 'C', 'D') }),
            '3',
            ofEnum({ parts: of('zzzfirst'), values: described('first, values', 'C', 'D') }),
            {
                enums: {
                    zzzfirst: { values: described('first, parts', 'B', 'C', 'D') },
                    zzzsecond: { values: described('second, parts', 'D') },
                },
            },
            { enums: { zzzenum: { parts: of('zzzsecond') } } }
        );

        assert.deepStrictEqual(valuesOf('zzzenum'), {
            A: 'built-in',
            B: 'first, parts',
            C: 'first, values',
            D: 'second, parts',
        });
    });

    const written: Pick<Enum, 'parts'> = { parts: [{ source: 'values', values: ['WRITTEN'] }] };
    for (const [kind, ofParts] of [
        ['with `values` alone', {}],
        ['with `parts` too', written],
    ] as const) {
        test(`in an Enum ${kind}, a Custom value at another name of a built-in value wins, and the built-in value keeps its own name`, async () => {
            const builtIn = ofEnum({
                ...ofParts,
                values: { CASTER: { name: ['SELF'], description: 'built-in' } },
            });
            const custom = ofEnum({
                values: { SELF: { name: ['ME'], description: 'custom' } },
            });

            await load(builtIn, '3', custom);

            const { WRITTEN, ...values } = valuesOf('zzzenum');
            assert.strictEqual(WRITTEN, ofParts === written ? '' : undefined);
            assert.deepStrictEqual(values, { CASTER: 'built-in', SELF: 'custom', ME: 'custom' });
        });

        test(`in an Enum ${kind}, a Custom value without attributes takes those of the value it replaces from a Mechanic`, async () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const flat = { attributes: [{ ...attribute, name: ['width'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round, SQUARE: flat } });
            const datasets = withMechanicOf('zzzenum', builtIn);

            await load(datasets, '3', ofEnum({ values: { SPHERE: { description: 'custom' } } }));
            assert.ok(!hasAttribute('radius'));
            assert.ok(hasAttribute('width'));

            const none = ofEnum({ values: { SPHERE: {}, SQUARE: {} } });
            await load(datasets, '3', none);
            assert.ok(!hasAttribute('radius'));
            assert.ok(!hasAttribute('width'));
        });

        test(`in an Enum ${kind}, a value of a Custom part takes the attributes of the value it replaces from a Mechanic`, async () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const flat = { attributes: [{ ...attribute, name: ['width'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round, SQUARE: flat } });
            const custom = ofEnum({ parts: [{ source: 'values', values: ['SPHERE'] }] });

            await load(withMechanicOf('zzzenum', builtIn), '3', custom);

            assert.strictEqual(valuesOf('zzzenum').SPHERE, '');
            assert.ok(!hasAttribute('radius'));
            assert.ok(hasAttribute('width'));
        });

        test(`in an Enum ${kind}, a Custom part of an Enum that opens the colour picker opens nothing as the Datasets load`, async () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round } });
            const custom = ofEnum({ parts: [{ source: 'enum', enum: 'color' }] });
            const inserted: string[] = [];
            setColorInserter((color) => {
                inserted.push(color);
                return Promise.resolve();
            });
            try {
                await load(withMechanicOf('zzzenum', builtIn), '3', custom);

                assert.ok(hasAttribute('radius'));
                assert.deepStrictEqual(inserted, []);
            } finally {
                setColorInserter(() => Promise.resolve());
            }
        });
    }
});
