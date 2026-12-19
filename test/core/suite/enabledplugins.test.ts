import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { SchemaOption } from '../../../src/core/datasets/types/Schema';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import type { FileType } from '../../../src/core/fileTypes';
import {
    type EnabledPlugins,
    pluginIsOn,
    pluginsTurnedOnOrOff,
    withPluginsFound,
} from '../../../src/core/enabledPlugins';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

/** A Mechanic of this name and Plugin, with no attributes. */
function mechanicOf(name: string, plugin: string): Mechanic {
    return { plugin, class: name, name: [name], description: '', link: '', attributes: [] };
}

// `MythicScribe.enabledPlugins`: which Plugins it turns on, and what a load adds to it.
suite('The enabled plugins', () => {
    teardown(() => {
        setSettings(defaultSettings());
        useDatasets();
    });

    /** Puts these Datasets in use as the extension does, with this `MythicScribe.enabledPlugins`. */
    function useWith(setting: EnabledPlugins, ...args: Parameters<typeof useDatasets>) {
        setSettings(defaultSettings({ isPluginEnabled: (plugin) => pluginIsOn(setting, plugin) }));
        return useDatasets(...args);
    }

    test('a Plugin that the setting does not name is on, and the load names every Plugin of its Datasets, to be added to the setting', () => {
        const setting = { A: false };
        const report = useWith(
            setting,
            {
                plugins: ['A', 'B'],
                objects: { mechanic: { A: [mechanicOf('aaa', 'A')], B: [mechanicOf('bbb', 'B')] } },
            },
            { shipped: ['objectTypes'] }
        );

        const mechanics = datasetsInUse().registries.of('mechanic')!;
        assert.strictEqual(mechanics.getMechanicByName('aaa'), undefined, 'A is on');
        assert.ok(mechanics.getMechanicByName('bbb'), 'B is off');
        assert.deepStrictEqual(report.plugins, ['A', 'B']);
        assert.deepStrictEqual(withPluginsFound(setting, report.plugins), { A: false, B: true });
    });

    test('the load names the Plugins of the Custom datasets’ Mechanics, Placeholders and File types, each once, after the built-in ones, even those turned off, and no Plugin where one has none', () => {
        const report = useWith(
            { C: false },
            { plugins: ['A'] },
            {
                shipped: ['objectTypes'],
                custom: [
                    { objects: { mechanic: { C: [mechanicOf('ccc', 'C')] } } },
                    {
                        placeholders: {
                            D: { 'zzz.name': { aliases: [], description: '', returnType: 'X' } },
                        },
                        fileTypes: {
                            zzz: { title: 'Zzz', plugin: 'E', folder: 'Zzzs' },
                            // A File type of no Plugin, which a Custom dataset can write.
                            none: { title: 'None', folder: 'Nones' } as FileType,
                        },
                        objects: { mechanic: { A: [mechanicOf('aaa', 'A')] } },
                    },
                ],
            }
        );

        assert.deepStrictEqual(report.plugins, ['A', 'C', 'D', 'E']);
    });

    test('the load names the Plugins of the Options of the Custom datasets’ Schemas, those of sections and parts too', () => {
        const option = (plugin?: string, more: Partial<SchemaOption> = {}): SchemaOption => ({
            type: 'string',
            description: '',
            ...(plugin === undefined ? {} : { plugin }),
            ...more,
        });
        const report = useWith(
            { G: false },
            { plugins: ['A'] },
            {
                custom: [
                    {
                        schemas: {
                            Zzz: {
                                Own: option('F'),
                                Section: option(undefined, {
                                    type: 'section',
                                    keys: { Inner: option('G') },
                                }),
                                Pair: option('A', {
                                    type: 'tuple',
                                    parts: [option('H'), option()],
                                }),
                            },
                        },
                    },
                ],
            }
        );

        assert.deepStrictEqual(report.plugins, ['A', 'F', 'G', 'H']);
    });

    test('the setting gains nothing when it names every Plugin found, whatever it turns off', () => {
        assert.strictEqual(withPluginsFound({ A: false, B: true }, ['B', 'A']), undefined);
    });

    suite('a change of the setting', () => {
        test('that turns a Plugin off, or back on by no longer naming it, turns it on or off', () => {
            assert.strictEqual(pluginsTurnedOnOrOff({ A: true }, { A: false }), true);
            assert.strictEqual(pluginsTurnedOnOrOff({}, { A: false }), true);
            assert.strictEqual(pluginsTurnedOnOrOff({ A: false, B: true }, { B: true }), true);
        });

        test('that only adds or drops Plugins that are on, as a load writes them, turns none on or off', () => {
            assert.strictEqual(pluginsTurnedOnOrOff({ A: false }, { A: false, B: true }), false);
            assert.strictEqual(pluginsTurnedOnOrOff({ A: false, B: true }, { A: false }), false);
            assert.strictEqual(pluginsTurnedOnOrOff({}, {}), false);
        });
    });
});
