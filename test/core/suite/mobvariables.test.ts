import * as assert from 'assert';

import { completionsAt } from '../../../src/core/completions';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { setLogger } from '../../../src/core/log';
import type { ToolHook } from '../../../src/core/datasets/types/generated';
import { hoverAt } from '../../../src/core/hover';
import { MobMythicNode } from '../../../src/core/mythicnodes/MythicNode';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { getMobVariables } from '../../../src/core/schemas/actions/getMobVariables';
import { setSettings } from '../../../src/core/settings';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { mobType, nodeFileType } from '../nodeFileType';
import { quiet } from '../quietLogger';
import { shippedComposedEnums } from '../shippedDatasets';
import { useDatasets } from '../useDatasets';

suite('Variables of a mob', () => {
    // A template names a Node of a kind that the Datasets in use have, and an Enum draws from
    // Nodes while they say so.
    suiteSetup(() => useDatasets({ enums: shippedComposedEnums() }, { shipped: ['fileTypes'] }));
    suiteTeardown(() => useDatasets());

    /** The mob of the store after reading the text. */
    function read(text: string, name: string): [MobMythicNode, NodeStore] {
        const store = new NodeStore();
        store.replaceDocument('untitled:mobs.yml', mobType, text);
        const mob = store.getNode('mob', name);
        assert.ok(mob instanceof MobMythicNode);
        return [mob, store];
    }

    test('come from the templates too', () => {
        const [mob, store] = read(
            'base:\n  Variables:\n    x: 1\nmob:\n  Template: base\n  Variables:\n    y: 2\n',
            'mob'
        );
        assert.deepStrictEqual([...mob.variables(store)].sort(), ['x', 'y']);
        assert.deepStrictEqual([...mob.missingVariables(store)], ['x']);
    });

    test('are found when two mobs are templates of each other', () => {
        const [a, store] = read(
            'a:\n  Template: b\n  Variables:\n    x: 1\nb:\n  Template: a\n  Variables:\n    y: 2\n',
            'a'
        );
        assert.deepStrictEqual([...a.variables(store)].sort(), ['x', 'y']);
    });

    test('are found when a mob is its own template', () => {
        const [mob, store] = read('self:\n  Template: self\n  Variables:\n    x: 1\n', 'self');
        assert.deepStrictEqual([...mob.variables(store)], ['x']);
    });

    suite('as options', () => {
        const base = 'untitled:base.yml';
        const first = 'untitled:first.yml';
        const second = 'untitled:second.yml';
        const firstText = 'Zed:\n  Template: base\n  Variables:\n    x: 1\n';
        const secondText = 'Zed:\n  Template: base\n  Variables:\n    y: 2\n';
        const store = new NodeStore();

        suiteSetup(() => {
            store.replaceDocument(base, mobType, 'base:\n  Variables:\n    x: 1\n    y: 2\n');
            store.replaceDocument(first, mobType, firstText);
            store.replaceDocument(second, mobType, secondText);
        });

        /** The variables offered under `Variables` of Zed, asked in the document. */
        function offered(document?: { uri: string; text: string }): string[] {
            return [...getMobVariables('Zed', document, store, () => mobType)].sort();
        }

        test('come from the Node of the document asked about, when two files define it', () => {
            assert.deepStrictEqual(offered({ uri: first, text: firstText }), ['y']);
            assert.deepStrictEqual(offered({ uri: second, text: secondText }), ['x']);
        });

        test('come from the text of the document, saved or not', () => {
            assert.deepStrictEqual(offered({ uri: second, text: 'Zed:\n  Template: base\n' }), [
                'x',
                'y',
            ]);
        });

        test('complete under `Variables` with the Nodes in use that the completions are given', () => {
            const type = {
                ...nodeFileType('mob', {
                    Variables: {
                        type: 'section',
                        extends: 'mobvariables',
                        maxDepth: true,
                        keys: {},
                        description: '',
                    },
                }),
                triggerTypes: new Map(),
            };
            const text = 'Zed:\n  Template: base\n  Variables:\n    ';
            const labels = (nodes: NodeStore) =>
                (completionsAt(text, text.length, type, undefined, nodes) ?? []).map(
                    ({ label }) => label
                );
            assert.deepStrictEqual(labels(store), ['y']);
            assert.deepStrictEqual(labels(new NodeStore()), []);
        });

        test('come from the store when the document does not define the mob', () => {
            assert.deepStrictEqual(offered({ uri: second, text: 'Other:\n  Health: 1\n' }), ['y']);
            assert.deepStrictEqual(offered(), ['y']);
        });
    });

    // The document is read again for its mob, by the Schema that the completions are asked of.
    suite('complete in the document they are asked in', () => {
        const uri = 'file:///w/MythicMobs/Mobs/a.yml';
        const description = '';
        const mob: SchemaDataset = {
            Template: { type: 'csv', of: 'mob', template: true, description },
            Variables: { type: 'section', extends: 'mobvariables', maxDepth: true, description },
        };
        let warnings: string[];
        /** The mobs whose variables were asked for in the document, each a read of it. */
        let asked: string[];

        class AskedStore extends NodeStore {
            override variablesOfMob(mob: string, document?: { uri: string; text: string }) {
                if (document) {
                    asked.push(mob);
                }
                return super.variablesOfMob(mob, document);
            }
        }

        // The settings say which files are of mobs.
        suiteSetup(() => setSettings(defaultSettings()));
        setup(() => {
            // The log names a loop once for the Schemas in use, so each test has its own.
            useDatasets(
                { schemas: { mob }, enums: shippedComposedEnums() },
                { shipped: ['fileTypes'] }
            );
            warnings = [];
            asked = [];
            setLogger({ ...quiet, warn: (message) => warnings.push(message) });
        });
        teardown(() => setLogger(quiet));

        /** The variables offered at the `|` of the text, which the store holds too. */
        function offered(marked: string): string[] {
            const { text, offset } = splitCursor(marked);
            const fileType = datasetsInUse().fileTypes.getNodeFileType(uri)!;
            const store = new AskedStore();
            store.replaceDocument(uri, fileType, text);
            const items = completionsAt(text, offset, fileType, undefined, store, { uri });
            return (items ?? []).map(({ label }) => label);
        }

        const above = 'a:\n  Variables:\n    One: 1\nb:\n  Template: a\n  Variables:\n    ';
        const inherited = `${above}|`;

        test('when the template of the mob is in it too', () => {
            assert.deepStrictEqual(offered(inherited), ['One']);
        });

        test('and the log names no section that extends itself', () => {
            offered(inherited);
            assert.deepStrictEqual(warnings, []);
        });

        test('and the document is read again for that mob alone, not for each one above it', () => {
            offered(`c:\n  Variables:\n    Two:\n      x: 1\n    Three:\n    - x: 1\n${inherited}`);
            assert.deepStrictEqual(asked, ['b']);
        });

        test('and with a Tool hook that marks the values of the document', () => {
            const marking: ToolHook = {
                name: 'edit',
                form: 'mark',
                title: 'Edit',
                shown: true,
                match: { text: true },
                scope: 'line',
            };
            const tool = { name: 'Tool', author: '', url: 'https://tool.example', description };
            useDatasets(
                {
                    schemas: { mob },
                    enums: shippedComposedEnums(),
                    externalTools: [{ ...tool, hooks: [marking] }],
                },
                { shipped: ['fileTypes'] }
            );
            assert.deepStrictEqual(offered(inherited), ['One']);
            assert.deepStrictEqual(asked, ['b']);
        });

        test('and a hover reads the document again for no mob but its own', () => {
            const text = `${above}Own: 1\n`;
            const store = new AskedStore();
            const fileType = datasetsInUse().fileTypes.getNodeFileType(uri)!;
            store.replaceDocument(uri, fileType, text);
            hoverAt(text, text.indexOf('Own'), fileType, store, uri);
            assert.deepStrictEqual(asked, ['b']);
        });
    });
});
