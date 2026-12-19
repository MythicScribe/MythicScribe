import * as assert from 'assert';

import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import { setColorInserter } from '../../../src/core/datasets/ScribeEnum';
import { type Enum } from '../../../src/core/datasets/types/Enum';
import { setSettings } from '../../../src/core/settings';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { defaultSettings } from '../defaultSettings';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { useDatasets } from '../useDatasets';

// Built-in Datasets of this test alone, with Custom datasets on top.
suite('The values of an Enum', () => {
    teardown(() => {
        setSettings(defaultSettings());
        useDatasets();
    });

    /**
     * Puts these Datasets in use, with this Minecraft version in the settings, and a Custom
     * dataset of each of the `custom` ones, in their order: it gives the report of the load.
     */
    function load(datasets: Datasets, minecraftVersion?: string, ...custom: Datasets[]) {
        setSettings(defaultSettings({ minecraftVersion: () => minecraftVersion }));
        return useDatasets(datasets, { custom });
    }

    /** Each value of the Enum in use of this name, with its description. */
    function valuesOf(name: string): Record<string, string | undefined> {
        const values = datasetsInUse().enums.getEnum(name)?.getDataset(noNodesInUse) ?? new Map();
        return Object.fromEntries([...values].map(([key, about]) => [key, about.description]));
    }

    const minecraftVersions = ['3', '2', '1'];

    test('a value with `versions` is there in those Minecraft versions alone, with a gap between them too', () => {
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

        load(datasets, '3');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each', GAP: 'in two' });
        load(datasets, '2');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each' });
        load(datasets, '1');
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: 'in each', GAP: 'in two' });
    });

    test('a value with variants is the variant of the Minecraft version, and is not there when none is of it', () => {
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

        load(datasets, '3');
        assert.deepStrictEqual(valuesOf('zzzenum'), { BUTTON: 'the new one' });
        load(datasets, '1');
        assert.deepStrictEqual(valuesOf('zzzenum'), { BUTTON: 'the old one' });
        load(datasets, '2');
        assert.deepStrictEqual(valuesOf('zzzenum'), {});
    });

    test('a Minecraft version of the setting that the data lacks gives the newest of the data, and the load says so; `latest` and one that the data has do not', () => {
        const datasets = ofEnum({ values: { NEW: { description: '', versions: ['3'] } } });

        assert.strictEqual(load(datasets, '99').minecraftVersionNotFound, true);
        assert.deepStrictEqual(valuesOf('zzzenum'), { NEW: '' });
        assert.strictEqual(load(datasets, 'latest').minecraftVersionNotFound, false);
        assert.deepStrictEqual(valuesOf('zzzenum'), { NEW: '' });
        assert.strictEqual(load(datasets, '1').minecraftVersionNotFound, false);
        assert.deepStrictEqual(valuesOf('zzzenum'), {});
    });

    test('with data that lists no Minecraft version, the setting is kept: in a version that no value has, and with none, an Enum has the values of every version alone', () => {
        const datasets: Datasets = {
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

        assert.strictEqual(load(datasets, '99').minecraftVersionNotFound, false);
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: '' });
        load(datasets);
        assert.deepStrictEqual(valuesOf('zzzenum'), { ALWAYS: '' });
    });

    test('an Enum with `parts` and `values` has both, and one of its values wins over that of a part', () => {
        load(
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
        const mechanic = datasetsInUse().registries.of('mechanic')!.getMechanicByName('zzz');
        assert.ok(mechanic);
        return mechanic.getAttributeByName(name) !== undefined;
    }

    test('the attributes of the values of an Enum with `parts` are those of a Mechanic with an attribute of it', () => {
        const enums: Datasets['enums'] = {
            zzzboth: {
                parts: [{ source: 'values', values: ['WRITTEN'] }],
                values: { SPHERE: { attributes: [{ ...attribute, name: ['radius'] }] } },
            },
        };
        load(withMechanicOf('zzzboth', { minecraftVersions, enums }), '3');

        assert.ok(hasAttribute('radius'));
    });

    /** Datasets with this Enum alone. */
    const ofEnum = (zzzenum: Enum): Datasets => ({ minecraftVersions, enums: { zzzenum } });

    test('a Custom value with `versions` replaces the built-in one in those Minecraft versions alone', () => {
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

        load(builtIn, '3', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), { SHARED: 'custom', VARIED: 'built-in, new' });
        load(builtIn, '2', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), {
            SHARED: 'built-in',
            VARIED: 'built-in, new',
        });
        load(builtIn, '1', custom);
        assert.deepStrictEqual(valuesOf('zzzenum'), { SHARED: 'custom', VARIED: 'custom, old' });
    });

    test('a value called as a field that every object has, such as `__proto__`, is a value', () => {
        const names = ['__proto__', 'constructor', 'A'];
        const values = Object.fromEntries(names.map((name) => [name, { description: name }]));

        load(ofEnum({ values }), '3');

        assert.deepStrictEqual(
            [...datasetsInUse().enums.getEnum('zzzenum')!.getDataset(noNodesInUse).keys()],
            names
        );
    });

    test('the parts of a Custom Enum win over the values of the built-in one, its own values over its parts, and a later Custom dataset over both', () => {
        const described = (description: string, ...names: string[]): Enum['values'] =>
            Object.fromEntries(names.map((name) => [name, { description }]));
        const of = (source: string) => [{ source: 'enum' as const, enum: source }];

        load(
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
        test(`in an Enum ${kind}, a Custom value at another name of a built-in value wins, and the built-in value keeps its own name`, () => {
            const builtIn = ofEnum({
                ...ofParts,
                values: { CASTER: { name: ['SELF'], description: 'built-in' } },
            });
            const custom = ofEnum({
                values: { SELF: { name: ['ME'], description: 'custom' } },
            });

            load(builtIn, '3', custom);

            const { WRITTEN, ...values } = valuesOf('zzzenum');
            assert.strictEqual(WRITTEN, ofParts === written ? '' : undefined);
            assert.deepStrictEqual(values, { CASTER: 'built-in', SELF: 'custom', ME: 'custom' });
        });

        test(`in an Enum ${kind}, a Custom value without attributes takes those of the value it replaces from a Mechanic`, () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const flat = { attributes: [{ ...attribute, name: ['width'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round, SQUARE: flat } });
            const datasets = withMechanicOf('zzzenum', builtIn);

            load(datasets, '3', ofEnum({ values: { SPHERE: { description: 'custom' } } }));
            assert.ok(!hasAttribute('radius'));
            assert.ok(hasAttribute('width'));

            const none = ofEnum({ values: { SPHERE: {}, SQUARE: {} } });
            load(datasets, '3', none);
            assert.ok(!hasAttribute('radius'));
            assert.ok(!hasAttribute('width'));
        });

        test(`in an Enum ${kind}, a value of a Custom part takes the attributes of the value it replaces from a Mechanic`, () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const flat = { attributes: [{ ...attribute, name: ['width'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round, SQUARE: flat } });
            const custom = ofEnum({ parts: [{ source: 'values', values: ['SPHERE'] }] });

            load(withMechanicOf('zzzenum', builtIn), '3', custom);

            assert.strictEqual(valuesOf('zzzenum').SPHERE, '');
            assert.ok(!hasAttribute('radius'));
            assert.ok(hasAttribute('width'));
        });

        test(`in an Enum ${kind}, a Custom part of an Enum that opens the colour picker opens nothing as the Datasets load`, () => {
            const round = { attributes: [{ ...attribute, name: ['radius'] }] };
            const builtIn = ofEnum({ ...ofParts, values: { SPHERE: round } });
            const custom = ofEnum({ parts: [{ source: 'enum', enum: 'color' }] });
            const inserted: string[] = [];
            setColorInserter((color) => {
                inserted.push(color);
                return Promise.resolve();
            });
            try {
                load(withMechanicOf('zzzenum', builtIn), '3', custom);

                assert.ok(hasAttribute('radius'));
                assert.deepStrictEqual(inserted, []);
            } finally {
                setColorInserter(() => Promise.resolve());
            }
        });
    }
});
