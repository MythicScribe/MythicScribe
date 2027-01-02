import * as assert from 'assert';

import { Lexer } from 'yaml';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { Datasets } from '../../../src/core/datasets/publishedDatasets';
import { formattedText } from '../../../src/core/formatter';
import { getLogger, setLogger } from '../../../src/core/log';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { setSettings } from '../../../src/core/settings';
import { differenceOf, readYaml, repaired } from '../../../src/core/whatFileSays';
import { defaultSettings } from '../defaultSettings';
import { assertQuick, blankRows } from '../quick';
import { quiet } from '../quietLogger';
import { useDatasets } from '../useDatasets';

/** A mob file holds Mechanic lines under `Skills`, where a `@` starts a targeter. */
const mobs: Datasets = {
    objectTypes: {
        mechanic: { followedBy: ['targeter', 'condition'] },
        targeter: { signs: { '@': '' } },
        condition: { signs: { '?': '' } },
    },
    fileTypes: {
        mob: { title: 'Mob', plugin: 'MythicMobs', folder: 'Mobs', schema: 'mob' },
        metaskill: { title: 'Metaskill', plugin: 'MythicMobs', folder: 'Skills', nodes: true },
    },
    schemas: {
        mob: {
            Skills: { type: 'list', description: '', lines: 'mechanic' },
            Conditions: { type: 'list', description: '', lines: 'condition' },
        },
    },
    enums: {
        conditionaction: {
            values: {
                cast: { description: '', argument: { type: 'enum', enum: 'metaskill' } },
                power: { description: '', argument: { type: 'float' } },
            },
        },
        metaskill: { parts: [{ source: 'nodes', fileType: 'metaskill' }] },
    },
};

/** The comments of a text, in its order, without the blanks after them. */
function commentsOf(text: string): string[] {
    return [...new Lexer().lex(text)]
        .filter((source) => source.startsWith('#'))
        .map((source) => source.trimEnd());
}

suite('The formatter', () => {
    suiteSetup(() => {
        setSettings(defaultSettings());
        useDatasets(mobs);
        const type = datasetsInUse().fileTypes.getFileType('file:///w/MythicMobs/Mobs/zed.yml');
        assert.deepStrictEqual(type?.lineKeys('mechanic'), ['Skills']);
    });
    suiteTeardown(() => useDatasets());

    /**
     * The rows of a file once it is formatted, a mob file unless the path says another. Fails
     * unless formatting it again changes nothing, it says the same, and each comment is there.
     */
    function format(rows: string[], { path = 'Mobs/zed.yml', indent = 2 } = {}): string[] {
        const uri = `file:///w/MythicMobs/${path}`;
        const fileType = datasetsInUse().fileTypes.getFileType(uri);
        const once = (text: string) =>
            formattedText(text, { uri, indent, fileType, nodes: noNodesInUse });
        const text = rows.join('\n');
        const formatted = once(text);
        assert.strictEqual(once(formatted), formatted, 'formatting twice');
        const badStyles = fileType ? fileTextOf(text, fileType, noNodesInUse).badStyles : [];
        const before = readYaml(text);
        const right = repaired(before, badStyles);
        const difference = differenceOf(before, readYaml(formatted), right);
        assert.strictEqual(difference, undefined);
        assert.deepStrictEqual(commentsOf(formatted), commentsOf(text));
        assert.ok(formatted.endsWith('\n'), 'the last row ends');
        return formatted.split('\n').slice(0, -1);
    }

    /** Fails unless the rows are laid out right already. */
    const isFormatted = (rows: string[], options?: Parameters<typeof format>[1]) =>
        assert.deepStrictEqual(format(rows, options), rows);

    suite('What is in a text stays there', () => {
        test('a ` #` in a text in quotes', () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                `  - 'message{m="Wave #1 starts"} @self'`,
                '  - damage{a=1} @target',
                '  Options:',
                '    MovementSpeed: 0.2',
            ]);
        });

        test('a bracket with no partner', () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                '  - message{m=:[} @self',
                '  - damage{a=1} @target',
                '  Health: 20',
            ]);
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '  Skills:',
                    '  - skill{s=[ - message{m=:[} @self; - message{m="[ - a"} @self ]} @self',
                    '  - damage{a=1} @target',
                ]),
                [
                    'Zed:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - message{m=:[} @self;',
                    '        - message{m="[ - a"} @self',
                    '      ]} @self',
                    '  - damage{a=1} @target',
                ]
            );
        });

        test("a bracket, a `;` or a blank in a text in `'` or in backticks", () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                "  - message{m='pick;x=[a]'} @self",
                '  - message{m=`pick; x=[ - a ] `;sync=true} @self',
                '  - randomskill{skills=',
                '      One,',
                "      'Two, Three',",
                '      Four} @self',
                "  - message{m='one",
                "         two; x=[ - a ]  ';",
                '      sync=true} @self',
            ]);
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '  Skills:',
                    "  - skill{s=[ - message{m='a; b=[ - c ]'} @self; - message{m=I don't} @self ]} @self",
                ]),
                [
                    'Zed:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    "        - message{m='a; b=[ - c ]'} @self;",
                    "        - message{m=I don't} @self",
                    '      ]} @self',
                ]
            );
        });

        test('a text in `"` after a `\'`, as MythicMobs pairs the `"` first', () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                `  - message{m=don't;x="it's [a ; b"} @self`,
                `  - message{m='a "b ; c" ; d'} @self`,
            ]);
        });

        test('an apostrophe, a dash or a `;` that no Mechanic line has', () => {
            isFormatted([
                'Zed:',
                "  Display: Zed's - the mob ; [ here ]",
                '  Skills:',
                '  - message{m=Hello - you;sync=true} @self',
                "  - message{m=I don't} @self",
            ]);
        });

        test('a blank that YAML takes for a letter, such as a no-break space', () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                '  - message{m=one\u00a0;sync=true;n=two\u00a0} @self',
            ]);
            assert.deepStrictEqual(
                format(['Zed:', '  Skills:', '  - message{m=one\u00a0', '      \u00a0two} @self']),
                ['Zed:', '  Skills:', '  - message{m=one\u00a0 \u00a0two} @self']
            );
            isFormatted([
                'Zed:',
                '  Lore: |',
                '    \u00a0',
                '    \u00a0 one',
                '     two',
                'Bob: 1',
            ]);
        });

        test('the rows of a text after a `|`, moved together', () => {
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '    Lore: |-',
                    '       # one',
                    '         - two{ a=1 }',
                    '',
                    '       three',
                    '    More:',
                    '    - |2',
                    '          four',
                    '    Health: 20',
                ]),
                [
                    'Zed:',
                    '  Lore: |-',
                    '    # one',
                    '      - two{ a=1 }',
                    '',
                    '    three',
                    '  More:',
                    '  - |2',
                    '        four',
                    '  Health: 20',
                ]
            );
        });

        test('the blank rows that a `|+` keeps, above the last comment', () => {
            isFormatted(['Zed:', '  Lore: |+', '    one', '', '', '# the end']);
        });
    });

    suite('Comments', () => {
        test('each is kept letter for letter, with the blanks before it', () => {
            isFormatted([
                '# costs $& now, and $1',
                'Zed: # costs $& now',
                '  Type: ZOMBIE    #  the base mob',
                '  Display: "Zed" # a #2 "',
                '  Skills: # its skills',
                '  # costs $& now',
                '  - message{m="#1"} @self #- old{a=1} @self',
                "  - damage{a=1} @target # `$'`",
            ]);
        });

        test('one on its own row lines up with the next row of its section', () => {
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '        # its type',
                    '    Type: ZOMBIE',
                    '',
                    '  # its drops',
                    '',
                    '      # of two types',
                    '    Drops:',
                    '         # the first',
                    '        - Type: A',
                    '            # how many',
                    '          Amount: 1',
                    '      # the second',
                    '        - Type: B',
                    '    # its health',
                    '    Health: 20',
                ]),
                [
                    'Zed:',
                    '  # its type',
                    '  Type: ZOMBIE',
                    '',
                    '  # its drops',
                    '',
                    '  # of two types',
                    '  Drops:',
                    '    # the first',
                    '    - Type: A',
                    '      # how many',
                    '      Amount: 1',
                    '    # the second',
                    '    - Type: B',
                    '  # its health',
                    '  Health: 20',
                ]
            );
        });

        test('one after the last entry of a list lines up with the entry', () => {
            for (const indent of ['  ', '    ', '         ']) {
                assert.deepStrictEqual(
                    format([
                        'Zed:',
                        '  Skills:',
                        '  - damage{a=1} @target',
                        `${indent}#- delay 5`,
                        '  Health: 20',
                        'Bob:',
                        '  Drops:',
                        '  - Type: A',
                        '    Amount: 1',
                        `    ${indent}# Chance: 1`,
                        '',
                        'Tom:',
                        '  Skills:',
                        '  - damage{a=1} @target',
                        `${indent}#- delay 5`,
                    ]),
                    [
                        'Zed:',
                        '  Skills:',
                        '  - damage{a=1} @target',
                        '  #- delay 5',
                        '  Health: 20',
                        'Bob:',
                        '  Drops:',
                        '    - Type: A',
                        '      Amount: 1',
                        '      # Chance: 1',
                        '',
                        'Tom:',
                        '  Skills:',
                        '  - damage{a=1} @target',
                        '',
                        '  #- delay 5',
                    ]
                );
            }
        });

        test('one after the last entry of a list level with its key moves with the list', () => {
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '  Drops:',
                    '  - Type: A',
                    '  #- Type: B',
                    '  Health: 20',
                    'Bob:',
                    '  Drops:',
                    '  - Type: A',
                    '    Amount: 1',
                    '   # Chance: 1',
                    '  Skills:',
                    '  - delay 5',
                    '  #- delay 6',
                    '  Health: 20',
                ]),
                [
                    'Zed:',
                    '  Drops:',
                    '    - Type: A',
                    '    #- Type: B',
                    '  Health: 20',
                    'Bob:',
                    '  Drops:',
                    '    - Type: A',
                    '      Amount: 1',
                    '    # Chance: 1',
                    '  Skills:',
                    '  - delay 5',
                    '  #- delay 6',
                    '  Health: 20',
                ]
            );
        });

        test('one at the end of the file, left of the last row, lines up with it', () => {
            assert.deepStrictEqual(
                format(['Zed:', '    Drops:', '    - Type: A', '    Health: 20', '   # the end']),
                ['Zed:', '  Drops:', '    - Type: A', '  Health: 20', '', '  # the end']
            );
        });

        test('one in the first column stays there', () => {
            isFormatted([
                'Zed:',
                '  Skills:',
                '  - delay 5',
                '#  - damage{a=1}',
                '  - remove',
                '',
                '# the end',
            ]);
        });

        test('one between a key or a dash and its value stays there', () => {
            isFormatted([
                'Zed:',
                '  Type:',
                '    # not a ghoul',
                '    ZOMBIE',
                '  Drops:',
                '    - # the first',
                '      Type: A',
                '  Options: # none yet',
                '  Skills:',
                '  #- delay 5',
            ]);
        });

        test('one with no blank after its `#`, above a value on its own row, joins no rows', () => {
            isFormatted(['A:', '#c', '  x', 'b: 1']);
            isFormatted(['A:', '#c', '  x', '? b', ': 1']);
            isFormatted(['Zed:', '  A:', '#c', '#d', '    x', '  ? b', '  : 1']);
            assert.deepStrictEqual(
                format(['Zed:', '    A:', '    #c', '        x', '    ? b', '    : 1']),
                ['Zed:', '  A:', '    #c', '    x', '  ? b', '  : 1']
            );
        });

        test('those of a file that holds nothing else', () => {
            assert.deepStrictEqual(format(['', '# one', '', '', '  # two']), [
                '# one',
                '',
                '# two',
            ]);
        });
    });

    suite('Sections, lists and values', () => {
        test('each key and entry goes to the column of its section, at any indent', () => {
            const written = [
                '',
                'Zed:',
                '      Type:   ZOMBIE',
                '      Display:',
                '        Zed the',
                '        mob',
                '',
                '',
                '      Options:',
                '         Silent:  true',
                '      Lore:',
                '        -   one',
                "        - 'two'",
                '      Drops:',
                '      - Type: A',
                '        Slots:',
                '           - HEAD',
                '      -',
                '         Type: B',
            ];
            assert.deepStrictEqual(format(written), [
                'Zed:',
                '  Type: ZOMBIE',
                '  Display: Zed the mob',
                '',
                '  Options:',
                '    Silent: true',
                '  Lore:',
                '  - one',
                "  - 'two'",
                '  Drops:',
                '    - Type: A',
                '      Slots:',
                '      - HEAD',
                '    - Type: B',
            ]);
            assert.deepStrictEqual(format(written, { indent: 4 }), [
                'Zed:',
                '    Type: ZOMBIE',
                '    Display: Zed the mob',
                '',
                '    Options:',
                '        Silent: true',
                '    Lore:',
                '    - one',
                "    - 'two'",
                '    Drops:',
                '        - Type: A',
                '          Slots:',
                '          - HEAD',
                '        - Type: B',
            ]);
        });

        test('a key written twice turns nothing off', () => {
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '    Health:   20',
                    '    Health: 30',
                    '    Skills:',
                    '    - skill{s=[ - delay 5 ]} @self',
                    'Zed:',
                    '    Type: ZOMBIE',
                ]),
                [
                    'Zed:',
                    '  Health: 20',
                    '  Health: 30',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - delay 5',
                    '      ]} @self',
                    'Zed:',
                    '  Type: ZOMBIE',
                ]
            );
        });

        test('a plain key with braces stays as written, and its value is laid out', () => {
            const keys = ['x{a=1;}', 'x{a=1; b=2}', 'x{a=[ - b ]}', 'x{a=1 }', 'x{a= B, C, D}'];
            for (const key of keys) {
                assert.deepStrictEqual(format(['Zed:', `    ${key}:   skill{s=[ - delay 5 ]}`]), [
                    'Zed:',
                    `  ${key}: skill{`,
                    '      s=[',
                    '        - delay 5',
                    '      ]}',
                ]);
                assert.deepStrictEqual(
                    format(['Zed:', `    ?   ${key}`, '    :   skill{s=[ - delay 5 ]}']),
                    [
                        'Zed:',
                        `  ? ${key}`,
                        '  : skill{',
                        '      s=[',
                        '        - delay 5',
                        '      ]}',
                    ]
                );
            }
        });

        test('a plain key over several rows keeps them, deeper than its `?`', () => {
            assert.deepStrictEqual(format(['Zed:', '    ? x{a=1;', '      b=2;}', '    : 1']), [
                'Zed:',
                '  ? x{a=1;',
                '      b=2;}',
                '  : 1',
            ]);
            assert.deepStrictEqual(
                format(['Zed:', ' Bob:', '  ? x{a=1;', '   b=2;}', '  : 1'], { indent: 4 }),
                ['Zed:', '    Bob:', '        ? x{a=1;', '            b=2;}', '        : 1']
            );
        });

        test('a text over several rows in `[ ]` is one indent deeper than its key', () => {
            const right = [
                'Zed:',
                '  Variables:',
                '    Peace: [',
                '      "',
                '      - setspeed{speed=1;type=walking}  ',
                '      "',
                '    ]',
                '    War: [ a, "b" ]',
            ];
            isFormatted(right);
            const levelWithItsKey = right.map((row) => (row === '      "' ? '    "' : row));
            levelWithItsKey[5] = right[5];
            assert.deepStrictEqual(format(levelWithItsKey), right);
            const onTheRowOfItsKey = [
                ...right.slice(0, 2),
                '    Peace: [ "',
                right[4],
                '      " ]',
                right[7],
            ];
            assert.deepStrictEqual(format(onTheRowOfItsKey), right);
        });

        test('a collection in brackets is on one row, unless it holds a comment', () => {
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '  Lore: [a,',
                    '    "b" , [] ,]',
                    '  Slots: {HEAD:   1, "FEET":2}',
                    '  Types: [ # two of them',
                    '  A, # the first',
                    '    # the second',
                    '      B',
                    '  ]',
                ]),
                [
                    'Zed:',
                    '  Lore: [a, "b" , []]',
                    '  Slots: {HEAD:   1, "FEET":2}',
                    '  Types: [ # two of them',
                    '    A, # the first',
                    '    # the second',
                    '    B',
                    '  ]',
                ]
            );
        });

        test('a collection in brackets that stays on one row keeps its blanks', () => {
            isFormatted([
                'Zed:',
                '  Lore: [a,b]',
                '  Drops: [ a, b ]',
                '  Slots: {a: 1}',
                '  Options: { a: 1 , "b":2,c : [  ] }',
                '  Tags: [&a  !!str a, *a , &b [b]]',
                '  Types: [? a : b, c: d]',
            ]);
        });

        test('a `,` after the last item goes, with the blanks before it', () => {
            assert.deepStrictEqual(format(['A: [a, b , ]', 'B: [a,]', 'C: {a: 1 ,}']), [
                'A: [a, b ]',
                'B: [a]',
                'C: {a: 1}',
            ]);
        });

        test('rows of a collection in brackets that are joined get a blank only between two texts', () => {
            assert.deepStrictEqual(
                format([
                    'Zed: &zed',
                    '  Lore: [',
                    '    a,',
                    '    b',
                    '    , c',
                    '  ]',
                    '  Slots: {',
                    '    a:',
                    '      1,',
                    '    *zed',
                    '    : 2 }',
                ]),
                ['Zed: &zed', '  Lore: [a, b, c]', '  Slots: {a: 1, *zed : 2 }']
            );
        });

        test('a blank row in a collection in brackets stays, and gives each item its row', () => {
            assert.deepStrictEqual(
                format(['Zed:', '  Lore: [a,', '', '  b', '  , c:', '', '    1 ]', '  Slots: [ ]']),
                ['Zed:', '  Lore: [', '    a,', '', '    b,', '', '    c: 1', '  ]', '  Slots: [ ]']
            );
        });

        test('anchors, aliases and tags stay with their values', () => {
            assert.deepStrictEqual(
                format([
                    '---',
                    'Zed: &zed',
                    '    Type: !!str ZOMBIE',
                    '    Lore: &lore',
                    '    # its lore',
                    '        - a',
                    'Bob: *zed',
                    '? Tom',
                    ':   Lore: *lore',
                ]),
                [
                    '---',
                    'Zed: &zed',
                    '  Type: !!str ZOMBIE',
                    '  Lore: &lore',
                    '  # its lore',
                    '  - a',
                    'Bob: *zed',
                    '? Tom',
                    ': Lore: *lore',
                ]
            );
        });
    });

    suite('Mechanic lines', () => {
        test('each attribute with a list, and each entry of the list, gets its own row', () => {
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - skill{s=[ - delay 5; - message{m="a; b=[ - c ]"} @self ]} @self',
                    '  - projectile{onTick=[ - effect:particles{p=flame} @origin ];onHit=[ - damage{a=5} ]} @target',
                    '  - skill{s=[',
                    '    - delay 2',
                    '    - skill{s=[ - remove ]} @self',
                    '',
                    '    - remove',
                    '    ]; sync=true} @self',
                ]),
                [
                    'Combo:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - delay 5;',
                    '        - message{m="a; b=[ - c ]"} @self',
                    '      ]} @self',
                    '  - projectile{',
                    '      onTick=[',
                    '        - effect:particles{p=flame} @origin',
                    '      ];',
                    '      onHit=[',
                    '        - damage{a=5}',
                    '      ]} @target',
                    '  - skill{',
                    '      s=[',
                    '        - delay 2',
                    '        - skill{',
                    '            s=[',
                    '              - remove',
                    '            ]} @self',
                    '',
                    '        - remove',
                    '      ];',
                    '      sync=true} @self',
                ]
            );
        });

        test('an attribute gets its own row after a space, and so do the names of a spaced list', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - damage{a=1;ignoreArmor=true;',
                '      element=FIRE',
                '      } @target',
                '  - randomskill{skills=',
                '      One,',
                '      Two,',
                '      Three} @self',
            ];
            isFormatted(formatted);
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - damage{a=1;ignoreArmor=true; element=FIRE } @target',
                    '  - randomskill{skills= One, Two,',
                    '    Three} @self',
                ]),
                formatted
            );
        });

        test('the `;` before the last bracket goes, in each line', () => {
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - damage{a=1;} @target',
                    '  - damage{a=1;;}',
                    '  - skill{s=[ - damage{a=1;} ];} @self',
                ]),
                [
                    'Combo:',
                    '  Skills:',
                    '  - damage{a=1} @target',
                    '  - damage{a=1}',
                    '  - skill{',
                    '      s=[',
                    '        - damage{a=1}',
                    '      ]} @self',
                ]
            );
        });

        test('each entry of a list gets its own row, whatever it starts with and whatever is before it', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - skill{',
                '      conditions=[',
                '        - inblock{b=WATER}',
                '        - ( day || night )',
                '        - "q"',
                '        - <caster.name>',
                '      ]} @self',
                '  - skill{',
                '      s=[',
                '        - delay 5',
                '        - remove',
                '        - delay 5',
                '      ]} @self',
            ];
            isFormatted(formatted);
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - skill{conditions=[ - inblock{b=WATER} - ( day || night ) - "q" - <caster.name> ]} @self',
                    '  - skill{s=[ - delay 5 - remove - delay 5 ]} @self',
                ]),
                formatted
            );
        });

        test('each entry of the skill that a condition casts gets its own row', () => {
            const formatted = [
                'Zed:',
                '  Conditions:',
                '  - day cast [',
                '      - remove',
                '      - skill:One',
                '    ]',
                '  - (day{x=1} 5 CAST [',
                '      - skill{',
                '          s=[',
                '            - remove',
                '          ]} @self',
                '    ] && night)',
                '  - day power [ - remove - damage{a=1} ]',
                '  Skills:',
                '  - damage{a=1} ?(day cast [',
                '      - damage{a=1}',
                '      <#> - remove',
                '    ]) @self',
            ];
            isFormatted(formatted);
            assert.deepStrictEqual(
                format([
                    'Zed:',
                    '  Conditions:',
                    '  - day cast [ - remove - skill:One ]',
                    '  - (day{x=1} 5 CAST [- skill{s=[ - remove ]} @self] && night)',
                    '  - day power [ - remove - damage{a=1} ]',
                    '  Skills:',
                    '  - damage{a=1} ?(day cast [',
                    '    - damage{a=1} <#> - remove ]) @self',
                ]),
                formatted
            );
        });

        test('a tab after a `<#>` stays: with it, MythicMobs runs the entry', () => {
            for (const tab of ['\t- ', '\t-', ' \t - ', '\t<#> - ']) {
                assert.deepStrictEqual(
                    format([
                        'Zed:',
                        '  Skills:',
                        `  - skill{s=[ - delay 5 <#>${tab}damage{a=1}\t- delay 6 ]} @self`,
                    ]),
                    [
                        'Zed:',
                        '  Skills:',
                        '  - skill{',
                        '      s=[',
                        `        - delay 5 <#>${tab}damage{a=1}`,
                        '        - delay 6',
                        '      ]} @self',
                    ]
                );
            }
        });

        test('an entry after `<#>` stays commented out: the two are on one row', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - skill{',
                '      s=[',
                '        <#> - remove',
                '        - delay 5',
                '        <#>- skill{',
                '            s=[',
                '              - damage{a=1}',
                '              - remove',
                '            ]} @self',
                '        <#> - damage{a=1}',
                '      ]} @self',
            ];
            isFormatted(formatted);
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - skill{s=[ <#> - remove - delay 5 <#>- skill{s=[ - damage{a=1} - remove ]} @self',
                    '    <#> - damage{a=1} ]} @self',
                ]),
                formatted
            );
            // As it was written before: a row break between the two is a space.
            assert.deepStrictEqual(
                format([
                    'Combo:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - delay 5 <#>',
                    '        - remove',
                    '      ]}',
                ]),
                [
                    'Combo:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - delay 5',
                    '        <#> - remove',
                    '      ]}',
                ]
            );
        });

        test('an entry with no blank after its dash gets its own row', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - skill{',
                '      s=[',
                '        - skill:Boom @self',
                '        - skill:Rise',
                '      ]}',
            ];
            isFormatted(formatted);
            assert.deepStrictEqual(
                format(['Combo:', '  Skills:', '  - skill{s=[ -skill:Boom @self -skill:Rise ]}']),
                formatted
            );
        });

        test('a dash that starts no entry breaks nothing', () => {
            isFormatted([
                'Combo:',
                '  Skills:',
                '  - message{m=Hello - you there} @self',
                '  - skill{',
                '      s=[',
                '        - message{m=Hello - you there} @self',
                '        - ( day )- night',
                '      ]} @self',
            ]);
        });

        test('each case of a switch has its own row, and so does the end of its list', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - switch{condition=stance{s=<case>};cases=',
                '      case A=[',
                '        - skill{',
                '            s=[',
                '              - delay 5',
                '            ]} @self',
                '      ]',
                '      case B C=[',
                '        - remove',
                '        - delay 5',
                '      ]',
                '      case DEFAULT=[',
                '        - message{m="a case of it"} @self',
                '      ]} @self ~onSwing',
            ];
            isFormatted(formatted);
            const oneRow = formatted.slice(2).map((row) => row.trim());
            assert.deepStrictEqual(
                format(['Combo:', '  Skills:', `  ${oneRow.join(' ')}`]),
                formatted
            );
        });

        test('a case of a switch that names a skill has its own row', () => {
            const formatted = [
                'Combo:',
                '  Skills:',
                '  - switch{condition=day;cases=',
                '      case A=One',
                '      case B=[',
                '        - remove',
                '      ]',
                '      case C=Two',
                '      case D=Three} @self',
            ];
            isFormatted(formatted);
        });

        test('the word `case` in another attribute breaks nothing', () => {
            isFormatted(['Combo:', '  Skills:', '  - message{m=in case A=b case C=d} @self']);
        });

        test('a list later in another value breaks before its entries', () => {
            isFormatted([
                'Combo:',
                '  Skills:',
                '  - any{of= one A=[',
                '        - delay 5 ] one B=[',
                '        - remove',
                '        - delay 5',
                '      ]}',
            ]);
        });

        test('a text in quotes over several rows keeps its rows', () => {
            isFormatted([
                'Combo:',
                '  Skills:',
                '  - message{m="one',
                '         two  ',
                '      three";',
                '      sync=true} @self',
            ]);
        });

        test('a line that is not finished keeps its shape', () => {
            isFormatted([
                'Combo:',
                '  Skills:',
                '  - skill{',
                '      s=[',
                '        - delay 5',
                '        - damage{a=1',
            ]);
        });
    });

    suite('Files', () => {
        test('a file with no file type is formatted too', () => {
            assert.deepStrictEqual(
                format(
                    ['Any:', '    Skills:', '      - skill{s=[ - delay 5 ]}', '    #- delay 5'],
                    { path: 'notes/any.yml' }
                ),
                [
                    'Any:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '        - delay 5',
                    '      ]}',
                    '',
                    '  #- delay 5',
                ]
            );
        });

        test('the line ends of the file stay, and the last row gets one', () => {
            const options = { uri: 'file:///w/any.yml', indent: 2, nodes: noNodesInUse };
            assert.strictEqual(
                formattedText('Zed:\r\n    Lore: "a\r\n      b"\r\n    Health: 20', options),
                'Zed:\r\n  Lore: "a\r\n      b"\r\n  Health: 20\r\n'
            );
            assert.strictEqual(formattedText('', options), '');
        });

        test('a `|` text that ends the file gets no row break, which the server would read', () => {
            const once = (text: string) =>
                formattedText(text, { uri: 'file:///w/any.yml', indent: 2, nodes: noNodesInUse });
            for (const [written, formatted] of [
                ['A:   |\n    one\n    two', 'A: |\n  one\n  two'],
                ['A:   |+\r\n    one', 'A: |+\r\n  one'],
                ['A:   |-\n    one', 'A: |-\n  one\n'],
                ['A:   |\n    one\n', 'A: |\n  one\n'],
            ]) {
                assert.strictEqual(once(written), formatted);
                assert.strictEqual(once(formatted), formatted);
            }
        });

        test('a file that the server cannot load stays as it was, and the log says why', () => {
            const logger = getLogger();
            const warnings: unknown[][] = [];
            setLogger({ ...quiet, warn: (...args: unknown[]) => void warnings.push(args) });
            try {
                const text = 'Zed:\n    Display: "Zed" the mob\n    Health:    20   ';
                const uri = 'file:///w/MythicMobs/Mobs/zed.yml';
                assert.strictEqual(
                    formattedText(text, { uri, indent: 2, nodes: noNodesInUse }),
                    text
                );
                assert.strictEqual(warnings.length, 1);
                assert.match(
                    String(warnings[0][0]),
                    /^Not formatted: file:.*zed\.yml, row 2: the server cannot load it/
                );
                assert.deepStrictEqual(warnings[0][1], { silent: true });
            } finally {
                setLogger(logger);
            }
        });

        test('a value below a comment is not joined to an entry that the server cannot load', () => {
            const text = 'A:\n#c\n  x\n- b';
            const uri = 'file:///w/MythicMobs/Mobs/zed.yml';
            const formatted = formattedText(text, { uri, indent: 2, nodes: noNodesInUse });
            assert.strictEqual(formatted, text);
        });

        test('a file with something below a `? ` key with no `:` stays as it was', () => {
            for (const text of [
                'A:\n? b\n #c\n  x\n',
                'A:\n? b\n # c\n  x\n',
                'A:\n? b\n#c\n  x\n',
                'A:\n? b\n #c\n  x\nd: 1\n',
                'A:\n? b #c\n  x\n',
                'A:\n? b\n #c\n  x: 1\n',
                'A:\n? b\n #c\n  - x\n',
            ]) {
                const uri = 'file:///w/MythicMobs/Mobs/zed.yml';
                assert.strictEqual(
                    formattedText(text, { uri, indent: 2, nodes: noNodesInUse }),
                    text
                );
            }
        });

        test('long runs of blanks, rows and letters are formatted at once', () => {
            for (const long of [
                `${blankRows}Zed: 1`,
                `Zed:${blankRows}  Skills:\n  - a`,
                `Zed:\n  # a${blankRows}  Health: 1`,
                `Zed: 1${blankRows}`,
                ' '.repeat(50_000),
                `Zed: a${' '.repeat(50_000)}# b`,
                `Zed: a{b=1;${' '.repeat(50_000)}c=[${' '.repeat(50_000)}- d ]}`,
                `Zed: a{b=1;${blankRows}  c=2}`,
                `Zed: ${'a'.repeat(50_000)}`,
                `Zed: a{b=${'[ '.repeat(50_000)}}`,
            ]) {
                assertQuick(() =>
                    formattedText(long, {
                        uri: 'file:///w/any.yml',
                        indent: 2,
                        nodes: noNodesInUse,
                    })
                );
            }
        });
    });
});
