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
import { getScribeEnumHandler } from '../../../src/core/datasets/ScribeEnum';
import { ScribeMechanicHandler } from '../../../src/core/datasets/ScribeMechanic';
import { type Enum } from '../../../src/core/datasets/types/Enum';
import { type CustomDataset, setSettings } from '../../../src/core/settings';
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
        const values = getScribeEnumHandler().getEnum(name)?.getDataset() ?? new Map();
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

    test('the attributes of the values of an Enum with `parts` are those of a Mechanic with an attribute of it', async () => {
        const attribute = { description: '', default_value: null };
        await load(
            {
                minecraftVersions,
                objectTypes: { mechanic: {} },
                enums: {
                    zzzboth: {
                        parts: [{ source: 'values', values: ['WRITTEN'] }],
                        values: { SPHERE: { attributes: [{ ...attribute, name: ['radius'] }] } },
                    },
                },
                objects: {
                    mechanic: {
                        MythicMobs: [
                            {
                                class: 'Zzz',
                                name: ['zzz'],
                                description: '',
                                link: '',
                                attributes: [
                                    {
                                        ...attribute,
                                        name: ['shape'],
                                        type: 'enum',
                                        enum: 'zzzboth',
                                    },
                                ],
                            },
                        ],
                    },
                },
            },
            '3'
        );

        const mechanic = ScribeMechanicHandler.registry.mechanic.getMechanicByName('zzz');
        assert.ok(mechanic?.getAttributeByName('radius'));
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
});
