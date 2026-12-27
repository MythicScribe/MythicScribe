import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { formattedText } from '../../../src/core/formatter';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { differenceOf, readYaml, repaired } from '../../../src/core/whatFileSays';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const mobsFile = 'file:///w/MythicMobs/Mobs/zed.yml';
const plainFile = 'file:///w/notes.yml';

const description = '';

// What the formatter writes right: the spellings that the Check `style` reports, and no other.
suite('The formatter and `style`', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets(
            {
                schemas: {
                    mob: {
                        Skills: { type: 'list', lines: 'mechanic', description },
                        Conditions: { type: 'list', lines: 'condition', description },
                        Options: {
                            type: 'section',
                            description,
                            keys: { Silent: { type: 'boolean', description } },
                        },
                        Variables: { type: 'section', extends: 'mobvariables', description },
                    },
                },
            },
            { shipped: 'all' }
        );
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    const fileTypeOf = (uri: string) => datasetsInUse().fileTypes.getFileType(uri);

    /** The rows of a file, formatted, a mob file unless told. Formatting it twice is the same. */
    function format(rows: string[], uri = mobsFile): string[] {
        const once = (text: string) =>
            formattedText(text, {
                uri,
                indent: 2,
                fileType: fileTypeOf(uri),
                nodes: new NodeStore(),
            });
        const formatted = once(rows.join('\n'));
        assert.strictEqual(once(formatted), formatted, 'formatting twice');
        return formatted.split('\n').slice(0, -1);
    }

    /** Fails unless the rows of the file stay as written. */
    const stays = (rows: string[], uri?: string) => assert.deepStrictEqual(format(rows, uri), rows);

    /** The spellings of a file that `style` reports, on what they are. */
    function stylesOf(rows: string[]): string[] {
        const text = rows.join('\n');
        const nodes = new NodeStore();
        nodes.replaceDocument(mobsFile, datasetsInUse().fileTypes.getNodeFileType(mobsFile)!, text);
        return nodes.findingsOf(mobsFile).flatMap(({ check, range: { start, end } }) => {
            const on = rows[start.line].substring(start.character, end.character);
            return check === 'style' ? [on] : [];
        });
    }

    /** Whether the rows can be written as the others, with what `style` says of the first. */
    function canBecome(rows: string[], others: string[]): boolean {
        const text = rows.join('\n');
        const { badStyles } = fileTextOf(text, fileTypeOf(mobsFile)!, new NodeStore());
        const after = readYaml(others.join('\n'));
        assert.strictEqual(after.fault, undefined);
        const before = readYaml(text);
        return differenceOf(before, after, repaired(before, badStyles)) === undefined;
    }

    /** The rows with another one in place of one of them. */
    const changed = (rows: string[], row: number, other: string) =>
        rows.map((written, index) => (index === row ? other : written));

    const written = [
        'Zed:',
        '  skills:',
        '  - skill{',
        '      s=[',
        '        -message{m=a}',
        '      ]}',
        '  Conditions:',
        '  - distance {d=5} true',
    ];
    const right = [
        'Zed:',
        '  Skills:',
        '  - skill{',
        '      s=[',
        '        - message{m=a}',
        '      ]}',
        '  Conditions:',
        '  - distance{d=5} true',
    ];

    suite('writes right', () => {
        test('a key, a dash and the braces of a condition', () => {
            assert.deepStrictEqual(format(written), right);
        });

        test('each that `style` reports, wherever it is, so that it reports none', () => {
            const rows = [
                '"zed":',
                "  'SKILLS':",
                '  - skill{s=[ -skill{s=[-message{m=a}-damage{a=1}]} @self -delay 5 ]} ?(day && distance  {d=5})',
                '  - damage{a=1} ?~(distance',
                '    {d=5}) # why',
                "  - 'skill{s=[ -message{m=\"it''s\"} -heal ]}'",
                '  conditions:',
                "  - 'distance {d=5}'",
                '  - |-',
                '    distance {d=5} true',
                '  OPTIONS: { a: 1 }',
            ];
            assert.strictEqual(stylesOf(rows).length, 13);
            const formatted = format(rows);
            assert.deepStrictEqual(stylesOf(formatted), []);
            assert.deepStrictEqual(formatted, [
                '"zed":',
                "  'Skills':",
                '  - skill{',
                '      s=[',
                '        - skill{',
                '            s=[',
                '              - message{m=a}',
                '              - damage{a=1}',
                '            ]} @self',
                '        - delay 5',
                '      ]} ?(day && distance{d=5})',
                '  - damage{a=1} ?~(distance{d=5}) # why',
                "  - 'skill{s=[ - message{m=\"it''s\"} - heal ]}'",
                '  Conditions:',
                "  - 'distance{d=5}'",
                '  - |-',
                '    distance{d=5} true',
                '  Options: { a: 1 }',
            ]);
        });

        test('a dash between two texts in quotes that are empty', () => {
            const line = (dash: string) =>
                `  - skill{s=[- message{m=''}${dash}heal - message{m=''}]} @self`;
            assert.deepStrictEqual(
                format(['Zed:', '  Skills:', line(' -')]),
                format(['Zed:', '  Skills:', line(' - ')])
            );
        });

        test('them with the Check off too', () => {
            setSettings(defaultSettings({ checkLevel: () => 'off' }));
            try {
                assert.deepStrictEqual(format(written), right);
            } finally {
                setSettings(defaultSettings({ checkLevel: () => 'warning' }));
            }
        });

        test('a key written twice in the same other case, and the first of two other cases', () => {
            assert.deepStrictEqual(
                format(['Zed:', '  skills:', '  - delay 1', '  skills:', '  - delay 2']),
                ['Zed:', '  Skills:', '  - delay 1', '  Skills:', '  - delay 2']
            );
            assert.deepStrictEqual(
                format(['Zed:', '  skills:', '  - delay 1', '  SKILLS:', '  - delay 2']),
                ['Zed:', '  Skills:', '  - delay 1', '  SKILLS:', '  - delay 2']
            );
        });

        test('a key with a blank before its `:`, which the layout takes away', () => {
            const rows = ['  - delay 1', '  skills:', '  - delay 2'];
            assert.deepStrictEqual(format(['Zed:', '  skills :', '  - delay 1']), [
                'Zed:',
                '  Skills:',
                '  - delay 1',
            ]);
            // MythicMobs reads the first.
            assert.deepStrictEqual(format(['Zed:', '  SKILLS :', ...rows]), [
                'Zed:',
                '  Skills:',
                ...rows,
            ]);
        });

        test('the rows of a file that end with `\\r\\n`', () => {
            const text = 'Zed:\r\n  conditions:\r\n  - distance\r\n    {d=5} true\r\n';
            const fileType = fileTypeOf(mobsFile);
            assert.strictEqual(
                formattedText(text, { uri: mobsFile, indent: 2, fileType, nodes: new NodeStore() }),
                'Zed:\r\n  Conditions:\r\n  - distance{d=5} true\r\n'
            );
        });
    });

    suite('leaves as written', () => {
        test('all of a file with no file type', () => {
            assert.strictEqual(fileTypeOf(plainFile), undefined);
            stays(written, plainFile);
        });

        test('a key whose section has the right spelling too, before it or after it', () => {
            stays(['Zed:', '  skills:', '  - delay 1', '  Skills:', '  - delay 2']);
            stays(['Zed:', '  Skills:', '  - delay 1', '  skills:', '  - delay 2']);
        });

        test('a file that says not to be read, and what a line comment silences', () => {
            stays(['# mythicscribe-disable file-parsing', '', ...written]);
            const silence = '  # mythicscribe-disable-next-line style';
            stays([written[0], silence, ...written.slice(1, 2), silence, ...written.slice(2, 6)]);
            assert.deepStrictEqual(
                format([
                    written[0],
                    '  # mythicscribe-disable-next-line unknown-name',
                    '  skills: []',
                ]),
                [written[0], '  # mythicscribe-disable-next-line unknown-name', '  Skills: []']
            );
        });

        test('what is no `style`', () => {
            const rows = [
                'Zed:',
                '  Skills:',
                '  - damage {a=1} @self',
                '  - skill{',
                '      s=[',
                '        -5 -oldthing',
                '      ]}',
                '  Variables:',
                '    skills: 1',
                'skills:',
                '  Options:',
                '    Other: -message',
            ];
            assert.deepStrictEqual(stylesOf(rows), []);
            stays(rows);
        });

        test('nor is a dash or a blank in a text in quotes of a line', () => {
            for (const line of [
                `message{m='a;c=[ -heal ];y=b'}`,
                `'message{m=''a;c=[ -heal ];y=b''}'`,
                `"message{m='a;c=[ -heal ];y=b'}"`,
            ]) {
                const rows = ['Zed:', '  Skills:', `  - ${line}`];
                assert.deepStrictEqual(stylesOf(rows), [], line);
                stays(rows);
            }
        });
    });

    // The reader of the rows takes each of these for one, and the YAML of the file says that it is none.
    suite('leaves what only its rows make a `style`', () => {
        const isNoStyle = (rows: string[]) => {
            assert.notDeepStrictEqual(stylesOf(rows), []);
            stays(rows);
        };

        test('a row of a text that looks like a key', () => {
            isNoStyle(['Zed:', '  Lore: |', '    One', '  Display: "', '  skills: 1"']);
            isNoStyle(['Zed:', '  Options: |', '    silent: true', '  Health: 1']);
        });

        test('a key or a line below such a row', () => {
            isNoStyle([
                'Zed:',
                '  Variables:',
                '    a: "one',
                'Other:',
                '      two"',
                '    skills: 1',
            ]);
            isNoStyle([
                'Zed:',
                '  Lore:',
                '  - "one',
                '  Conditions:',
                '    two"',
                '  - Keep a distance',
                '  - distance {d=5}',
            ]);
        });

        test('a key or a line below a key that is not read, as one with a blank', () => {
            isNoStyle(['Zed:', '  Options:', '    Other: 1', '  my own:', '    silent: 1']);
            isNoStyle(['Zed:', '  Conditions:', '  - day', '  my own:', '  - distance {d=5}']);
        });

        test('a key whose section has the right one, or the first, after a `?`', () => {
            for (const other of ['Skills', 'SKILLS']) {
                isNoStyle(['Zed:', `  ? ${other}`, '  : 1', '  skills:', '  - delay 2']);
            }
        });

        test('a dash or a blank in a text in backticks of a line', () => {
            isNoStyle(['Zed:', '  Skills:', '  - message{m=`a;c=[ -heal ];y=b`}']);
        });

        test('a row break in a text after a `|` or a `>`, which can keep it', () => {
            isNoStyle(['Zed:', '  Conditions:', '  - |-', '    distance', '    {d=5}']);
            isNoStyle(['Zed:', '  Skills:', '  - >-', '    heal ?(distance', '      {d=5})']);
        });

        test('all of a file with an alias, which says a part again in another place', () => {
            isNoStyle(['Zed:', '  Options: &all', '    silent: true', '  Variables: *all']);
            isNoStyle(['Base: &all', '  Options: 1', 'Zed:', '  <<: *all', '  options: 2']);
        });
    });

    suite('`differenceOf`, from a file with its bad styles `repaired`,', () => {
        test('takes each of the three, alone or with the others, and the file as it was', () => {
            assert.ok(canBecome(written, right));
            assert.ok(canBecome(written, written));
            for (const row of [1, 4, 7]) {
                assert.ok(canBecome(written, changed(written, row, right[row])), written[row]);
                assert.ok(!canBecome(right, changed(right, row, written[row])), right[row]);
            }
        });

        test('refuses any other change of a key', () => {
            const rows = [
                'zed:',
                '  options:',
                '    silent: true',
                '  Variables:',
                '    real: 1',
                '    skills: 2',
                '  own: 3',
            ];
            assert.ok(
                canBecome(rows, changed(changed(rows, 1, '  Options:'), 2, '    Silent: true'))
            );
            for (const [row, other] of [
                [0, 'Zed:'],
                [1, '  OPTIONS:'],
                [1, '  "Options":'],
                [1, '  Skills:'],
                [2, '    Options: true'],
                [2, '    Silent: True'],
                [3, '  variables:'],
                [4, '    Real: 1'],
                [5, '    Skills: 2'],
                [6, '  Own: 3'],
            ] as const) {
                assert.ok(!canBecome(rows, changed(rows, row, other)), other);
            }
        });

        test('refuses a bad style that is a part of a key, or that changes more than its case', () => {
            const text = 'skills b: 1\nskills: 2\nother: 3';
            const change = (start: number, end: number, right: string) => {
                const badStyle = { start, end, right, message: '', under: [] };
                const after = text.substring(0, start) + right + text.substring(end);
                const before = readYaml(text);
                return differenceOf(before, readYaml(after), repaired(before, [badStyle]));
            };
            const second = text.indexOf('skills:');
            assert.strictEqual(change(second, second + 6, 'Skills'), undefined);
            assert.strictEqual(change(0, 6, 'Skills')?.start, 0);
            assert.strictEqual(change(second, second + 6, 'Abilities')?.start, second);
            assert.strictEqual(change(second, second + 6, 'Other')?.start, second);
        });

        test('refuses a blank after a dash that starts a comment', () => {
            const text = '- skill{s=[ -#a ]}';
            const start = text.indexOf('-#');
            const badStyle = { start, end: start + 1, right: '- ', message: '', under: [] };
            const after = readYaml(text.replace('-#', '- #'));
            assert.strictEqual(after.fault, undefined);
            const before = readYaml(text);
            const right = repaired(before, [badStyle]);
            assert.strictEqual(differenceOf(before, after, right)?.start, 2);
        });

        test('refuses the braces of a mechanic joined to its name, and any other dash', () => {
            const rows = [
                'Zed:',
                '  Skills:',
                '  - damage {a=1} ?day {x=1}',
                '  - skill{s=[ -5 -message{m=-day {b}} -oldthing ]}',
                '  - skill{s=[ -heal ]} @PIR {r=5}',
                '  Conditions:',
                '  - distance {d=5} {d=6}',
            ];
            assert.ok(canBecome(rows, changed(rows, 6, '  - distance{d=5} {d=6}')));
            for (const [row, other] of [
                [2, '  - damage{a=1} ?day {x=1}'],
                [2, '  - damage {a=1} ?day{x=1}'],
                [3, '  - skill{s=[ - 5 -message{m=-day {b}} -oldthing ]}'],
                [3, '  - skill{s=[ -5 -message{m=- day {b}} -oldthing ]}'],
                [3, '  - skill{s=[ -5 -message{m=-day{b}} -oldthing ]}'],
                [3, '  - skill{s=[ -5 -message{m=-day {b}} - oldthing ]}'],
                [4, '  - skill{s=[ - heal ]} @PIR{r=5}'],
                [4, '  - skill{s=[ heal ]} @PIR {r=5}'],
            ] as const) {
                assert.ok(!canBecome(rows, changed(rows, row, other)), other);
            }
        });
    });
});
