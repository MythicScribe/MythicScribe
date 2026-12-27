import * as assert from 'assert';

import { type CoreLogger, getLogger, setLogger } from '../../../src/core/log';
import { differenceOf, formattedSafely, readYaml } from '../../../src/core/whatFileSays';
import { quiet } from '../quietLogger';

/** The row of a text, from 1, that holds an offset. */
const rowOf = (text: string, offset: number) => text.substring(0, offset).split('\n').length;

/** The row, from 1, where the second text says something else than the first, if it does. */
function differs(before: string[], after: string[]): number | undefined {
    const text = before.join('\n');
    const difference = differenceOf(readYaml(text), readYaml(after.join('\n')));
    return difference && rowOf(text, difference.start);
}

/** Changes of one value that make it say something else, each as the rows before and after. */
const CHANGED_VALUES: Record<string, [string[], string[]]> = {
    'a blank between two words that goes': [['- delay 5'], ['- delay5']],
    'a blank between two words that comes': [['- delay5'], ['- delay 5']],
    'the blank before the braces of a mechanic that goes': [['- damage {a=1}'], ['- damage{a=1}']],
    'a blank before the braces of a mechanic that comes': [['- damage{a=1}'], ['- damage {a=1}']],
    'the blank after the braces of a mechanic that goes': [
        ['- damage{a=1} @self'],
        ['- damage{a=1}@self'],
    ],
    'a blank after the braces of a mechanic that comes': [
        ['- skill{s=[ - a ]}@self'],
        ['- skill{s=[ - a ]} @self'],
    ],
    'the blank between a bracket and a text in quotes that goes': [
        ['- damage{a=1} "a"'],
        ['- damage{a=1}"a"'],
    ],
    'a tab before a targeter that becomes a space': [
        ['- damage{a=1}\t@self'],
        ['- damage{a=1} @self'],
    ],
    'a tab after a `<#>` that becomes a space': [
        ['- skill{s=[ - a <#>\t- b ]}'],
        ['- skill{s=[ - a <#> - b ]}'],
    ],
    'a tab after a `<#>` that becomes a row break': [
        ['- skill{s=[ - a <#> \t-b ]}'],
        ['- skill{s=[ - a <#>', '  -b ]}'],
    ],
    'the blanks of a text in quotes in a line that go': [
        ['- message{m="The boss is here"}'],
        ['- message{m="Thebossishere"}'],
    ],
    'one of two blanks in a text in quotes in a line': [
        ['- message{m="The  boss"}'],
        ['- message{m="The boss"}'],
    ],
    "a blank beside a bracket in a text in `'` in a line": [
        ["- message{m='a [b]'}"],
        ["- message{m='a[b]'}"],
    ],
    'a blank beside a `(`': [['- message{m=Hello (you)}'], ['- message{m=Hello(you)}']],
    'a blank that YAML takes for a letter': [['- message{m=a \u00a0 b}'], ['- message{m=a  b}']],
    'a word that changes': [['- delay 5'], ['- delay 6']],
    'a `;` dropped inside a text in quotes in a line': [
        ['- message{m="a;]"}'],
        ['- message{m="a]"}'],
    ],
    'a `;` dropped inside a value in quotes': [["- 'a{b=1;}'"], ["- 'a{b=1}'"]],
    'a blank dropped inside a value in quotes': [['- "a { b"'], ['- "a {b"']],
    'the rows of a `|` text joined': [
        ['- |', '  one', '  two'],
        ['- |', '  one two'],
    ],
};

/**
 * Rows with a value on its own row below a comment, each with the same said without comments.
 * SnakeYAML 2.2 reads the two alike.
 */
const VALUES_BELOW_A_COMMENT: Record<string, [string[], string[]]> = {
    'below a comment level with the key, a key next': [
        ['A:', '#c', '  x', 'b: 1'],
        ['A: x', 'b: 1'],
    ],
    'below a comment level with the key, a `? ` key next': [
        ['A:', '#c', '  x', '? b', ': 1'],
        ['A: x', 'b: 1'],
    ],
    'in a nested section': [
        ['Zed:', '  A:', '  #c', '    x', '  ? b', '  : 1', 'C: 2'],
        ['Zed:', '  A: x', '  b: 1', 'C: 2'],
    ],
    'below two comments': [
        ['Zed:', '  A:', '  #c', '', '  #d', '    x', '  ? b', '  : 1'],
        ['Zed:', '  A: x', '  b: 1'],
    ],
    'below a comment left of the key': [
        ['Zed:', '  A:', '#c', '    x', '  ? b', '  : 1'],
        ['Zed:', '  A: x', '  b: 1'],
    ],
    'of an entry of a list': [
        ['A:', '  -', '#c', '    x', '  - b'],
        ['A:', '  - x', '  - b'],
    ],
};

/**
 * Rows with something below a `? ` key with no `:`, each with the row, from 1, of what the `yaml`
 * package drops there. SnakeYAML 2.2 reads the `x` of the values as the value of `b`, and does not
 * load the others.
 */
const DROPPED_BELOW_A_KEY: Record<string, [string[], number]> = {
    'a value below a comment such as `#c`': [['A:', '? b', ' #c', '  x'], 4],
    'a value below a comment such as `# c`': [['A:', '? b', ' # c', '  x'], 4],
    'a value below a comment in the first column': [['A:', '? b', '#c', '  x'], 4],
    'a value with another key next': [['A:', '? b', ' #c', '  x', 'd: 1'], 4],
    'a value below a comment on the row of the key': [['A:', '? b #c', '  x'], 3],
    'a value below a key in quotes': [['A:', '? "b"', '  x'], 3],
    'a key': [['A:', '? b', ' #c', '  x: 1'], 4],
    'an entry': [['A:', '? b', ' #c', '  - x'], 4],
    'a tag': [['A:', '? b', ' #c', '  !!str'], 4],
    'an anchor with its value on the next row': [['A:', '? b', ' #c', '  &a', '  x'], 4],
};

/** The row, from 1, of the fault that `readYaml` finds in the text, if it finds one. */
function unloadable(...rows: string[]): number | undefined {
    const text = rows.join('\n');
    const { fault } = readYaml(text);
    return fault && rowOf(text, fault.start);
}

// Plain text in, plain data out: no document, no editor.
suite('What a file says', () => {
    suite('What is a difference', () => {
        test('a key moved to another section', () => {
            const zed = ['Zed:', '  Options:', '    Silent: true', '  Health: 20'];
            const moved = ['Zed:', '  Options:', '    Silent: true', '    Health: 20'];
            assert.strictEqual(differs(zed, moved), 4);
        });

        test('an entry moved out of its list', () => {
            const combo = [
                'Combo:',
                '  Skills:',
                '  - delay 5',
                '  - damage{a=1} @target',
                'Next: 1',
            ];
            const joined = [
                'Combo:',
                '  Skills:',
                '  - delay 5',
                '    - damage{a=1} @target',
                'Next: 1',
            ];
            const nested = [
                'Combo:',
                '  Skills:',
                '  - delay 5',
                '  - - damage{a=1} @target',
                'Next: 1',
            ];
            assert.strictEqual(differs(combo, joined), 3);
            assert.strictEqual(differs(combo, nested), 4);
        });

        test('a value that is changed, dropped or added', () => {
            const zed = ['Zed:', '  Type: ZOMBIE', '  Health: 20'];
            assert.strictEqual(differs(zed, ['Zed:', '  Type: ZOMBIE', '  Health: 21']), 3);
            assert.strictEqual(differs(zed, ['Zed:', '  Type: ZOMBIE']), 3);
            assert.strictEqual(differs(zed, [...zed, '  Damage: 1']), 3);
        });

        test('the first of two equal keys, which the last one hides from who reads the file', () => {
            const zed = ['Zed:', '  Health: 20', '  Health: 30'];
            assert.strictEqual(differs(zed, ['Zed:', '  Health: 21', '  Health: 30']), 2);
            assert.strictEqual(differs(zed, ['Zed:', '  Health: 30']), 2);
        });

        test('two keys that change places', () => {
            assert.strictEqual(differs(['a: 1', 'b: 2'], ['b: 2', 'a: 1']), 1);
        });

        test('a text in quotes that loses them, as it may be read as a number', () => {
            assert.strictEqual(differs(['Zed:', '  Display: "20"'], ['Zed:', '  Display: 20']), 2);
        });

        test('an anchor, a tag or an alias that changes', () => {
            const rows = ['a: &one 1', 'b: *one', 'c: !!str 3'];
            assert.strictEqual(differs(rows, ['a: 1', 'b: *one', 'c: !!str 3']), 1);
            assert.strictEqual(differs(rows, ['a: &one 1', 'b: "*one"', 'c: !!str 3']), 2);
            assert.strictEqual(differs(rows, ['a: &one 1', 'b: *one', 'c: 3']), 3);
        });
    });

    suite('What is a difference inside a value', () => {
        for (const [change, [before, after]] of Object.entries(CHANGED_VALUES)) {
            test(change, () =>
                assert.strictEqual(differs(['Skills:', ...before], ['Skills:', ...after]), 2)
            );
        }
    });

    // SnakeYAML 2.2 reads `one` in the first text, and `one` with a row break in the second one.
    test('A row break after the `|` text that ends the file is a difference, but not after a `|-`', () => {
        assert.strictEqual(differs(['A: |', '  one'], ['A: |', '  one', '']), 1);
        assert.strictEqual(differs(['A: >+', '  one'], ['A: >+', '  one', '']), 1);
        assert.strictEqual(differs(['A: |-', '  one'], ['A: |-', '  one', '']), undefined);
        assert.strictEqual(differs(['A: |', '  one', '  '], ['A: |', '  one', '']), undefined);
        assert.strictEqual(differs(['A: |'], ['A: |', '']), undefined);
    });

    suite('What is no difference', () => {
        const same = (before: string[], after: string[]) => {
            assert.strictEqual(readYaml(before.join('\n')).fault, undefined);
            assert.strictEqual(readYaml(after.join('\n')).fault, undefined);
            assert.strictEqual(differs(before, after), undefined);
        };

        test('comments, blank rows and the indent', () => {
            same(
                ['Zed: # a mob', '    Skills:', '', '    - delay 5', '    # wait', '    - delay 6'],
                ['Zed:', '  Skills: # its skills', '    - delay 5', '    - delay 6', '']
            );
        });

        test('blanks inside a value', () => {
            same(
                ['Combo:', '  Skills:', '  - skill{s=[ - delay 5 ]} @self'],
                [
                    'Combo:',
                    '  Skills:',
                    '  - skill{',
                    '      s=[',
                    '      - delay 5',
                    '      ]} @self',
                ]
            );
        });

        test('a `;` dropped before a closing bracket', () => {
            same(
                ['Skills:', '- a{b=1;c=[ - d{e=1;} ; ]; }'],
                ['Skills:', '- a{b=1;c=[ - d{e=1} ]}']
            );
        });

        test('how many blanks there are, and those beside a bracket or a `;`, in a plain value', () => {
            same(
                ['Skills:', '- a{ b=1 ; c=[ - "d" ; - e  5 ] }   @self ~onSpawn'],
                ['Skills:', '- a{b=1;c=[- "d";- e 5]} @self', '    ~onSpawn']
            );
        });

        test('a blank, or a tab, before the dash of an entry and before the `<#>` of one', () => {
            same(
                ['Skills:', '- a{b=[ - c{d=1}- e\t- f{\tg=1\t}<#> - h @self\t<#>- i ]}'],
                [
                    'Skills:',
                    '- a{b=[ - c{d=1} ',
                    '    - e',
                    '    - f{g=1}',
                    '    <#> - h @self',
                    '    <#>- i ]}',
                ]
            );
        });

        test('a text over several rows inside `[ ]`, deeper than its key or level with it', () => {
            same(
                [
                    'Zed:',
                    '  Variables:',
                    '    Peace: [',
                    '      "',
                    '      - setspeed{speed=1;type=walking}',
                    '      "',
                    '    ]',
                    '    Combat: 1',
                ],
                [
                    'Zed:',
                    '  Variables:',
                    '    Peace: [',
                    '    "',
                    '      - setspeed{speed=1;type=walking}',
                    '      "',
                    '    ]',
                    '    Combat: 1',
                ]
            );
        });

        test('a key written twice in a section', () => {
            same(
                ['Zed:', '  Health: 20', '  Health: 30'],
                ['Zed:', '    Health: 20', '    Health: 30']
            );
        });

        test('rows that end with `\\r\\n`', () => {
            same(
                ['Zed:\r', '  Lore: "a\r', '    b"\r', '  Skills:\r', '  - a{\r', '    b}'],
                ['Zed:', '  Lore: "a', '    b"', '  Skills:', '  - a{', '    b}']
            );
        });
    });

    // Each case was run through SnakeYAML 2.2, a YAML reader of Minecraft servers.
    suite('What the server can load', () => {
        test('a key written twice, in a section or in the whole file', () => {
            assert.strictEqual(
                unloadable('Zed:', '  Health: 20', '  Health: 30', 'Zed: 1'),
                undefined
            );
        });

        test('the rows inside `[ ]` and `{ }` at any indent', () => {
            assert.strictEqual(
                unloadable(
                    'Zed:',
                    '  Variables:',
                    '    Lists: [',
                    'one, "two',
                    'rows", [ three,',
                    '  four ],',
                    ']',
                    '    Map: {',
                    'a: 1,',
                    '  b: [',
                    '] }',
                    '    Last: |',
                    '      a text',
                    '  Health: 20'
                ),
                undefined
            );
        });

        test('a text in quotes whose rows are at any indent', () => {
            assert.strictEqual(
                unloadable(
                    'Zed:',
                    '  Lore: "one',
                    'two"',
                    "  Display: 'three",
                    " four'",
                    '  Health: 20'
                ),
                undefined
            );
        });

        test('a comment just after a text in quotes or a closing bracket', () => {
            assert.strictEqual(
                unloadable('Zed:', '  Display: "Zed"# his name', '  Lore: []#'),
                undefined
            );
        });

        test('a tab in a comment, in a text and after a value', () => {
            assert.strictEqual(
                unloadable(
                    'Zed:',
                    '  Health: 20\t# much\tlife',
                    '  Lore: |',
                    '    a\tb',
                    '    \tc'
                ),
                undefined
            );
        });

        for (const [place, [rows, said]] of Object.entries(VALUES_BELOW_A_COMMENT)) {
            test(`a value on its own row, ${place}`, () => {
                assert.strictEqual(unloadable(...rows), undefined);
                assert.strictEqual(differs(said, rows), undefined);
            });
        }

        test('a `? ` key with a `:` row, with nothing below it, and over two rows', () => {
            assert.strictEqual(unloadable('A:', '? b', ' #c', ': x', 'd: 1'), undefined);
            assert.strictEqual(unloadable('A:', '? b', ' #c', 'd: 1'), undefined);
            assert.strictEqual(unloadable('A:', '? b', '  x', 'd: 1'), undefined);
        });

        test('an empty file, and one of comments', () => {
            assert.strictEqual(unloadable(''), undefined);
            assert.strictEqual(unloadable('# nothing yet'), undefined);
        });
    });

    suite('What the server cannot load, with its row', () => {
        test('an entry of a list that is deeper than the one before it, a text in quotes', () => {
            assert.strictEqual(
                unloadable('Zed:', '  Skills:', "  - 'delay 5'", '      - delay 6', '  Health: 20'),
                4
            );
        });

        test('an entry left of the value above it, which is on its own row below a comment', () => {
            assert.strictEqual(unloadable('A:', '#c', '  x', '- b'), 4);
        });

        test('a bracket or a quote that is never closed', () => {
            assert.strictEqual(unloadable('Zed:', '  List: [ a,', '  Health: 20'), 3);
            assert.strictEqual(unloadable('Zed:', '  Display: "Zed', '  Health: 20'), 3);
        });

        test('a tab where only spaces can be', () => {
            assert.strictEqual(unloadable('Zed:', '\tHealth: 20'), 2);
            assert.strictEqual(unloadable('Zed:', '  Health:\t20'), 2);
            assert.strictEqual(unloadable('Zed:', '  Health: 20', '\t', '  Damage: 1'), 3);
            assert.strictEqual(unloadable('Skills:', '- skill{s=[', '  \t- delay 5', '  ]}'), 3);
        });

        test('a tag or an alias that nothing defines', () => {
            assert.strictEqual(unloadable('Zed:', '  Conditions:', '  - !sunny true'), 3);
            assert.strictEqual(unloadable('Zed:', '  Display: *bold*'), 2);
        });

        test('a control character', () => {
            assert.strictEqual(unloadable('Zed:', '  Display: a\u0007'), 2);
        });

        test('two documents', () => {
            assert.strictEqual(unloadable('Zed: 1', '---', 'Bob: 2'), 2);
        });
    });

    suite('A formatted text', () => {
        const uri = 'file:///w/MythicMobs/Mobs/zed.yml';
        const zed = ['Zed:', '    Skills:', '    - damage{a=1} @target', '    Health: 20'];
        let before: CoreLogger;
        let warnings: unknown[][];

        setup(() => {
            before = getLogger();
            warnings = [];
            setLogger({ ...quiet, warn: (...args) => void warnings.push(args) });
        });
        teardown(() => setLogger(before));

        /** What is given for the rows when the formatter makes the other rows of them. */
        const given = (rows: string[], formatted: string[]) =>
            formattedSafely(rows.join('\n'), uri, () => formatted.join('\n'))?.split('\n');

        test('is given when it says the same', () => {
            const formatted = ['Zed:', '  Skills:', '  - damage{a=1} @target', '  Health: 20'];
            assert.deepStrictEqual(given(zed, formatted), formatted);
            assert.deepStrictEqual(warnings, []);
        });

        test('is not given when it says something else, and the log names the row, silently', () => {
            const formatted = ['Zed:', '  Skills:', '  - damage{a=1} @target', '  Health: 2'];
            assert.strictEqual(given(zed, formatted), undefined);
            assert.deepStrictEqual(warnings, [
                [`Not formatted: ${uri}, row 4: it would say something else`, { silent: true }],
            ]);
        });

        for (const [change, [before, after]] of Object.entries(CHANGED_VALUES)) {
            test(`is not given with ${change}, and the log names the row`, () => {
                assert.strictEqual(given(['Skills:', ...before], ['Skills:', ...after]), undefined);
                assert.deepStrictEqual(warnings, [
                    [`Not formatted: ${uri}, row 2: it would say something else`, { silent: true }],
                ]);
            });
        }

        test('has what is right in place of a bad style, and is checked again then', () => {
            const text = 'Zed:\n  skills: 1\n  Health: 20';
            const start = text.indexOf('skills');
            const badStyle = { start, end: start + 6, right: 'Skills', message: '', under: [0] };
            const right = (format: (written: string) => string) =>
                formattedSafely(
                    text,
                    uri,
                    ({ text }) => format(text),
                    () => [badStyle]
                );
            assert.strictEqual(
                right((written) => written),
                'Zed:\n  Skills: 1\n  Health: 20'
            );
            assert.deepStrictEqual(warnings, []);
            assert.strictEqual(
                right((written) => written.replace('Skills: 1', 'Skills: 2')),
                undefined
            );
            assert.match(String(warnings[0][0]), /row 2: it would say something else/);
        });

        test('is not given when the server could not load it, and the log names the row of the file', () => {
            const written = [
                '# Written by hand',
                'Zed:',
                '  Skills:',
                `  - 'message{m="Wave #1 starts"} @self'`,
                '  - damage{a=1} @target',
                '  Health: 20',
            ];
            const formatted = [
                'Zed:',
                '  Skills:',
                `  - 'message{m="Wave #1 starts"} @self'`,
                '      - damage{a=1} @target',
                '  Health: 20',
            ];
            assert.strictEqual(given(written, formatted), undefined);
            assert.deepStrictEqual(warnings, [
                [
                    `Not formatted: ${uri}, row 5: the server could not load it any more`,
                    { silent: true },
                ],
            ]);
        });

        for (const [what, [rows, row]] of Object.entries(DROPPED_BELOW_A_KEY)) {
            test(`is not even made for ${what} under a \`? \` key with no \`:\`, and the log does not say that the server cannot load it`, () => {
                assert.strictEqual(unloadable(...rows), row);
                const text = rows.join('\n');
                const formatted = formattedSafely(text, uri, () =>
                    assert.fail('the formatter ran')
                );
                assert.strictEqual(formatted, undefined);
                assert.deepStrictEqual(warnings, [
                    [
                        `Not formatted: ${uri}, row ${row}: the formatter cannot read what is below a \`? \` key with no \`:\``,
                        { silent: true },
                    ],
                ]);
            });
        }

        test('is not even made for a file that the server cannot load, and the log names the row', () => {
            const broken = ['Zed:', '  Display: "a" b', '  Health: 20'];
            const formatted = formattedSafely(broken.join('\n'), uri, () =>
                assert.fail('the formatter ran')
            );
            assert.strictEqual(formatted, undefined);
            const [[message, options], ...others] = warnings;
            assert.match(
                String(message),
                /^Not formatted: file:.*zed\.yml, row 2: the server cannot load it \(.+\)$/
            );
            assert.deepStrictEqual(options, { silent: true });
            assert.deepStrictEqual(others, []);
        });
    });
});
