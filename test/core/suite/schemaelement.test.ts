import * as assert from 'assert';

import { URI } from 'vscode-uri';

import { splitCursor } from '../cursorMarker';
import { Schema, SchemaElementSpecialKeys } from '../../../src/core/objectInfos';
import { ObjectTypes } from '../../../src/core/datasets/objectTypes';
import { convertSchema } from '../../../src/core/datasets/schemaConversion';
import { SchemaDataset, SchemaOption } from '../../../src/core/datasets/types/Schema';
import { type NodesInUse, noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import {
    findElement,
    findKeys,
    findOptions,
    findRepeatedKeys,
    SearchOptions,
} from '../../../src/core/schemas/schemaElement';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';

// The search runs on plain text: no document, no editor.
suite('The Schema element of a place', () => {
    const OFF = 'SchemaElementTestPluginOff';
    const option = (description: string, more: Partial<SchemaOption> = {}): SchemaOption =>
        ({ type: 'string', description, ...more }) as SchemaOption;
    const data: SchemaDataset = {
        BossBar: option('The bar', { type: 'section', keys: { Title: option('The title') } }),
        Bonuses: option('The bonuses', {
            type: 'sections',
            keys: {
                Pieces: option('The pieces', { type: 'integer' }),
                Stats: option('The stats', { type: 'list', of: 'stat' }),
            },
        }),
        Trades: option('The trades', {
            type: 'section',
            keys: {
                '<name>': option('A trade', {
                    type: 'section',
                    keys: { MaxUses: option('The uses', { type: 'integer' }) },
                }),
            },
        }),
        Attributes: option('The attributes', {
            type: 'section',
            keys: { '<name>': option('An attribute', { names: 'attributes' }) },
        }),
        Variables: option('The variables', {
            type: 'section',
            extends: 'mobvariables',
            maxDepth: true,
            keys: {},
        }),
        Drops: option('The drops', { type: 'map' }),
        Extra: option('Of a plugin that is off', {
            type: 'section',
            plugin: OFF,
            keys: { Inner: option('Inside it') },
        }),
        OffList: option('A list of a plugin that is off', { type: 'list', plugin: OFF }),
        Pets: option('The pets', {
            type: 'section',
            keys: { Hidden: option('Off', { plugin: OFF }), Shown: option('On') },
        }),
    };
    const attributes = new Map([
        ['DAMAGE', { description: 'The damage' }],
        ['ARMOR', { description: 'The armor' }],
    ]);
    const schema: Schema = convertSchema('test', data, {
        getSchema: () => ({}),
        getEnum: () => attributes,
        objectTypes: new ObjectTypes({}),
    });
    /**
     * The Nodes in use: the boss has the variable `rage`, and, asked in a document, one named by
     * its path and the start of its text.
     */
    const nodes: NodesInUse = {
        ...noNodesInUse,
        variablesOfMob: (mob, document) =>
            new Set(
                mob === 'boss'
                    ? [
                          'rage',
                          ...(document
                              ? [`${URI.parse(document.uri).path}@${document.text.substring(0, 4)}`]
                              : []),
                      ]
                    : []
            ),
    };

    suiteSetup(() => setSettings(defaultSettings({ isPluginEnabled: (plugin) => plugin !== OFF })));

    /** The text without `|`, and the line and column where `|` was. */
    function place(text: string): { text: string; line: number; character: number } {
        const split = splitCursor(text);
        const before = split.text.substring(0, split.offset).split('\n');
        return {
            text: split.text,
            line: before.length - 1,
            character: before[before.length - 1].length,
        };
    }

    /** The description of what is on the line of `|`. */
    function here(text: string, options: Omit<SearchOptions, 'nodes'> = {}): string | undefined {
        const at = place(text);
        return findElement(at.text, at.line, schema, { ...options, nodes })?.element?.description;
    }

    /** What can go where `|` is, on a line of its own: the options, `-`, or `map`; and the column. */
    function options(
        text: string,
        options: Omit<SearchOptions, 'nodes'> & { indent?: number } = {}
    ): [string[] | string, number] | undefined {
        const at = place(text);
        const found = findOptions(at.text, at.line, at.character, schema, { ...options, nodes });
        if (!found) {
            return undefined;
        }
        const what =
            found.kind === 'options'
                ? Object.keys(found.options)
                : found.kind === 'list'
                  ? '-'
                  : 'map';
        return [what, found.column];
    }

    suite('what is here', () => {
        test('an option in a section', () => {
            assert.strictEqual(here('mob:\n  BossBar:\n    Ti|tle: x'), 'The title');
            assert.strictEqual(here('mob:\n  Boss|Bar:'), 'The bar');
        });

        test('the top-level keys are names, except in a whole-file Schema', () => {
            assert.strictEqual(here('Boss|Bar:'), undefined);
            const whole = { wholeFile: true };
            assert.strictEqual(here('Boss|Bar:\n  Title: x', whole), 'The bar');
            assert.strictEqual(here('BossBar:\n  Tit|le: x', whole), 'The title');
        });

        test('every field of a list entry, also the one on the line of the dash (B19)', () => {
            const set = 'set:\n  Bonuses:\n  - Pieces: 2\n    Stats:\n    - HEALTH 5\n';
            const line = (n: number) => {
                const lines = set.split('\n');
                lines[n] = '|' + lines[n];
                return lines.join('\n');
            };
            assert.strictEqual(here(line(2)), 'The pieces');
            assert.strictEqual(here(line(3)), 'The stats');
            // A line that is an element of a list: the list.
            assert.strictEqual(here(line(4)), 'The stats');
            assert.strictEqual(here('set:\n  Bonuses:\n  - |'), 'The bonuses');
            assert.strictEqual(
                here('set:\n  Bonuses:\n    - Pieces: 2\n    - Pie|ces: 3'),
                'The pieces'
            );
        });

        test('a key after the entry of a list is not in it', () => {
            assert.strictEqual(here('set:\n  Bonuses:\n  - Pieces: 2\n  Boss|Bar:'), 'The bar');
        });

        test('a name that the user chooses (WILDKEY)', () => {
            assert.strictEqual(here('mob:\n  Trades:\n    first:\n      Max|Uses: 1'), 'The uses');
            assert.strictEqual(here('mob:\n  Trades:\n    fir|st:'), 'A trade');
        });

        test('a name from an Enum (ARRAYKEY), without changing the Schema (B14)', () => {
            assert.strictEqual(here('mob:\n  Attributes:\n    DAM|AGE: 1'), 'The damage');
            assert.strictEqual(here('mob:\n  Attributes:\n    AR|MOR: 1'), 'The armor');
            assert.strictEqual(here('mob:\n  Attributes:\n    OTH|ER: 1'), undefined);
            const inner = (schema.Attributes as { keys: Schema }).keys;
            assert.strictEqual(
                inner[SchemaElementSpecialKeys.ARRAYKEY]!.description,
                'An attribute'
            );
        });

        test('what is not a key', () => {
            assert.strictEqual(here('mob:\n  Bonuses:\n  - skill:Fire|ball'), 'The bonuses');
            assert.strictEqual(here('mob:\n  Bonuses:\n  - message{m="a: b"}|'), 'The bonuses');
            assert.strictEqual(here('mob:\n  Unknown:\n    Tit|le: x'), undefined);
        });

        test('comments and blank lines are skipped', () => {
            const text = 'mob:\n# a comment\n\n  BossBar:\n  # another\n    Tit|le: x  # end';
            assert.strictEqual(here(text), 'The title');
            assert.strictEqual(here('mob:\n  BossBar:\r\n    Tit|le: x\r\n'), 'The title');
        });

        test('an option of a plugin that is off is found, and not offered', () => {
            const at = place('mob:\n  Extra:\n    Inn|er: x');
            const found = findElement(at.text, at.line, schema, { nodes });
            assert.strictEqual(found?.element?.description, 'Inside it');
            assert.strictEqual(found?.offered, false);
        });

        test('the variables of the mob that was asked about', () => {
            assert.strictEqual(here('boss:\n  Variables:\n    ra|ge: 1'), 'Variable for mob boss');
            assert.strictEqual(here('other:\n  Variables:\n    ra|ge: 1'), undefined);
        });

        test('where the value starts', () => {
            const value = (text: string) => {
                const at = place(text);
                return findElement(at.text, at.line, schema, { nodes })?.valueStart;
            };
            assert.strictEqual(value('mob:\n  BossBar:\n    Title: |x'), 10);
            assert.strictEqual(value('mob:\n  Bonuses:\n  - Pieces: |2'), 11);
            assert.strictEqual(value('mob:\n  Bonuses:\n  - |x'), 4);
        });
    });

    suite('what can go here', () => {
        test('the options of a section, one indent to the right', () => {
            assert.deepStrictEqual(options('mob:\n  BossBar:\n    |'), [['Title'], 4]);
            assert.deepStrictEqual(options('mob:\n  BossBar:\n  |'), [['Title'], 4]);
            assert.deepStrictEqual(options('mob:\n  |')?.[1], 2);
        });

        test('below an option with no options of its own, its siblings', () => {
            assert.deepStrictEqual(options('mob:\n  BossBar:\n    Title: x\n    |'), [
                ['Title'],
                4,
            ]);
        });

        test('in the column of a key that has rows, its siblings', () => {
            const all = options('mob:\n  |');
            assert.deepStrictEqual(options('mob:\n  BossBar:\n    Title: x\n  |'), all);
            assert.deepStrictEqual(options('mob:\n  Drops:\n    a: 1\n\n  # b\n  |'), all);
            assert.deepStrictEqual(options('boss:\n  Variables:\n    a: 1\n  |'), all);
            assert.deepStrictEqual(options('mob:\n  Extra:\n    Inner: x\n  |'), all);
            const trade = 'mob:\n  Trades:\n    first:\n      MaxUses: 1\n';
            assert.deepStrictEqual(options(trade + '      |'), [['MaxUses'], 6]);
            assert.deepStrictEqual(options(trade + '    |'), [
                [SchemaElementSpecialKeys.WILDKEY],
                4,
            ]);
            assert.deepStrictEqual(options(trade + '  |'), all);
            // The next name of the file is the user's to choose.
            assert.strictEqual(options(trade + '|'), undefined);
        });

        test('in the column of a key whose list is deeper, its siblings', () => {
            const set = 'set:\n  Bonuses:\n    - Pieces: 2\n';
            assert.deepStrictEqual(options(set + '    |')?.[0], '-');
            assert.deepStrictEqual(options(set + '  |'), options('set:\n  |'));
        });

        test('in the column of a key and of its dashes, a dash or the siblings of the key', () => {
            const at = place('set:\n  Bonuses:\n  - Pieces: 2\n  |');
            const found = findOptions(at.text, at.line, at.character, schema, { nodes });
            assert.ok(found?.kind === 'list' && found.siblings);
            assert.deepStrictEqual(Object.keys(found.siblings), options('set:\n  |')?.[0]);
            // With no dash yet, what goes next is the first one.
            const empty = findOptions('set:\n  Bonuses:\n  ', 2, 2, schema, { nodes });
            assert.ok(empty?.kind === 'list' && !empty.siblings);
        });

        test('between two dashes in the column of their key, only a dash', () => {
            const siblings = (rest: string) => {
                const at = place(`set:\n  Bonuses:\n  - Pieces: 2\n  |\n${rest}`);
                const found = findOptions(at.text, at.line, at.character, schema, { nodes });
                assert.strictEqual(found?.kind, 'list');
                return found.kind === 'list' && found.siblings !== undefined;
            };
            assert.ok(!siblings('  - Pieces: 3\n'));
            assert.ok(!siblings('\n  # a comment\n  - Pieces: 3\n'));
            // Of a plugin that is off, not even that.
            assert.strictEqual(options('mob:\n  OffList:\n  - a\n  |\n  - b'), undefined);
            // After the last dash, the options beside the key can go too.
            assert.ok(siblings('  BossBar:\n  - Pieces: 3\n'));
            assert.ok(siblings('other:\n  Bonuses:\n  - Pieces: 3\n'));
        });

        test('in the column of a key whose rows are no plain keys, its siblings', () => {
            const all = options('mob:\n  |');
            for (const row of ['minecraft:stone: 1', 'my key: 1', '{ a: 1 }']) {
                assert.deepStrictEqual(options(`mob:\n  Drops:\n    ${row}\n  |`), all, row);
                assert.deepStrictEqual(options(`mob:\n  BossBar:\n    ${row}\n  |`), all, row);
                // A row beside the key ends it too.
                assert.deepStrictEqual(options(`mob:\n  Drops:\n  ${row}\n  |`), all, row);
            }
            assert.deepStrictEqual(options('mob:\n  Drops:\n    my key: 1\n    |'), ['map', 4]);
        });

        test('below a key with its value on its own row, its siblings', () => {
            const all = options('mob:\n  |');
            for (const key of ['Bonuses: []', 'BossBar: {}', 'Drops: { a: 1 } # b', 'Extra: {}']) {
                assert.deepStrictEqual(options(`mob:\n  ${key}\n  |`), all, key);
            }
            // A comment, an anchor and a tag are no value.
            assert.deepStrictEqual(options('mob:\n  BossBar: # {}\n  |'), [['Title'], 4]);
            assert.deepStrictEqual(options('mob:\n  BossBar: &bar\n  |'), [['Title'], 4]);
            assert.deepStrictEqual(options('mob:\n  BossBar: !!map &bar # b\n  |'), [['Title'], 4]);
        });

        test('in the column of an empty section or list of a plugin that is off, its siblings', () => {
            const all = options('mob:\n  |');
            assert.deepStrictEqual(options('mob:\n  Extra:\n  |'), all);
            assert.deepStrictEqual(options('mob:\n  OffList:\n  |'), all);
            assert.strictEqual(options('mob:\n  OffList:\n    |'), undefined);
        });

        test('below an option of a plugin that is off, its siblings', () => {
            assert.deepStrictEqual(options('mob:\n  Pets:\n    Hidden: x\n    |'), [['Shown'], 4]);
        });

        test('at the top, nothing, except in a whole-file Schema', () => {
            assert.strictEqual(options('|'), undefined);
            const whole = options('|', { wholeFile: true });
            assert.deepStrictEqual(whole?.[1], 0);
            assert.ok(Array.isArray(whole?.[0]) && whole[0].includes('BossBar'));
        });

        test('in a list entry, its fields (B19)', () => {
            const entry = 'set:\n  Bonuses:\n  - Pieces: 2\n';
            assert.deepStrictEqual(options(entry + '    |'), [['Pieces', 'Stats'], 4]);
            assert.deepStrictEqual(options(entry + '    Stats:\n    - A\n    |'), ['-', 4]);
            assert.deepStrictEqual(options(entry + '  |'), ['-', 2]);
            assert.deepStrictEqual(options('set:\n  Bonuses:\n  |'), ['-', 2]);
        });

        test('below a name that the user chooses (WILDKEY)', () => {
            assert.deepStrictEqual(options('mob:\n  Trades:\n    first:\n      |'), [
                ['MaxUses'],
                6,
            ]);
        });

        test('below a name from an Enum, its siblings (B13)', () => {
            const found = options('mob:\n  Attributes:\n    DAMAGE: 1\n    |');
            assert.deepStrictEqual(found, [[SchemaElementSpecialKeys.ARRAYKEY], 4]);
        });

        test('below a section with maxDepth, only its options', () => {
            const variables = 'boss:\n  Variables:\n    custom: 1\n';
            assert.deepStrictEqual(options(variables + '    |'), [['rage'], 4]);
            // Asked in a document, the variables are those of that document.
            const uri = 'untitled:bosses.yml';
            assert.deepStrictEqual(options(variables + '    |', { uri }), [
                ['rage', 'bosses.yml@boss'],
                4,
            ]);
            assert.strictEqual(
                here('boss:\n  Variables:\n    bos|ses.yml@boss: 1', { uri }),
                'Variable for mob boss'
            );
            assert.strictEqual(options(variables + '      |'), undefined);
            assert.deepStrictEqual(options('other:\n  Variables:\n    |'), [[], 4]);
        });

        test('left of the row below the line, what goes in the column of that row', () => {
            const all = options('mob:\n  |');
            // The editor takes the blanks of an empty row away.
            assert.deepStrictEqual(options('mob:\n  Type: Z\n|\n  BossBar:'), all);
            assert.deepStrictEqual(options('mob:\n  Drops:\n    a: 1\n|\n\n  # a\n  X:'), all);
            assert.strictEqual(options('mob:\n  Type: Z\n|\nother:\n  Drops:'), undefined);
            const title = 'mob:\n  BossBar:\n    Title: x\n';
            assert.deepStrictEqual(options(title + '|\n    Color: y'), [['Title'], 4]);
            assert.deepStrictEqual(options(title + '  |\n    Color: y'), [['Title'], 4]);
            assert.deepStrictEqual(options(title + '  |\n  Drops:'), all);
            // In a list, a dash, not an option that would end it.
            assert.deepStrictEqual(options('mob:\n  Bonuses:\n|\n  - a'), ['-', 2]);
            assert.deepStrictEqual(options('mob:\n  Bonuses:\n  - a\n|\n  - b'), ['-', 2]);
            assert.deepStrictEqual(options('mob:\n  Bonuses:\n    - a\n  |\n    - b'), ['-', 4]);
        });

        test('in the column of the rows that are there, whatever the indent of the editor', () => {
            const wide = { indent: 4 };
            assert.deepStrictEqual(options('boss:\n  Variables:\n    a: 1\n    |', wide), [
                ['rage'],
                4,
            ]);
            assert.deepStrictEqual(options('mob:\n  BossBar:\n  |\n    Title: x', wide), [
                ['Title'],
                4,
            ]);
            assert.deepStrictEqual(options('mob:\n  Drops:\n    my key: 1\n   |', wide), [
                'map',
                4,
            ]);
            assert.deepStrictEqual(options('mob:\n  Bonuses:\n    - a\n   |', wide), ['-', 4]);
            assert.deepStrictEqual(options('mob:\n   Type: Z\n |')?.[1], 3);
            // With no row yet, the indent of the editor.
            assert.deepStrictEqual(options('mob:\n  BossBar:\n  |', wide), [['Title'], 6]);
        });

        test('deeper than the rows that it would go beside, nothing', () => {
            assert.strictEqual(options('mob:\n  Type: Z\n      |'), undefined);
            assert.strictEqual(options('mob:\n  BossBar:\n    Title: x\n     |'), undefined);
            assert.strictEqual(options('mob:\n  Drops:\n    my key: 1\n      |'), undefined);
            assert.strictEqual(options('mob:\n  Skills: [a]\n    |'), undefined);
            assert.strictEqual(options('set:\n  Bonuses:\n    - a\n     |'), undefined);
            assert.strictEqual(options('set:\n  Bonuses:\n  - Pieces: 2\n      |'), undefined);
            assert.strictEqual(
                options('BossBar:\n  Title: x\n   |', { wholeFile: true }),
                undefined
            );
        });

        test('deeper than an empty key or dash, its first row goes where the line is', () => {
            assert.deepStrictEqual(options('mob:\n  BossBar:\n      |'), [['Title'], 6]);
            assert.deepStrictEqual(options('mob:\n  Drops:\n       |'), ['map', 7]);
            assert.deepStrictEqual(options('set:\n  Bonuses:\n    |'), ['-', 4]);
            assert.deepStrictEqual(options('set:\n  Bonuses:\n  -\n    |'), [
                ['Pieces', 'Stats'],
                4,
            ]);
            assert.deepStrictEqual(options('  |', { wholeFile: true })?.[1], 2);
        });

        test('a key of a map', () => {
            assert.deepStrictEqual(options('mob:\n  Drops:\n    |'), ['map', 4]);
        });

        test('nothing of a plugin that is off', () => {
            assert.strictEqual(options('mob:\n  Extra:\n    |'), undefined);
            assert.deepStrictEqual(options('mob:\n  Pets:\n    |'), [['Shown'], 4]);
        });
    });

    suite('each key of a text', () => {
        test('with its element, also in a list entry and below a name from an Enum', () => {
            const text = 'set:\n  Bonuses:\n  - Pieces: 2\n    Stats:\n  Attributes:\n    ARMOR: 1';
            const keys = findKeys(text, schema, { nodes }).map(({ name, indent, element }) => [
                name,
                indent,
                element?.description,
            ]);
            assert.deepStrictEqual(keys, [
                ['set', 0, undefined],
                ['Bonuses', 2, 'The bonuses'],
                ['Pieces', 2, 'The pieces'],
                ['Stats', 4, 'The stats'],
                ['Attributes', 2, 'The attributes'],
                ['ARMOR', 4, 'The armor'],
            ]);
        });
    });
});

suite('The keys that a section repeats', () => {
    /** Each repeated key, as `<section>.<name> <line>:<start>`. */
    function repeated(rows: string[]): string[] {
        return findRepeatedKeys(rows.join('\n')).map(
            ({ name, section, line, start }) => `${section ?? ''}.${name} ${line}:${start}`
        );
    }

    test('a key in a section that has it already, at any depth, the top-level ones too', () => {
        assert.deepStrictEqual(
            repeated([
                'A:',
                '  Options:',
                '    X: 1',
                '    Y: 1',
                '    X: 2',
                '  Options:',
                '    X: 1',
                'A:',
                '  Options:',
            ]),
            ['Options.X 4:4', 'A.Options 5:2', '.A 7:0']
        );
    });

    test('each key after the first, also in quotes', () => {
        assert.deepStrictEqual(repeated(['A:', '  X: 1', '  "X": 2', "  'X': 3"]), [
            'A.X 2:2',
            'A.X 3:2',
        ]);
    });

    test('the same key in other sections, in another case or in a comment is none', () => {
        assert.deepStrictEqual(
            repeated(['A:', '  X: 1', '  x: 1', '  # X: 1', '  B:', '    X: 1', 'B:', '  X: 1']),
            []
        );
    });

    test('each element of a list of sections has its own keys', () => {
        assert.deepStrictEqual(
            repeated([
                'A:',
                '  Drops:',
                '  - Item: a',
                '    Amount: 1',
                '  - Item: b',
                '    Amount: 1',
                '    Item: c',
            ]),
            ['Drops.Item 6:4']
        );
    });

    test('below a key with a `:` or a space in it, the keys are not those of the section above', () => {
        assert.deepStrictEqual(
            repeated([
                'minecraft:a:',
                '  X: 1',
                'minecraft:b:',
                '  X: 1',
                'A:',
                '  Some name:',
                '    X: 1',
                '  Another name:',
                '    X: 1',
                '    Options:',
                '      Y: 1',
                '      Y: 1',
            ]),
            ['Options.Y 11:6']
        );
    });

    test('a key with a `:`, a space or a quote in it, and the keys in its section', () => {
        assert.deepStrictEqual(
            repeated([
                'Some name:',
                '  minecraft:sharpness: 1',
                '  minecraft:unbreaking: 1',
                '  minecraft:sharpness: 2 # more: sharp',
                "  Bob's house: 1",
                "  Bob's house : 2",
                '  X: 1',
                '  Some list:',
                '    X: 1',
                '    X: 2',
                '    Z: 3',
                'Some name:',
                '  X: 1',
            ]),
            [
                'Some name.minecraft:sharpness 3:2',
                "Some name.Bob's house 5:2",
                'Some list.X 9:4',
                '.Some name 11:0',
            ]
        );
    });

    test('a Mechanic line with a `: ` in it is no key', () => {
        assert.deepStrictEqual(
            repeated([
                'A:',
                '  Skills:',
                '  - message{m="Note: a"}',
                '    message{m="Note: a"}',
                '    message{m="Note: a"}',
                '  - [ a: 1 ]',
            ]),
            []
        );
    });

    test('what looks like a key in a value over several rows is none', () => {
        assert.deepStrictEqual(
            repeated([
                'A:',
                '  Lore: |',
                '    Note: a',
                '    Note: b',
                '  Skills:',
                '  - tellraw{m="[',
                '      "text": "a"',
                '      "text": "b"',
                '      ]"}',
                '  - say hello to',
                '      my friend: a',
                '      my friend: b',
            ]),
            []
        );
    });
});
