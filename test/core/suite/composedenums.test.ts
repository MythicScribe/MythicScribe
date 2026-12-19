import * as assert from 'assert';

import type { Datasets } from '../../../src/core/datasets/types/generated';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { completionsAt } from '../../../src/core/completions';
import { type FileTypeInfo } from '../../../src/core/fileType';
import { findLinks, isNamed } from '../../../src/core/links';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { nodeFileType } from '../nodeFileType';
import { type DatasetsToUse, useDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

const description = '';

/** A document at the path below the folder of the plugins. */
function fileAt(place: string): string {
    return `file:///w/${place}`;
}

/** A file type of the key with only the Schema given, as a Dataset could add one. */
function testFileType(key: string, data: SchemaDataset): FileTypeInfo {
    return {
        ...nodeFileType('mob', data),
        key,
        kind: undefined,
        triggerTypes: new Map(),
    };
}

/** Puts in use the shipped Datasets, with these in place of those of their names, and Custom ones. */
function useShippedWith(datasets: Datasets = {}, { custom }: Pick<DatasetsToUse, 'custom'> = {}) {
    useDatasets(datasets, { shipped: 'all', custom });
}

// The Composed Enums of the Datasets that the extension ships, and a store of plain text, as the
// extension's.
suite('Composed Enums', () => {
    let store: NodeStore;

    suiteSetup(() => setSettings(defaultSettings()));
    suiteTeardown(() => useDatasets());
    setup(() => {
        useShippedWith();
        store = new NodeStore();
    });

    /** Writes a document at the path into the store, with the file type of its path. */
    function write(place: string, text: string): void {
        const uri = fileAt(place);
        store.replaceDocument(uri, datasetsInUse().fileTypes.getNodeFileType(uri)!, text);
    }

    function values(name: string): string[] {
        return [...datasetsInUse().enums.getEnum(name)!.getDataset(store).keys()];
    }

    test('every Enum that the code composed before comes from the data, with `drop`', () => {
        const composedBefore = [
            ...['mechaniclist', 'targeterlist', 'triggerlist', 'conditionlist'],
            ...['mob', 'metaskill', 'droptable', 'stat', 'pin', 'customplaceholder'],
            ...['randomspawn', 'equipmentset', 'mythicitem', 'archetype', 'reagent', 'menu'],
            'achievement',
            ...['item', 'targeter', 'trigger', 'reagentvalue', 'spell', 'furniture'],
            ...['customblock', 'block'],
            ...['mobschema', 'itemschema', 'metaskillschema', 'droptableschema', 'statschema'],
            ...['randomspawnschema', 'placeholderschema', 'equipmentsetschema', 'reagentschema'],
            ...['menuschema', 'achievementschema'],
        ];
        const missing = [...composedBefore, 'drop', 'boolean', 'color', 'rgbcolor'].filter(
            (name) => !datasetsInUse().enums.getEnum(name)
        );
        assert.deepStrictEqual(missing, []);
    });

    suite('`nodes`', () => {
        test('the Nodes of a File type, with their descriptions', () => {
            write('MythicMobs/Mobs/a.yml', '# The first\nZed:\n  Health: 1\nYan:\n  Health: 2\n');
            write('MythicMobs/placeholders.yml', 'greeting:\n  Value: hi\n');
            assert.deepStrictEqual(values('mob'), ['Zed', 'Yan']);
            assert.strictEqual(
                datasetsInUse()
                    .enums.getEnum('mob')!
                    .getDataset(store)
                    .get('Zed')
                    ?.description?.trim(),
                'The first'
            );
            assert.deepStrictEqual(values('customplaceholder'), ['greeting']);
        });

        test("a placeholder's case completes the Nodes in use that the completions are given", () => {
            write('MythicMobs/Skills/a.yml', 'Fireball:\n  Skills:\n  - delay 1\n');
            const text = '<caster.skill.';
            const labels = (nodes: NodeStore) =>
                (completionsAt(text, text.length, undefined, '.', nodes) ?? []).map(
                    ({ label }) => label
                );
            assert.ok(labels(store).includes('Fireball'), labels(store).join());
            assert.ok(!labels(new NodeStore()).includes('Fireball'));
        });

        test('`achievement` holds the achievement Nodes', () => {
            write('MythicMobs/Achievements/a.yml', 'FirstKill:\n  Display: Kill one\n');
            assert.deepStrictEqual(values('achievement'), ['FirstKill']);
        });

        test('only those whose option has the value, through templates, two that are templates of each other included', () => {
            write(
                'MythicMobs/Items/a.yml',
                [
                    'Chair:\n  Type: FURNITURE',
                    'Seat:\n  Template: Chair',
                    'Ore:\n  Type: block',
                    'Sword:\n  Id: DIAMOND_SWORD',
                    'A:\n  Template: B',
                    'B:\n  Template: A',
                ].join('\n')
            );
            assert.deepStrictEqual(values('furniture'), ['Chair', 'Seat']);
            assert.deepStrictEqual(values('customblock'), ['Ore']);
            assert.deepStrictEqual(values('mythicitem'), [
                'Chair',
                'Seat',
                'Ore',
                'Sword',
                'A',
                'B',
            ]);
        });

        test('`spell` follows `Spell: true` through a template', () => {
            // A metaskill File type whose `Template` names its templates: no shipped one has one.
            const skills = nodeFileType('metaskill', {
                Template: { type: 'csv', of: 'metaskill', template: true, description },
                Spell: { type: 'boolean', description },
            });
            store.replaceDocument(
                fileAt('MythicMobs/Skills/a.yml'),
                skills,
                'Base:\n  Spell: true\nFire:\n  Template: Base\nWalk:\n  Spell: false\n'
            );
            assert.deepStrictEqual(values('spell'), ['Base', 'Fire']);
        });

        test('a quoted value of the option is the value without its quotes', () => {
            write(
                'MythicMobs/Items/a.yml',
                [
                    'Chair:\n  Type: "FURNITURE"',
                    "Stool:\n  Type: 'FURNITURE'",
                    'Ore:\n  Type: "BLOCK"',
                    'Odd:\n  Type: "FURNITURE',
                ].join('\n')
            );
            assert.deepStrictEqual(values('furniture'), ['Chair', 'Stool']);
            assert.deepStrictEqual(values('customblock'), ['Ore']);
            store.replaceDocument(
                fileAt('MythicMobs/Skills/a.yml'),
                nodeFileType('metaskill', { Spell: { type: 'boolean', description } }),
                'Fire:\n  Spell: "true"\nIce:\n  Spell: \'true\'\nWalk:\n  Spell: "false"\n'
            );
            assert.deepStrictEqual(values('spell'), ['Fire', 'Ice']);
        });
    });

    test('`enum`: the values of another Enum, Composed Enums included', () => {
        write('MythicMobs/Items/a.yml', 'Sword:\n  Id: DIAMOND_SWORD\nOre:\n  Type: BLOCK\n');
        const item = values('item');
        assert.deepStrictEqual(item.slice(0, 2), ['Sword', 'Ore']);
        assert.ok(item.includes('DIAMOND'));
        const block = values('block');
        assert.deepStrictEqual(block[0], 'Ore');
        assert.ok(block.includes('STONE'));
        assert.ok(!block.includes('Sword'));
    });

    test('`objects`: every name of every Mechanic of an Object type, after the prefix', () => {
        assert.ok(values('mechaniclist').includes('damage'));
        assert.ok(values('targeterlist').includes('self'));
        assert.ok(values('targeter').includes('@self'));
        assert.ok(!values('targeter').includes('self'));
        assert.ok(values('trigger').includes('~onDamaged'));
        assert.ok(values('conditionlist').includes('incombat'));
    });

    test('`options`: the top-level options of a Schema', () => {
        const options = values('mobschema');
        assert.ok(options.includes('Health'));
        assert.ok(options.includes('Skills'));
        assert.ok(!options.includes('Helmet'));
    });

    test('`values`: the values written out, Ranges too, after the stats of `reagentvalue`', () => {
        write('MythicMobs/stats.yml', 'Strength:\n  Display: Str\n');
        assert.deepStrictEqual(values('reagentvalue'), [
            'stat.Strength',
            ...['0.00', '1.00', '2.00', '3.00', '4.00', '5.00'],
        ]);
    });

    test('a Composed Enum that no code names completes and links, its prefix taken off', () => {
        useShippedWith({
            enums: {
                Gadget: {
                    parts: [
                        { source: 'nodes', fileType: 'mob', prefix: 'g:' },
                        { source: 'values', values: ['none'] },
                    ],
                },
            },
        });
        write('MythicMobs/Mobs/a.yml', 'Zed:\n  Health: 1\n');
        const gadgets = testFileType('gadgets', {
            Gadget: { type: 'enum', enum: 'gadget', description },
        });

        const text = 'a:\n  Gadget: ';
        const labels = (completionsAt(text, text.length, gadgets, undefined, store) ?? []).map(
            ({ label }) => label
        );
        assert.deepStrictEqual(labels.sort(), ['g:Zed', 'none']);

        const links = findLinks(
            fileTextOf('a:\n  Gadget: g:Zed\nb:\n  Gadget: none\n', gadgets, store)
        );
        assert.deepStrictEqual(
            links.map(({ nodeKinds, name }) => `${nodeKinds.join('|')} ${name}`),
            ['mob Zed']
        );
    });

    /**
     * The Links of each value, written in an option whose Enum is the one named, as
     * `<word> <kinds> <name> named|missing`.
     */
    function linksOfEnum(identifier: string, ...values: string[]): string[] {
        const type = testFileType('gadgets', {
            Gadget: { type: 'enum', enum: identifier, description },
        });
        const text = values.map((value, index) => `n${index}:\n  Gadget: ${value}\n`).join('');
        return findLinks(fileTextOf(text, type, store)).map((link) => {
            const named = isNamed(link, store) ? 'named' : 'missing';
            return `${link.fromEnum?.word} ${link.nodeKinds.join('|')} ${link.name} ${named}`;
        });
    }

    test('an Enum named twice, after two prefixes, gives a Link after each', () => {
        useShippedWith({
            enums: {
                Twice: {
                    parts: [
                        { source: 'enum', enum: 'mob', prefix: 'a:' },
                        { source: 'enum', enum: 'mob', prefix: 'b:' },
                    ],
                },
            },
        });
        write('MythicMobs/Mobs/a.yml', 'Zed:\n  Health: 1\n');

        assert.deepStrictEqual(linksOfEnum('twice', 'a:Zed', 'b:Zed', 'a:Nope', 'b:Nope'), [
            'a:Zed mob Zed named',
            'b:Zed mob Zed named',
            'a:Nope mob Nope missing',
            'b:Nope mob Nope missing',
        ]);
    });

    test('two Composed Enums that name each other give their Links, and end', () => {
        useShippedWith({
            enums: {
                Ping: {
                    parts: [
                        { source: 'nodes', fileType: 'mob', prefix: 'p:' },
                        { source: 'enum', enum: 'pong' },
                    ],
                },
                Pong: {
                    parts: [
                        { source: 'nodes', fileType: 'metaskill' },
                        { source: 'enum', enum: 'ping', prefix: 'x:' },
                    ],
                },
            },
        });
        write('MythicMobs/Mobs/a.yml', 'Zed:\n  Health: 1\n');
        write('MythicMobs/Skills/a.yml', 'Fire:\n  Skills: []\n');

        assert.deepStrictEqual(linksOfEnum('ping', 'p:Zed', 'Fire', 'p:Nope'), [
            'p:Zed mob Zed named',
            'Fire metaskill Fire named',
            'p:Nope mob Nope missing',
        ]);
        assert.deepStrictEqual(linksOfEnum('pong', 'Fire', 'x:p:Zed', 'x:p:Nope'), [
            'Fire metaskill Fire named',
            'x:p:Zed mob Zed named',
            'x:p:Nope mob Nope missing',
        ]);
    });

    test('Enums that each name the next twice give their Links without reading each path', function () {
        // Read path by path, the 25 Enums would take 2^25 paths to the Nodes.
        this.timeout(1000);
        const depth = 25;
        const enums: Datasets['enums'] = {};
        for (let index = 0; index < depth; index++) {
            enums[`Chain${index}`] = {
                parts: [
                    { source: 'enum', enum: `chain${index + 1}` },
                    { source: 'enum', enum: `chain${index + 1}` },
                ],
            };
        }
        enums[`Chain${depth}`] = { parts: [{ source: 'nodes', fileType: 'mob' }] };
        useShippedWith({ enums });
        write('MythicMobs/Mobs/a.yml', 'Zed:\n  Health: 1\n');

        assert.deepStrictEqual(linksOfEnum('chain0', 'Zed', 'Nope'), [
            'Zed mob Zed named',
            'Nope mob Nope missing',
        ]);
    });

    test("a Custom dataset's parts add to a built-in Composed Enum", () => {
        write('MythicMobs/Items/a.yml', 'Sword:\n  Id: DIAMOND_SWORD\n');
        useShippedWith(
            {},
            {
                custom: [
                    { enums: { item: { parts: [{ source: 'values', values: ['ADDON_GEM'] }] } } },
                ],
            }
        );
        const item = values('item');
        assert.strictEqual(item[0], 'Sword');
        assert.ok(item.includes('DIAMOND'));
        assert.strictEqual(item[item.length - 1], 'ADDON_GEM');
    });

    test('a plain Enum named after a kind of Node draws from no Nodes', () => {
        useShippedWith({ enums: { enchantment: { values: { SHARPNESS: { description } } } } });
        store.replaceDocument(
            'untitled:t.yml',
            nodeFileType('enchantment'),
            'Zing:\n  Enchantment: x\n'
        );
        const gadgets = testFileType('gadgets', {
            Enchantment: { type: 'enum', enum: 'enchantment', description },
        });

        const links = findLinks(fileTextOf('a:\n  Enchantment: Zing\n', gadgets, store));
        assert.deepStrictEqual(links, []);
    });
});
