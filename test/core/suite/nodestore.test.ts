import * as assert from 'assert';

import { URI } from 'vscode-uri';

import type { Datasets } from '../../../src/core/datasets/types/generated';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import type { ShownFinding } from '../../../src/core/checks';
import { FindingsReport, NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { Check, type CheckLevel } from '../../../src/core/packageData';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { mobType, nodeFileType } from '../nodeFileType';
import { assertQuick } from '../quick';
import { shippedBuiltInNames, shippedDatasets, shippedFileTypes } from '../shippedDatasets';
import { listing, useDatasets, useNodeDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

const a = 'untitled:a.yml';
const b = 'untitled:b.yml';

// The store reads plain text: no document, no editor.
suite('The document store', () => {
    suiteSetup(() => useNodeDatasets());
    suiteTeardown(() => useDatasets());

    /** The Findings that the store reported, by document. */
    let reported: Map<string, ShownFinding[]>;
    let store: NodeStore;

    /** Keeps the Findings that a store reports, as the extension's warnings show them. */
    function keepFindingsIn(found: Map<string, ShownFinding[]>): FindingsReport {
        return {
            report: (uri, findings) => found.set(uri, findings),
            forget: (uri) => found.delete(uri),
            forgetAll: () => found.clear(),
        };
    }

    // Every Check at `"warning"`, unless a test says otherwise.
    setup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        reported = new Map();
        store = new NodeStore({ findings: keepFindingsIn(reported) });
    });
    suiteTeardown(() => setSettings(defaultSettings()));

    /** The messages of the warnings that the store sent for a document. */
    function warnings(uri: string): string[] {
        return (reported.get(uri) ?? []).map(({ message }) => message);
    }

    test('keeps the Nodes of each file that defines a name', () => {
        store.replaceDocument(a, mobType, 'Foo:\n  Health: 1\n');
        store.replaceDocument(b, mobType, 'Bar:\n  Health: 1\nFoo:\n  Health: 2\n');

        assert.deepStrictEqual(
            store
                .getNodes('mob', 'Foo')
                .map(({ uri, name }) => `${URI.parse(uri).path}:${name.range.start.line}`),
            ['a.yml:0', 'b.yml:2']
        );
    });

    test('counts the Nodes of every document, two of one name included', () => {
        store.replaceDocument(a, mobType, 'Foo:\n  Health: 1\n');
        store.replaceDocument(b, mobType, 'Bar:\n  Health: 1\nFoo:\n  Health: 2\n');

        assert.strictEqual(store.nodeCount(), 3);
    });

    test('a name stays while another file defines it (B5)', () => {
        store.replaceDocument(a, mobType, 'Foo:\n  Health: 1\n');
        store.replaceDocument(b, mobType, 'Foo:\n  Health: 2\n');
        store.replaceDocument(a, mobType, 'Renamed:\n  Health: 1\n');

        assert.deepStrictEqual(
            store.getNodes('mob', 'Foo').map(({ uri }) => URI.parse(uri).path),
            ['b.yml']
        );
        assert.strictEqual(store.getNode('mob', 'Renamed')?.uri, a);
    });

    test('a kind of Node keeps its own names', () => {
        store.replaceDocument(a, mobType, 'Foo:\n  Health: 1\n');
        store.replaceDocument(b, nodeFileType('metaskill'), 'Foo:\n  Skills: []\n');

        assert.strictEqual(store.getNode('mob', 'Foo')?.uri, a);
        assert.strictEqual(store.getNode('metaskill', 'Foo')?.uri, b);
        assert.deepStrictEqual(
            store.nodesOf('mob').map(({ name }) => name.text),
            ['Foo']
        );
    });

    suite('Warnings', () => {
        test('each names its Check, and has the level that the settings give it', () => {
            const spawn = nodeFileType('randomspawn', {
                Types: { type: 'list', of: 'mob', unique: true, description: '' },
            });
            const levels: Record<string, CheckLevel> = { 'missing-node': 'error' };
            setSettings(defaultSettings({ checkLevel: (check) => levels[check] ?? 'warning' }));
            store.replaceDocument(a, mobType, 'A:\n  Health: 1\nB:\n  Template: A, A\n');
            store.replaceDocument(b, spawn, 'S:\n  Types:\n  - Zed\n  - Zed\n');

            const named = (uri: string) =>
                (reported.get(uri) ?? []).map(({ check, level }) => `${check} ${level}`);
            assert.deepStrictEqual(
                [named(a), named(b)],
                [
                    ['duplicate-template warning'],
                    ['duplicate-entry warning', 'missing-node error', 'missing-node error'],
                ]
            );
        });

        test('of a Check that is off are not sent', () => {
            setSettings(
                defaultSettings({
                    checkLevel: (check) => (check === 'missing-node' ? 'off' : 'warning'),
                })
            );
            store.replaceDocument(
                a,
                mobType,
                'A:\n  Health: 1\nB:\n  Template: A, A\n  Mount: Zed\n'
            );

            assert.deepStrictEqual(warnings(a), ['Duplicate template A found in mob B']);
            assert.deepStrictEqual(
                store.findingsOf(a).map(({ check }) => check),
                ['duplicate-template']
            );
        });

        test('show when the user set no level: every Check is on by default', () => {
            const { checkLevel } = defaultSettings();
            assert.deepStrictEqual(
                Check.filter((check) => checkLevel(check) === 'off'),
                []
            );

            setSettings(defaultSettings());
            store.replaceDocument(a, mobType, 'Rider:\n  Mount: Zed\n');
            assert.deepStrictEqual(
                reported.get(a)?.map(({ check, level }) => `${check} ${level}`),
                ['missing-node warning']
            );
        });

        test('are all sent again, at the levels the settings give now', () => {
            store.replaceDocument(a, mobType, 'Rider:\n  Mount: Zed\n');
            setSettings(defaultSettings({ checkLevel: () => 'off' }));
            assert.deepStrictEqual(warnings(a), ['Unresolved mob at Rider -> Zed']);

            store.publishAll();
            assert.deepStrictEqual(warnings(a), []);
        });

        test('a Link to a name that no file defines warns', () => {
            store.replaceDocument(a, mobType, 'Rider:\n  Mount: Zed\n');
            assert.deepStrictEqual(warnings(a), ['Unresolved mob at Rider -> Zed']);
            assert.deepStrictEqual(
                reported.get(a)?.map(({ range }) => range.start.line),
                [1]
            );
        });

        test('go away when another file adds the name, and come back when it goes', () => {
            store.replaceDocument(a, mobType, 'Rider:\n  Mount: Zed\n');

            store.replaceDocument(b, mobType, 'Zed:\n  Health: 1\n');
            assert.deepStrictEqual(warnings(a), []);

            store.replaceDocument(b, mobType, 'Other:\n  Health: 1\n');
            assert.deepStrictEqual(warnings(a), ['Unresolved mob at Rider -> Zed']);

            store.replaceDocument(b, mobType, 'Zed:\n  Health: 1\n');
            store.forgetDocument(b);
            assert.deepStrictEqual(warnings(a), ['Unresolved mob at Rider -> Zed']);
        });

        test('a name that another file still defines does not warn', () => {
            store.replaceDocument(a, mobType, 'Rider:\n  Mount: Zed\n');
            store.replaceDocument(b, mobType, 'Zed:\n  Health: 1\nZed2:\n  Health: 1\n');
            const c = 'untitled:c.yml';
            store.replaceDocument(c, mobType, 'Zed:\n  Health: 2\n');
            store.forgetDocument(b);

            assert.deepStrictEqual(warnings(a), []);
        });

        suite('of a word of a Composed Enum', () => {
            const skills = nodeFileType('metaskill', {
                Spell: { type: 'boolean', description: '' },
                Template: { type: 'csv', of: 'metaskill', template: true, description: '' },
                Skills: { type: 'list', description: '' },
            });

            suiteSetup(() =>
                useNodeDatasets({
                    objects: {
                        mechanic: {
                            MythicMobs: [
                                {
                                    class: 'teach',
                                    name: ['teach'],
                                    description: '',
                                    link: '',
                                    attributes: [
                                        {
                                            name: ['spell'],
                                            description: '',
                                            default_value: '',
                                            type: 'enum',
                                            enum: 'spell',
                                        },
                                    ],
                                },
                            ],
                        },
                    },
                })
            );
            suiteTeardown(() => useNodeDatasets());

            test('`spell` names a metaskill only when it has `Spell: true`, its own or its template’s', () => {
                store.replaceDocument(
                    b,
                    skills,
                    'Base:\n  Spell: true\nFire:\n  Template: Base\nWalk:\n  Spell: false\nRun:\n  Skills: []\n'
                );
                store.replaceDocument(
                    a,
                    skills,
                    'Caster:\n  Skills:\n  - teach{spell=Base}\n  - teach{spell=Fire}\n  - teach{spell=Walk}\n  - teach{spell=Run}\n'
                );

                assert.deepStrictEqual(warnings(a), [
                    'Unresolved metaskill at Caster -> Walk',
                    'Unresolved metaskill at Caster -> Run',
                ]);
            });

            test('a quoted `Spell: "true"` or `Type: "FURNITURE"` counts as written without its quotes', () => {
                store.replaceDocument(
                    b,
                    skills,
                    'Fire:\n  Spell: "true"\nIce:\n  Spell: \'true\'\n'
                );
                store.replaceDocument(
                    a,
                    skills,
                    'Caster:\n  Skills:\n  - teach{spell=Fire}\n  - teach{spell=Ice}\n'
                );
                assert.deepStrictEqual(warnings(a), []);

                const c = 'untitled:c.yml';
                const d = 'untitled:d.yml';
                store.replaceDocument(
                    c,
                    nodeFileType('item'),
                    'Chair:\n  Type: "FURNITURE"\nStool:\n  Type: \'FURNITURE\'\nOre:\n  Type: "BLOCK"\n'
                );
                store.replaceDocument(
                    d,
                    nodeFileType('mob', {
                        Seat: { type: 'enum', enum: 'furniture', description: '' },
                    }),
                    'Rider:\n  Seat: Chair\nSitter:\n  Seat: Stool\nMiner:\n  Seat: Ore\n'
                );
                assert.deepStrictEqual(warnings(d), ['Unresolved item at Miner -> Ore']);
            });

            const caster = 'Caster:\n  Skills:\n  - teach{spell=Fire}\n';

            test('another file gets a Finding at its Link to a spell when the metaskill loses `Spell: true`, and loses the Finding when the metaskill gets it back', () => {
                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n');
                store.replaceDocument(a, skills, caster);
                assert.deepStrictEqual(warnings(a), []);

                store.replaceDocument(b, skills, 'Fire:\n  Spell: false\n');
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);

                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), []);
            });

            test('the same when the metaskill gets `Spell: true` only from a template, and the template’s file is edited or forgotten', () => {
                const c = 'untitled:c.yml';
                store.replaceDocument(c, skills, 'Base:\n  Spell: true\n');
                store.replaceDocument(b, skills, 'Fire:\n  Template: Base\n');
                store.replaceDocument(a, skills, caster);
                assert.deepStrictEqual(warnings(a), []);

                store.replaceDocument(c, skills, 'Base:\n  Spell: false\n');
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);

                store.replaceDocument(c, skills, 'Base:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), []);

                store.forgetDocument(c);
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);
            });

            test('when two files define the metaskill, an edit keeps the first one first, and another file follows the one that the store holds', () => {
                const d = 'untitled:d.yml';
                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n');
                store.replaceDocument(d, skills, 'Fire:\n  Spell: false\n');
                store.replaceDocument(a, skills, caster);
                assert.deepStrictEqual(warnings(a), []);

                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n  Skills: []\n');
                assert.deepStrictEqual(warnings(a), []);

                // Without its Fire, `b` leaves that of `d` first, and its Fire comes back after.
                store.replaceDocument(b, skills, 'Other:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);
                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);

                store.replaceDocument(d, skills, 'Fire:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), []);
            });

            test('a metaskill whose templates lead to one that a file comes to define, or forgets', () => {
                const c = 'untitled:c.yml';
                const d = 'untitled:d.yml';
                store.replaceDocument(b, skills, 'Fire:\n  Template: Middle\n');
                store.replaceDocument(d, skills, 'Middle:\n  Template: Base\n');
                store.replaceDocument(a, skills, caster);
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);

                store.replaceDocument(c, skills, 'Base:\n  Spell: true\n');
                assert.deepStrictEqual(warnings(a), []);

                store.forgetDocument(c);
                assert.deepStrictEqual(warnings(a), ['Unresolved metaskill at Caster -> Fire']);
            });

            test('an edit of an option that no `where` reads checks no other file again', () => {
                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n  Skills: []\n');
                store.replaceDocument(a, skills, caster);
                reported.clear();

                store.replaceDocument(b, skills, 'Fire:\n  Spell: true\n  Skills:\n  - delay 1\n');
                assert.deepStrictEqual([...reported.keys()], [b]);
            });
        });

        test('include the findings of the reading', () => {
            store.replaceDocument(a, mobType, 'A:\n  Health: 1\nB:\n  Template: A, A\n');
            assert.deepStrictEqual(
                reported.get(a)?.map(({ message, range }) => `${message} ${range.start.line}`),
                ['Duplicate template A found in mob B 3']
            );
        });
    });

    suite('Path case', () => {
        const lower = 'file:///w/MythicMobs/Mobs/a.yml';
        const upper = 'file:///w/MythicMobs/Mobs/A.yml';

        test('where paths ignore case, two casings of a file are one document, under the URI given last', () => {
            const ignoring = new NodeStore({
                findings: keepFindingsIn(reported),
                pathsIgnoreCase: true,
            });
            ignoring.replaceDocument(lower, mobType, 'Rider:\n  Mount: Zed\n');
            ignoring.replaceDocument(upper, mobType, 'Rider:\n  Mount: Zod\n');

            assert.deepStrictEqual(
                ignoring.nodesOf('mob').map(({ uri }) => uri),
                [upper]
            );
            assert.deepStrictEqual([...reported.keys()], [upper]);
            assert.deepStrictEqual(
                ignoring.findingsOf(lower).map(({ message }) => message),
                ['Unresolved mob at Rider -> Zod']
            );

            ignoring.forgetDocument(lower);
            assert.deepStrictEqual([ignoring.nodeCount(), reported.size], [0, 0]);
        });

        test('where paths keep their case, two casings are two documents', () => {
            store.replaceDocument(lower, mobType, 'Foo:\n  Health: 1\n');
            store.replaceDocument(upper, mobType, 'Foo:\n  Health: 1\n');

            assert.strictEqual(store.nodeCount(), 2);
        });

        test('the documents under a folder, in any case where paths ignore it', () => {
            const ignoring = new NodeStore({ pathsIgnoreCase: true });
            ignoring.replaceDocument(upper, mobType, 'Foo:\n  Health: 1\n');
            ignoring.replaceDocument('file:///w/MythicMobs/Mobs/Deep/b.yml', mobType, '');
            ignoring.replaceDocument('file:///w/MythicMobs/Mobsters.yml', mobType, '');

            assert.deepStrictEqual(ignoring.urisUnder(['file:///w/mythicmobs/mobs']), [
                upper,
                'file:///w/MythicMobs/Mobs/Deep/b.yml',
            ]);
            assert.deepStrictEqual(ignoring.urisUnder(['file:///w/MythicMobs/Mobs/']), [
                upper,
                'file:///w/MythicMobs/Mobs/Deep/b.yml',
            ]);
            assert.deepStrictEqual(ignoring.urisUnder([lower]), [upper]);
            assert.deepStrictEqual(store.urisUnder(['file:///w/MythicMobs/mobs']), []);
        });

        test('the Nodes of the documents at some URIs, in any case where paths ignore it', () => {
            const ignoring = new NodeStore({ pathsIgnoreCase: true });
            ignoring.replaceDocument(lower, mobType, 'Foo:\n  Health: 1\n');
            ignoring.replaceDocument(
                'file:///w/MythicMobs/Mobs/b.yml',
                mobType,
                'Bar:\n  Health: 1\n'
            );
            store.replaceDocument(lower, mobType, 'Foo:\n  Health: 1\n');

            assert.deepStrictEqual(
                ignoring
                    .nodesIn([upper, 'file:///w/MythicMobs/Mobs/c.yml'])
                    .map(({ name }) => name.text),
                ['Foo']
            );
            assert.deepStrictEqual(store.nodesIn([upper]), []);
        });
    });

    suite('Built-in names', () => {
        const description = '';
        const caster = nodeFileType('mob', {
            Cost: { type: 'list', of: 'reagent', description },
            Enchantments: { type: 'list', of: 'enchantment', description },
        });
        const text =
            'Caster:\n  Cost:\n  - HEALTH 5\n  - NOPE 1\n  Enchantments:\n  - sharpness 1\n';

        /** The lists of reagent and enchantment names, and these Enums. */
        const useLists = (enums: Datasets['enums'] = {}) =>
            useNodeDatasets({
                enums: {
                    [shippedBuiltInNames('reagent')]: listing('HEALTH'),
                    [shippedBuiltInNames('enchantment')]: listing('SHARPNESS'),
                    ...enums,
                },
            });

        suiteSetup(() => useLists());
        suiteTeardown(() => useNodeDatasets());

        /** The Links of the Node of a document. */
        function links(uri: string): string[] {
            const node = store.nodesOf('mob').find((found) => found.uri === uri)!;
            return store
                .linksOf(node)
                .map(({ link }) => `${link.nodeKinds.join('|')} ${link.name}`);
        }

        test('a reagent or enchantment name that only a list knows is no Link', () => {
            store.replaceDocument(a, caster, text);

            assert.deepStrictEqual(links(a), ['reagent NOPE']);
            assert.deepStrictEqual(warnings(a), ['Unresolved reagent at Caster -> NOPE']);
        });

        test('it is a Link once a file defines the Node', () => {
            store.replaceDocument(a, caster, text);
            store.replaceDocument(b, nodeFileType('reagent'), 'HEALTH:\n  Display: x\n');
            store.replaceDocument(
                'untitled:c.yml',
                nodeFileType('enchantment'),
                'sharpness:\n  Display: x\n'
            );

            assert.deepStrictEqual(links(a), [
                'reagent HEALTH',
                'reagent NOPE',
                'enchantment sharpness',
            ]);
        });

        test('a namespace that a part of the Enum has as its prefix finds the Node of such a key', () => {
            useLists({
                keyedenchantment: {
                    parts: [
                        { source: 'nodes', fileType: 'enchantment' },
                        {
                            source: 'nodes',
                            fileType: 'enchantment',
                            prefix: 'mythicenchants:',
                        },
                    ],
                },
            });
            try {
                const item = nodeFileType('mob', {
                    Enchantments: { type: 'list', of: 'keyedenchantment', description },
                });
                for (const key of ['mythicenchants:foo', '"mythicenchants:foo"', 'foo']) {
                    store.replaceDocument(
                        b,
                        nodeFileType('enchantment'),
                        `${key}:\n  Display: x\n`
                    );
                    store.replaceDocument(
                        a,
                        item,
                        'Sword:\n  Enchantments:\n  - mythicenchants:foo 2\n  - mythicenchants:nope 2\n'
                    );

                    assert.deepStrictEqual(links(a), ['enchantment foo', 'enchantment nope'], key);
                    assert.deepStrictEqual(
                        warnings(a),
                        ['Unresolved enchantment at Sword -> nope'],
                        key
                    );
                }
            } finally {
                useLists();
            }
        });

        suite('of `Drops`, as the Bundled copy writes their Schemas', () => {
            const shipped = (kind: 'mob' | 'item') =>
                nodeFileType(kind, shippedDatasets().schemas[kind]);
            const drops = 'Dropper:\n  Drops:\n  - DIAMOND 1\n';

            suiteSetup(() => useLists({ material: listing('DIAMOND'), droptype: listing('EXP') }));
            suiteTeardown(() => useLists());

            test('a material name that no item defines is no Link, and warns of nothing', () => {
                store.replaceDocument(a, shipped('mob'), drops);

                assert.deepStrictEqual(links(a), []);
                assert.deepStrictEqual(warnings(a), []);
            });

            test('a material name is a Link once an item file defines it', () => {
                store.replaceDocument(a, shipped('mob'), drops);
                store.replaceDocument(b, nodeFileType('item'), 'DIAMOND:\n  Id: STONE\n');

                assert.deepStrictEqual(links(a), ['item|droptable DIAMOND']);
                assert.deepStrictEqual(warnings(a), []);
            });

            test('a drop type or a droptable warns of nothing, and a name of nothing once', () => {
                store.replaceDocument(b, nodeFileType('droptable'), 'MyTable:\n  Display: x\n');
                store.replaceDocument(
                    a,
                    shipped('mob'),
                    'Dropper:\n  Drops:\n  - exp 10\n  - MyTable 1\n  - Nope 1\n'
                );

                assert.deepStrictEqual(warnings(a), [
                    'Unresolved item or droptable at Dropper -> Nope',
                ]);
            });

            test('so do the `Drops` of a furniture', () => {
                store.replaceDocument(b, nodeFileType('droptable'), 'MyTable:\n  Display: x\n');
                store.replaceDocument(
                    a,
                    shipped('item'),
                    'Chair:\n  Furniture:\n    Drops:\n    - exp 10\n    - MyTable 1\n    - Nope 1\n'
                );

                assert.deepStrictEqual(warnings(a), [
                    'Unresolved item or droptable at Chair -> Nope',
                ]);
            });

            test('thousands of drops that name nothing, beside thousands of items, are checked at once', () => {
                const count = 3000;
                const items = Array.from(
                    { length: count },
                    (_, index) => `Item${index}:\n  Id: STONE\n`
                );
                const drops = Array.from({ length: count }, (_, index) => `  - Nope${index} 1\n`);
                store.replaceDocument(b, nodeFileType('item'), items.join(''));
                assertQuick(() =>
                    store.replaceDocument(
                        a,
                        shipped('mob'),
                        `Dropper:\n  Drops:\n${drops.join('')}`
                    )
                );
                assert.strictEqual(warnings(a).length, count);
            });
        });
    });

    // Which kinds ignore capital letters is in the Datasets: here reagents do, and no other kind.
    suite('Names whatever their capital letters', () => {
        const description = '';
        const reagent = nodeFileType('reagent');
        const c = 'untitled:c.yml';
        const caster = nodeFileType('metaskill');
        const spends = (...names: string[]) =>
            ['Caster:', '  Skills:', ...names.map((name) => `  - spend{resource=${name};amount=1}`)]
                .map((row) => `${row}\n`)
                .join('');

        const spend: Mechanic = {
            plugin: 'MythicMobs',
            class: 'spend',
            name: ['spend'],
            description,
            link: '',
            attributes: [
                {
                    name: ['resource'],
                    description,
                    default_value: '',
                    type: 'enum',
                    enum: 'reagent',
                },
            ],
        };

        /**
         * Puts in use the shipped file types, where reagents alone ignore capital letters, or none,
         * with the mechanic `spend`, lists of reagent and item names, and these Datasets.
         */
        function useCases(reagentsIgnoreCase: boolean, datasets: Datasets = {}): void {
            useNodeDatasets({
                fileTypes: Object.fromEntries(
                    Object.entries(shippedFileTypes()).map(([key, type]) => [
                        key,
                        { ...type, namesIgnoreCase: reagentsIgnoreCase && key === 'reagent' },
                    ])
                ),
                objects: { mechanic: { MythicMobs: [spend] } },
                ...datasets,
                enums: {
                    [shippedBuiltInNames('reagent')]: listing('HEALTH'),
                    [shippedBuiltInNames('item')]: listing('STONE'),
                    ...datasets.enums,
                },
            });
        }

        setup(() => useCases(true));
        suiteTeardown(() => useNodeDatasets());

        /** The Findings that the store sent for a document, each with its Check. */
        const findings = (uri: string) =>
            (reported.get(uri) ?? []).map(({ check, message }) => `${check}: ${message}`);
        const written = (name: string, defined: string) =>
            `name-case: Reagent \`${name}\` is written \`${defined}\` where it is defined`;
        const unresolved = (name: string) =>
            `missing-node: Unresolved reagent at Caster -> ${name}`;

        test('a Link in another case names the Node, and is no missing Node', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));

            assert.strictEqual(store.getNode('reagent', 'RAGE')?.name.text, 'rage');
            assert.ok(store.hasNode('reagent', 'Rage'));
            assert.strictEqual(store.linksOf(store.getNode('metaskill', 'Caster')!).length, 1);
            assert.deepStrictEqual(findings(a), [written('RAGE', 'rage')]);
        });

        test('a name in a placeholder in another case names the Node too', () => {
            useCases(true, {
                placeholders: {
                    MythicMobs: {
                        'caster.reagent.[Reagent]': { aliases: [], description, returnType: 'ALL' },
                    },
                },
            });
            store.replaceDocument(
                a,
                caster,
                'Caster:\n  Skills:\n  - spend{amount=<caster.reagent.RAGE>}\n'
            );
            assert.deepStrictEqual(findings(a), [unresolved('RAGE')]);

            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            assert.deepStrictEqual(findings(a), [written('RAGE', 'rage')]);
        });

        test('when the file that defines the name is forgotten, the Link is a missing Node, until it is back', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));

            store.forgetDocument(b);
            assert.deepStrictEqual(findings(a), [unresolved('RAGE')]);

            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            assert.deepStrictEqual(findings(a), [written('RAGE', 'rage')]);
        });

        test('where a file not read may define the name as written, neither Check has a Finding', () => {
            store.checkNamesOnlyIn((uri) => uri !== a);
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, `${spends('RAGE')}  - spend{resource=Nope}\n`);
            assert.deepStrictEqual(findings(a), []);

            store.checkNamesOnlyIn(() => true);
            store.publishAll();
            assert.deepStrictEqual(findings(a), [written('RAGE', 'rage'), unresolved('Nope')]);
        });

        test('`name-case` is on the name alone, and the name as defined has none', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));
            const line = '  - spend{resource=';
            assert.deepStrictEqual(
                reported.get(a)?.map(({ check, range }) => ({ check, range })),
                [
                    {
                        check: 'name-case',
                        range: {
                            start: { line: 2, character: line.length },
                            end: { line: 2, character: line.length + 'RAGE'.length },
                        },
                    },
                ]
            );

            store.replaceDocument(a, caster, spends('rage'));
            assert.deepStrictEqual(findings(a), []);
        });

        test('with `name-case` off, a name in another case has no Finding', () => {
            setSettings(
                defaultSettings({
                    checkLevel: (check) => (check === 'name-case' ? 'off' : 'warning'),
                })
            );
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE', 'rage'));

            assert.deepStrictEqual(findings(a), []);
        });

        test('a line comment silences it', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(
                a,
                caster,
                'Caster:\n  Skills:\n  # mythicscribe-disable-next-line name-case\n  - spend{resource=RAGE}\n  - spend{resource=Rage}\n'
            );

            assert.deepStrictEqual(findings(a), [written('Rage', 'rage')]);
        });

        test('two spellings that files define are one name: both Nodes have it, and neither spelling has a Finding', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(c, reagent, 'RAGE:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE', 'rage'));

            assert.deepStrictEqual(
                store.getNodes('reagent', 'rage').map(({ uri }) => uri),
                [b, c]
            );
            assert.deepStrictEqual([...store.namedNodesOf('reagent').keys()], ['rage']);
            assert.deepStrictEqual(findings(a), []);

            store.replaceDocument(a, caster, spends('Rage'));
            assert.deepStrictEqual(findings(a), [written('Rage', 'rage')]);
        });

        test('when the file that defines the name changes its spelling, the other files follow', () => {
            const d = 'untitled:d.yml';
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));
            store.replaceDocument(d, caster, spends('rage'));
            assert.deepStrictEqual(findings(d), []);

            store.replaceDocument(b, reagent, 'Rage:\n  Display: x\n');

            assert.deepStrictEqual(findings(a), [written('RAGE', 'Rage')]);
            assert.deepStrictEqual(findings(d), [written('rage', 'Rage')]);
        });

        test('an edit that leaves the names as they are checks no other file again', () => {
            store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));
            reported.clear();

            store.replaceDocument(b, reagent, 'rage:\n  Display: y\n');
            assert.deepStrictEqual([...reported.keys()], [b]);
        });

        test('a Built-in name has a `name-case` Finding only while a file defines it in another case', () => {
            store.replaceDocument(a, caster, spends('HEALTH'));
            assert.deepStrictEqual(findings(a), []);

            store.replaceDocument(b, reagent, 'health:\n  Display: x\n');
            assert.deepStrictEqual(findings(a), [written('HEALTH', 'health')]);
        });

        suite('of a template', () => {
            const templated = nodeFileType('reagent', {
                Template: { type: 'csv', of: 'reagent', template: true, description },
            });
            const fury = (templates: string) => `Fury:\n  Template: ${templates}\n`;
            const missing = (name: string) =>
                `missing-node: Unresolved reagent template at Fury -> ${name}`;

            test('in another case it has a `name-case` Finding, on the name alone', () => {
                store.replaceDocument(b, reagent, 'rage:\n  Display: x\nmana:\n  Display: x\n');
                store.replaceDocument(a, templated, fury('mana, RAGE, NoSuchReagent'));

                assert.deepStrictEqual(findings(a), [
                    written('RAGE', 'rage'),
                    missing('NoSuchReagent'),
                ]);
                assert.deepStrictEqual(reported.get(a)?.[0].range, {
                    start: { line: 1, character: '  Template: mana, '.length },
                    end: { line: 1, character: '  Template: mana, RAGE'.length },
                });
            });

            test('it follows the spelling of the file that defines it, and goes with that file', () => {
                store.replaceDocument(a, templated, fury('RAGE'));
                assert.deepStrictEqual(findings(a), [missing('RAGE')]);

                store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
                assert.deepStrictEqual(findings(a), [written('RAGE', 'rage')]);

                store.replaceDocument(b, reagent, 'Rage:\n  Display: x\n');
                assert.deepStrictEqual(findings(a), [written('RAGE', 'Rage')]);

                store.replaceDocument(b, reagent, 'RAGE:\n  Display: x\n');
                assert.deepStrictEqual(findings(a), []);

                store.replaceDocument(b, reagent, 'rage:\n  Display: x\n');
                store.forgetDocument(b);
                assert.deepStrictEqual(findings(a), [missing('RAGE')]);
            });

            test('of a mob, whose exact name counts, it is a missing Node', () => {
                store.replaceDocument(b, mobType, 'Zed:\n  Health: 1\n');
                store.replaceDocument(a, mobType, 'Rider:\n  Template: zed\n');

                assert.deepStrictEqual(findings(a), [
                    'missing-node: Unresolved mob template at Rider -> zed',
                ]);
            });
        });

        test('a template that no file defines is a missing Node, until a file defines it', () => {
            const missing = ['missing-node: Unresolved mob template at Rider -> Nobody'];
            store.replaceDocument(b, mobType, 'Zed:\n  Health: 1\n');
            store.replaceDocument(a, mobType, 'Rider:\n  Template: Zed, Nobody\n');
            assert.deepStrictEqual(findings(a), missing);

            store.replaceDocument(c, mobType, 'Nobody:\n  Health: 1\n');
            assert.deepStrictEqual(findings(a), []);

            store.forgetDocument(c);
            assert.deepStrictEqual(findings(a), missing);
        });

        test('a template whose Node has its key in quotes is no missing Node', () => {
            store.replaceDocument(b, mobType, '"Zed":\n  Health: 1\n');
            store.replaceDocument(a, mobType, 'Rider:\n  Template: "Zed"\n  Mount: Zed\n');

            assert.deepStrictEqual(findings(a), []);
        });

        for (const key of ['Skeleton King', '"Skeleton King"']) {
            test(`\`${key}:\` is a Node, which a template and an option find`, () => {
                store.replaceDocument(b, mobType, `${key}:\n  Health: 1\n`);
                store.replaceDocument(
                    a,
                    mobType,
                    'Rider:\n  Template: Skeleton King, Nobody\n  Mount: Skeleton King\n'
                );

                assert.strictEqual(store.getNode('mob', 'Skeleton King')?.uri, b);
                assert.deepStrictEqual(findings(a), [
                    'missing-node: Unresolved mob template at Rider -> Nobody',
                ]);
            });
        }

        test('a missing name with a blank has one Finding, with the whole name, on all of it', () => {
            store.replaceDocument(b, mobType, 'Skeleton:\n  Health: 1\n');
            const missing = (option: string, kind: string) => {
                store.replaceDocument(a, mobType, `Old Rider:\n  ${option}: Skeleton King # a\n`);
                assert.deepStrictEqual(findings(a), [
                    `missing-node: Unresolved ${kind} at Old Rider -> Skeleton King`,
                ]);
                assert.deepStrictEqual(reported.get(a)?.[0].range, {
                    start: { line: 1, character: `  ${option}: `.length },
                    end: { line: 1, character: `  ${option}: Skeleton King`.length },
                });
            };
            missing('Mount', 'mob');
            missing('Template', 'mob template');
        });

        // MythicMobs looks a template up among the items of the files alone.
        test('a Built-in name is no template: a material is a missing Node there', () => {
            const item = nodeFileType('item', {
                Template: { type: 'csv', of: 'item', template: true, description: '' },
            });
            useCases(true, {
                enums: { [datasetsInUse().fileTypes.builtInNamesOf('item')!]: listing('DIAMOND') },
            });
            store.replaceDocument(a, item, 'Sword:\n  Template: DIAMOND\n');

            assert.deepStrictEqual(findings(a), [
                'missing-node: Unresolved item template at Sword -> DIAMOND',
            ]);
        });

        for (const kind of ['mob', 'stat', 'item', 'metaskill']) {
            test(`the exact name of a ${kind} counts: in another case it is a missing Node`, () => {
                // A kind has missing Nodes only once its list of Built-in names, if any, is loaded.
                const builtInNames = datasetsInUse().fileTypes.builtInNamesOf(kind);
                if (builtInNames) {
                    useCases(true, { enums: { [builtInNames]: listing() } });
                }
                const type = nodeFileType(kind);
                store.replaceDocument(b, type, 'Zed:\n  Health: 1\n');
                store.replaceDocument(c, type, `Walker:\n  # @${kind}: zed, Zed\n  Health: 1\n`);

                assert.strictEqual(store.getNode(kind, 'zed'), undefined);
                assert.deepStrictEqual(findings(c), [
                    `missing-node: Unresolved ${kind} at Walker -> zed`,
                ]);
            });
        }

        test('when new Datasets change whether the kind ignores capital letters, the names follow, and none of before stays', () => {
            store.replaceDocument(b, reagent, 'Rage:\n  Display: x\n');
            store.replaceDocument(a, caster, spends('RAGE'));
            const typeOf = (uri: string) => (uri === a ? caster : reagent);

            useCases(false);
            store.readAllAgain(typeOf);
            assert.deepStrictEqual(findings(a), [unresolved('RAGE')]);
            assert.strictEqual(store.getNode('reagent', 'rage'), undefined);

            useCases(true);
            store.readAllAgain(typeOf);
            assert.deepStrictEqual(findings(a), [written('RAGE', 'Rage')]);
            assert.strictEqual(store.getNodes('reagent', 'rage').length, 1);

            store.forgetDocument(b);
            assert.ok(!store.hasNode('reagent', 'Rage'));
        });
    });

    suite('Forgetting a document (B10)', () => {
        const skill = nodeFileType('metaskill', {});
        const text = 'Fire:\n  Skills:\n  - delay 20\n  - skill:NoSuchSkill\n';

        test('forgets its Nodes, marks, CodeLenses and warnings together', () => {
            store.replaceDocument(a, skill, text + 'Doc:\n  Skills:\n  - damage{a=<skill.x>}\n');
            assert.ok(store.marksOf(a).some(({ command }) => command));
            assert.notDeepStrictEqual(warnings(a), []);

            store.forgetDocument(a);

            assert.strictEqual(store.getNode('metaskill', 'Fire'), undefined);
            assert.deepStrictEqual(store.marksOf(a), []);
            assert.deepStrictEqual(store.findingsOf(a), []);
            assert.deepStrictEqual(warnings(a), []);
        });

        test('forgetting all of them forgets their warnings too', () => {
            store.replaceDocument(a, skill, text);
            store.replaceDocument(b, mobType, 'Rider:\n  Mount: Zed\n');

            store.forgetAll();

            assert.deepStrictEqual(store.nodesOf('metaskill'), []);
            assert.deepStrictEqual(store.marksOf(a), []);
            assert.deepStrictEqual([warnings(a), warnings(b)], [[], []]);
        });
    });

    // A document whose file type goes out of use keeps its text, and nothing else, until it returns.
    suite('A file type out of use and back', () => {
        const skill = nodeFileType('metaskill', {});
        const text = 'Fire:\n  Skills:\n  - skill:NoSuchSkill\n';
        const outOfUse = () => undefined;
        const inUse = () => skill;

        test('while out of use, the document has no Nodes, marks or Findings; back in use, it has them from its text', () => {
            store.replaceDocument(a, skill, text);
            const before = warnings(a);
            assert.ok(before.includes('Unresolved metaskill at Fire -> NoSuchSkill'));

            store.readAllAgain(outOfUse);

            assert.deepStrictEqual(store.nodesOf('metaskill'), []);
            assert.strictEqual(store.getNode('metaskill', 'Fire'), undefined);
            assert.deepStrictEqual(store.findingsOf(a), []);
            assert.deepStrictEqual(warnings(a), []);
            assert.strictEqual(store.nodeCount(), 0);

            store.readAllAgain(inUse);

            assert.strictEqual(store.getNode('metaskill', 'Fire')?.uri, a);
            assert.deepStrictEqual(warnings(a), before);
        });

        test('back in use, an open document is read from the editor', () => {
            store.replaceDocument(a, skill, text);
            store.readAllAgain(outOfUse);

            store.readAllAgain(inUse, () => 'Ice:\n  Skills: []\n');

            assert.deepStrictEqual(
                store.nodesOf('metaskill').map(({ name }) => name.text),
                ['Ice']
            );
        });

        test('a document out of use is among the documents under its folder, and is forgotten with it', () => {
            store.replaceDocument(a, skill, text);
            store.readAllAgain(outOfUse);

            assert.deepStrictEqual(store.urisUnder([a]), [a]);
            store.forgetDocument(a);
            store.readAllAgain(inUse);

            assert.deepStrictEqual(store.nodesOf('metaskill'), []);
        });

        test('forgetting all forgets a document out of use too', () => {
            store.replaceDocument(a, skill, text);
            store.readAllAgain(outOfUse);

            store.forgetAll();
            store.readAllAgain(inUse);

            assert.deepStrictEqual(store.nodesOf('metaskill'), []);
        });
    });

    suite('Marks an edit makes wrong', () => {
        const skill = nodeFileType('metaskill', { Skills: { type: 'list', description: '' } });
        // A delay on row 2, the CodeLens of B's parameter on row 3, a delay on row 5.
        const text = [
            'A:',
            '  Skills:',
            '  - delay 1',
            'B:',
            '  Skills:',
            '  - delay 2',
            '  - damage{a=<skill.power>}',
            '',
        ].join('\n');

        /** The marks of a document, as `<kind> <row>`, by row. */
        function marks(uri: string): string[] {
            return [...store.marksOf(uri)]
                .sort((x, y) => x.range.start.line - y.range.start.line)
                .map(({ kind, range }) => `${kind} ${range.start.line}`);
        }

        /** A change of the text from one place to another, as VS Code gives it. */
        function change(from: [number, number], to: [number, number], newText: string) {
            return {
                range: {
                    start: { line: from[0], character: from[1] },
                    end: { line: to[0], character: to[1] },
                },
                text: newText,
            };
        }

        setup(() => store.replaceDocument(a, skill, text));

        test('the document has a mark on each of three rows', () => {
            assert.deepStrictEqual(marks(a), [
                'delayTracking 2',
                'createMetaskillDocumentation 3',
                'delayTracking 5',
            ]);
        });

        test('MythicScribe.decorationOptions turns a kind of mark off, with no new reading', () => {
            const shown: Record<string, boolean> = {};
            setSettings(defaultSettings({ decorationShown: (kind) => shown[kind] ?? true }));
            const shownMarks = () => store.shownMarksOf(a).map(({ kind }) => kind);

            shown.delayTracking = false;
            assert.deepStrictEqual(shownMarks(), ['createMetaskillDocumentation']);

            shown.createMetaskillDocumentation = false;
            assert.deepStrictEqual(shownMarks(), []);

            shown.delayTracking = true;
            assert.deepStrictEqual(shownMarks(), ['delayTracking', 'delayTracking']);
        });

        test('typing within one row drops only the delay of that row', () => {
            assert.strictEqual(store.edited(a, [change([2, 11], [2, 11], '0')]), true);

            assert.deepStrictEqual(marks(a), ['createMetaskillDocumentation 3', 'delayTracking 5']);
        });

        test('typing on a row with no delay drops nothing', () => {
            assert.strictEqual(store.edited(a, [change([3, 1], [3, 1], 'x')]), false);

            assert.strictEqual(marks(a).length, 3);
        });

        test('inserting a line break drops every mark from its row down', () => {
            assert.strictEqual(store.edited(a, [change([3, 2], [3, 2], '\n')]), true);

            assert.deepStrictEqual(marks(a), ['delayTracking 2']);
        });

        test('deleting a line break drops every mark from its row down (B1)', () => {
            // Joins row 3 to row 2: the change has no text, and its range spans two rows.
            assert.strictEqual(store.edited(a, [change([2, 11], [3, 0], '')]), true);

            assert.deepStrictEqual(marks(a), []);
        });

        test('of several changes that move rows, every mark from the first of their rows down goes', () => {
            const changes = [change([5, 2], [5, 2], '\n'), change([3, 2], [3, 2], '\n')];

            assert.strictEqual(store.edited(a, changes), true);

            assert.deepStrictEqual(marks(a), ['delayTracking 2']);
        });

        test('an edit of a document the store does not hold changes nothing', () => {
            assert.strictEqual(store.edited(b, [change([0, 0], [1, 0], '')]), false);
        });
    });

    test('reading all documents at once checks each Link against every file', () => {
        store.replaceAll([
            { uri: a, fileType: mobType, text: 'Rider:\n  Mount: Zed\n  Template: Base\n' },
            { uri: b, fileType: mobType, text: 'Zed:\n  Health: 1\nBase:\n  Health: 1\n' },
        ]);
        assert.deepStrictEqual(warnings(a), []);
        assert.deepStrictEqual(warnings(b), []);
    });
});
