import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { type EnumValues } from '../../../src/core/datasets/types/Enum';
import { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import { useDatasets } from '../useDatasets';

function effect(fields: Partial<Mechanic>): Mechanic {
    return {
        plugin: 'MythicMobs',
        class: 'C',
        name: [],
        description: 'Does it',
        link: '',
        attributes: [],
        ...fields,
    };
}

suite('Mechanics with the names of an Enum', () => {
    /** The registry of consume effects in use. */
    const registry = () => datasetsInUse().registries.of('consumeeffect')!;

    setup(() => setEnum());
    suiteTeardown(() => useDatasets());

    function loadEnum(...values: string[]) {
        setEnum(Object.fromEntries(values.map((value) => [value, {}])));
    }

    /** Puts in use the consume effects, one with the names of the Enum, whose values these are. */
    function setEnum(values?: EnumValues) {
        useDatasets(
            {
                objects: {
                    consumeeffect: {
                        MythicMobs: [
                            effect({ class: 'SOUND', name: ['sound'], description: 'Plays it' }),
                            effect({
                                class: 'DEFAULT',
                                names: 'effecttype',
                                attributes: [
                                    { name: ['duration'], description: '', default_value: '' },
                                ],
                            }),
                        ],
                    },
                },
                enums: values ? { effecttype: { values } } : {},
            },
            { shipped: ['objectTypes'] }
        );
    }

    function labels() {
        return registry().mechanicCompletions.map(({ label }) => label);
    }

    test('each value is a name, in any case', () => {
        loadEnum('SPEED', 'NIGHT_VISION');
        const speed = registry().getMechanicByName('Speed');
        assert.deepStrictEqual(speed?.name, ['speed']);
        assert.ok(speed.getAttributeByName('duration'));
        assert.ok(registry().getMechanicByName('night_vision'));
        assert.strictEqual(registry().getMechanicByName('slowness'), undefined);
    });

    test('the names complete after the others', () => {
        loadEnum('SPEED', 'NIGHT_VISION');
        assert.deepStrictEqual(labels(), ['sound', 'speed', 'night_vision']);
    });

    test('a name that a mechanic has already is not given to another', () => {
        loadEnum('SOUND', 'SPEED');
        assert.strictEqual(registry().getMechanicByName('sound')?.description, 'Plays it');
        assert.deepStrictEqual(labels(), ['sound', 'speed']);
    });

    test('the names follow the values of the Enum in use', () => {
        assert.strictEqual(registry().getMechanicByName('speed'), undefined);
        assert.deepStrictEqual(labels(), ['sound']);
        loadEnum('SPEED');
        assert.ok(registry().getMechanicByName('speed'));
        loadEnum('HASTE');
        assert.strictEqual(registry().getMechanicByName('speed'), undefined);
        assert.deepStrictEqual(labels(), ['sound', 'haste']);
    });

    test('the text of the value comes before that of the mechanic', () => {
        setEnum({ SPEED: { description: 'Faster' } });
        assert.strictEqual(registry().getMechanicByName('speed')?.description, 'Faster\n\nDoes it');
    });

    test('a set of Datasets without the Mechanics leaves no names', () => {
        loadEnum('SPEED');
        assert.ok(registry().getMechanicByName('speed'));
        useDatasets(
            { enums: { effecttype: { values: { SPEED: {} } } } },
            { shipped: ['objectTypes'] }
        );
        assert.strictEqual(registry().getMechanicByName('speed'), undefined);
    });

    test('other Object types do not get the names', () => {
        loadEnum('SPEED');
        assert.strictEqual(
            datasetsInUse().registries.of('mechanic')!.getMechanicByName('speed'),
            undefined
        );
    });
});
