import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { silenceCheck } from '../../../src/core/textPlaces';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';
const mobsFile = 'file:///w/MythicMobs/Mobs/a.yml';
const itemsFile = 'file:///w/MythicMobs/Items/a.yml';
const dropTablesFile = 'file:///w/MythicMobs/DropTables/a.yml';

// The Check `dropped-text`, on the shipped Datasets and a store of plain text.
suite('dropped-text', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    interface Found {
        /** The text of its range. */
        on: string;
        /** The text of its last row up to the end of its range. */
        upTo: string;
        message: string;
    }

    /** The `dropped-text` Findings of a text. */
    function findingsOf(text: string, uri = skillsFile): Found[] {
        const store = new NodeStore();
        const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
        assert.ok(fileType, `${uri} is no file of Nodes`);
        store.replaceDocument(uri, fileType, text);
        const rows = text.split('\n');
        return store
            .findingsOf(uri)
            .filter(({ check }) => check === 'dropped-text')
            .map(({ range: { start, end }, message }) => {
                const on = rows.slice(start.line, end.line + 1);
                on.push(on.pop()!.substring(0, end.character));
                on[0] = on[0].substring(start.character);
                const upTo = rows[end.line].substring(0, end.character).trim();
                return { on: on.join('\n'), upTo, message };
            });
    }

    /** What the message of a Finding says is lost, in its order. */
    function lostIn(message: string): string[] {
        return [
            ...message
                .split('Write ')[0]
                .split('after it: ')[1]
                .matchAll(/`([^`]+)`/g),
        ].map(([, word]) => word);
    }

    /** Each Finding of a text, as its row up to the parenthesis, then what is lost. */
    function dropped(text: string, uri = skillsFile): string[][] {
        return findingsOf(text, uri).map(({ on, upTo, message }) => {
            assert.match(on, /^[()]$/);
            return [upTo, ...lostIn(message)];
        });
    }

    const mechanics = (...lines: string[]) =>
        dropped(['a:', '  Skills:', ...lines.map((line) => `  ${line}`)].join('\n'));
    const conditions = (...lines: string[]) =>
        dropped(['a:', '  Conditions:', ...lines.map((line) => `  ${line}`)].join('\n'));

    test('a parenthesis with no partner, before a targeter and a trigger, is one', () => {
        const text = 'a:\n  Skills:\n  - message{m="sad :("} @self ~onSpawn';

        assert.deepStrictEqual(findingsOf(text), [
            {
                on: '(',
                upTo: '- message{m="sad :(',
                message:
                    'This `(` has no partner, so MythicMobs drops what comes after it: `@self`, ' +
                    '`~onSpawn`. Write a `)` after it, or remove it: quotes do not help.',
            },
        ]);
    });

    test('one after a `)`, a chance or a health is one too', () => {
        assert.deepStrictEqual(mechanics('- message{m=happy :)} @self'), [
            ['- message{m=happy :)', '@self'],
        ]);
        assert.match(
            findingsOf('a:\n  Skills:\n  - message{m=happy :)} @self')[0].message,
            /Write a `\(` before it, or remove it/
        );
        assert.deepStrictEqual(
            mechanics('- message{m=a (} @Ring{r=5;p=10} 0.5 >50% =30%-50% <20% ?!day{x=1}'),
            [['- message{m=a (', '@Ring', '0.5', '>50%', '=30%-50%', '<20%', '?!day']]
        );
    });

    test('on a Mechanic line, a targeter after a stray `&&` is lost too', () => {
        assert.deepStrictEqual(mechanics('- message{m=:(} && @self'), [
            ['- message{m=:(', '@self'],
        ]);
    });

    test('with no word after it that says something to the line, it is none', () => {
        const lines = [
            '- message{m=a :)}',
            '- message{m=a :)} ',
            '- message{m=a :)} some <skill.var.x> words',
        ];
        for (const line of lines) {
            assert.deepStrictEqual(mechanics(line), [], line);
        }
    });

    test('a parenthesis with a partner in the same braces is none, whichever comes first', () => {
        assert.deepStrictEqual(mechanics('- message{m=":( and :)"} @self'), []);
        assert.deepStrictEqual(mechanics('- message{m=":) and :("} @self'), []);
        assert.deepStrictEqual(mechanics('- message{m="(a)";x=(b)} @self'), []);
    });

    test('a group of conditions is none, and the parenthesis that it lacks is one', () => {
        assert.deepStrictEqual(mechanics('- damage{a=1} @self ?(day && night)'), []);
        assert.deepStrictEqual(
            mechanics('- damage{a=1} ?!((day && night) || ( raining )) ?~(a && b) @self'),
            []
        );
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day && (night || day) ~onSpawn'), [
            ['- damage{a=1} ?(', '~onSpawn'],
        ]);
    });

    test('a parenthesis beside a group is named, not one of the group', () => {
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day{x=":("} && night) @self'), [
            ['- damage{a=1} ?(day{x=":(', '@self'],
        ]);
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day{x=":)"} && night) @self'), [
            ['- damage{a=1} ?(day{x=":)', '@self'],
        ]);
        assert.deepStrictEqual(mechanics('- message{m=:(} ?(day && night) @self'), [
            ['- message{m=:(', '?(day && night)', '@self'],
        ]);
    });

    test('two in the braces of a group, each with none there, drop the conditions between them', () => {
        assert.deepStrictEqual(conditions('- (day{x=:(} && night{x=:)}) true'), [
            ['- (day{x=:(', 'night'],
        ]);
        assert.deepStrictEqual(
            conditions('- (day && night{x=:(} && raining{x=1} || (sunny && storm{x=:)}) && day)'),
            [['- (day && night{x=:(', 'raining', 'sunny', 'storm']]
        );
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day{x=:(} && night{x=:)}) @self'), [
            ['- damage{a=1} ?(day{x=:(', 'night'],
        ]);
        assert.deepStrictEqual(conditions('- (day{x=:( and :)} && night{x=:)}) true'), [
            ['- (day{x=:( and :)} && night{x=:)', 'true'],
        ]);
    });

    test('MythicMobs splits the line again after the partner in other braces', () => {
        assert.deepStrictEqual(mechanics('- message{m=:)} ~onSpawn ?day{x=:(} @self'), [
            ['- message{m=:)', '~onSpawn', '?day'],
        ]);
    });

    test('each parenthesis with no partner is one', () => {
        assert.deepStrictEqual(mechanics('- message{m=:((} @self'), [
            ['- message{m=:(', '@self'],
            ['- message{m=:((', '@self'],
        ]);
    });

    test('one in an inline skill is one Finding, with what its entry and the line around it lose', () => {
        const entries = '- message{m=:(} @self - heal{a=1} @self';

        assert.deepStrictEqual(mechanics(`- skill{s=[ ${entries} ]} @target`), [
            ['- skill{s=[ - message{m=:(', '@self', '@target'],
        ]);
        assert.deepStrictEqual(mechanics('- skill{s=[ - message{m=:(} - heal{a=1} @self ]}'), []);
        assert.deepStrictEqual(
            mechanics('- skill{s=[ - message{m=:(} - message{m=:)} @self ]} @target'),
            [['- skill{s=[ - message{m=:(} - message{m=:)', '@self']]
        );
    });

    test('a line over several rows is one line', () => {
        assert.deepStrictEqual(
            mechanics(
                '- skill{s=[',
                '    - message{m="sad :("}',
                '      @self',
                '    - heal{a=1} @self',
                '  ]}',
                '  @target',
                '  ~onSpawn',
                '- heal{a=1} @self'
            ),
            [['- message{m="sad :(', '@self', '@target', '~onSpawn']]
        );
    });

    test('after a condition, the action, its value and the value of the condition are lost', () => {
        assert.deepStrictEqual(conditions('- haspermission{p=:(} true'), [
            ['- haspermission{p=:(', 'true'],
        ]);
        assert.deepStrictEqual(conditions('- haspermission{p=:)} >5 cast Foo'), [
            ['- haspermission{p=:)', '>5', 'cast', 'Foo'],
        ]);
        assert.deepStrictEqual(conditions('- (day && night) true', '- (day && night) cast a'), []);
        assert.deepStrictEqual(conditions('- ( day && (night || raining) true'), [['- (', 'true']]);
        assert.deepStrictEqual(
            mechanics(
                '- heal{a=1} @EntitiesInRadius{conditions=[ - day{x=:(} true - night false ]} ~onSpawn'
            ),
            [['- heal{a=1} @EntitiesInRadius{conditions=[ - day{x=:(', 'true', '~onSpawn']]
        );
    });

    test('a drop, an AI goal and an AI target are split at each space, so they have none', () => {
        const dropTable = 'a:\n  Drops:\n  - gold{x=:(} 1 0.5';
        const mob = [
            'a:',
            '  Type: ZOMBIE',
            '  Drops:',
            '  - gold{x=:(} 1 0.5',
            '  AIGoalSelectors:',
            '  - 1 meleeattack{x=:(} @self 1',
            '  AITargetSelectors:',
            '  - 1 players{x=:(} @self 1',
        ].join('\n');

        assert.deepStrictEqual(dropped(dropTable, dropTablesFile), []);
        assert.deepStrictEqual(dropped(mob, mobsFile), []);
    });

    test('in a comment, and in a value that is no Mechanic line, it is none', () => {
        assert.deepStrictEqual(
            mechanics(
                '# :( @self',
                '- message{m=a} # sad :( @self',
                '  # :( @self',
                '  @self ~onSpawn'
            ),
            []
        );
        const mob = 'a:\n  Type: ZOMBIE\n  Display: sad :( @self ~onSpawn 1';
        assert.deepStrictEqual(dropped(mob, mobsFile), []);
    });

    test('the line comment of the quick fix silences it, on a line over several rows too', () => {
        const text = 'a:\n  Skills:\n  - skill{s=[\n      - message{m=:(} @self\n    ]} @target';
        assert.strictEqual(dropped(text).length, 1);

        const fix = silenceCheck(text, text.indexOf('('), 'dropped-text');
        assert.ok(fix);
        const fixed = text.substring(0, fix.offset) + fix.text + text.substring(fix.offset);
        assert.match(fixed, /^ {2}# mythicscribe-disable-next-line dropped-text$/m);
        assert.deepStrictEqual(dropped(fixed), []);
    });

    /** The lines under a key of a Node, as the text of a file. */
    const textOf = (key: string, ...lines: string[]) =>
        ['a:', `  ${key}:`, ...lines.map((line) => `  ${line}`)].join('\n');
    /** What each Finding of a line is on. */
    const on = (key: 'Skills' | 'Conditions', ...lines: string[]) =>
        findingsOf(textOf(key, ...lines)).map((found) => found.on);

    suite('a `-` in an entry of an inline list', () => {
        test('that cuts a name or an argument is one, with what MythicMobs reads', () => {
            const text = textOf('Skills', '- skill{s=[ - skill:My-Skill ]}');
            assert.deepStrictEqual(findingsOf(text), [
                {
                    on: '-',
                    upTo: '- skill{s=[ - skill:My-',
                    message:
                        'MythicMobs starts an entry of an inline list at each `-` outside braces, ' +
                        'so it cuts `skill:My-Skill` into `skill:My` and `Skill`. Write it with ' +
                        'no `-`, also as the name of a metaskill, or write the entry in a ' +
                        'metaskill and call that one here.',
                },
            ]);
            const trigger = findingsOf(
                textOf('Skills', '- skill{s=[ - damage{a=1} ~onTimer:-20 ]}')
            );
            assert.deepStrictEqual(
                trigger.map(({ upTo }) => upTo),
                ['- skill{s=[ - damage{a=1} ~onTimer:-']
            );
            assert.match(trigger[0].message, /cuts `~onTimer:-20` into `~onTimer:` and `20`/);
        });

        test('is one for each word, however many it has', () => {
            const [found, ...others] = findingsOf(
                textOf('Skills', '- skill{s=[ - skill:My-Long-Skill{a=1} @self ]}')
            );
            assert.deepStrictEqual(others, []);
            assert.strictEqual(found.upTo, '- skill{s=[ - skill:My-');
            assert.match(found.message, /into `skill:My`, `Long` and `Skill`\. /);
        });

        test('in a list of conditions, does not send to a metaskill', () => {
            const found = findingsOf(
                textOf('Skills', '- heal{a=1} @PIR{conditions=[ - day cast My-Skill ]}')
            );
            assert.deepStrictEqual(
                found.map(({ upTo }) => upTo),
                ['- heal{a=1} @PIR{conditions=[ - day cast My-']
            );
            assert.match(found[0].message, /into `My` and `Skill`\. Write it with no `-`\.$/);
        });

        test('in braces, in quotes, or before an entry is none', () => {
            const lines = [
                '- skill{s=[ - message{m=a-b} ]}',
                '- skill{s=[ - message{m="a-b"} - heal{a=-1} @self ]}',
                "- skill{s=[ - skill:'My-Skill' ]}",
                '- skill{s=[ - heal{a=1} -damage{a=1} ]}',
                '- skill{s=[ - heal{a=1} <#>- damage{a=1} <#>-damage{a=1} ]}',
                '- setblock{m=[ - oak-planks ]}',
            ];
            for (const line of lines) {
                assert.deepStrictEqual(on('Skills', line), [], line);
            }
        });

        test('on a line of its own is none', () => {
            assert.deepStrictEqual(
                on('Skills', '- skill:My-Skill', '- damage{a=1} @self ~onTimer:-20 =30%-50%'),
                []
            );
            assert.deepStrictEqual(on('Conditions', '- day cast My-Skill'), []);
        });
    });

    suite('a part with no space before it', () => {
        test('is one: a targeter, a trigger, a condition, a chance or a health', () => {
            assert.deepStrictEqual(findingsOf(textOf('Skills', '- damage{a=1}@self')), [
                {
                    on: '@self',
                    upTo: '- damage{a=1}@self',
                    message:
                        '`@self` has no space before it, so MythicMobs drops it. Write a space there.',
                },
            ]);
            assert.deepStrictEqual(on('Skills', '- damage{a=1}@Ring{r=5} ~onSpawn'), ['@Ring']);
            assert.deepStrictEqual(on('Skills', '- damage{a=1} @Ring{r=5}~onSpawn'), ['~onSpawn']);
            assert.deepStrictEqual(on('Skills', '- damage{a=1}0.5', '- damage{a=1}>50%'), [
                '0.5',
                '>50%',
            ]);
            assert.deepStrictEqual(on('Skills', '- damage{a=1}?(day  && night) @self'), [
                '?(day  && night)',
            ]);
            assert.deepStrictEqual(on('Skills', '- damage{a=1} ?(day && night)@self'), ['@self']);
            assert.deepStrictEqual(on('Skills', '- skill{s=[ - heal{a=1}@self ]}@target'), [
                '@self',
                '@target',
            ]);
        });

        test('is one after a tab, which is no space', () => {
            assert.deepStrictEqual(on('Skills', '- damage{a=1}\t@self'), ['@self']);
            assert.deepStrictEqual(on('Skills', '- damage{a=1} \t@self'), ['@self']);
            assert.deepStrictEqual(on('Skills', '- damage{a=1} @self\t~onSpawn'), ['~onSpawn']);
            assert.match(
                findingsOf(textOf('Skills', '- damage{a=1}\t@self'))[0].message,
                /^`@self` has a tab and no space before it, .* Write a space in place of the tab\.$/
            );
            assert.deepStrictEqual(
                on('Skills', '- damage{a=1}\t @self', '-\tdamage{a=1}', '- heal{a=1}\t'),
                []
            );
            assert.deepStrictEqual(on('Skills', '- damage{a=1}', '\t\t@self'), []);
        });

        test('is one after a blank row, whose break YAML keeps, but not after one row break', () => {
            for (const blankRow of ['', '   ']) {
                assert.deepStrictEqual(
                    on('Skills', '- damage{a=1}', blankRow, '  @self ~onSpawn', '- heal{a=1}'),
                    ['@self']
                );
            }
            assert.match(
                findingsOf(textOf('Skills', '- damage{a=1}', '', '  @self'))[0].message,
                /^`@self` has an empty row before it, .* Remove that row\.$/
            );
            assert.deepStrictEqual(
                on('Skills', '- skill{s=[ - heal{a=1} @self', '', '  ]}', '', '', '  @target'),
                ['@target']
            );
            assert.deepStrictEqual(on('Conditions', '- day{x=1}', '', '  true'), ['true']);
            assert.deepStrictEqual(on('Skills', '- damage{a=1}  ', '  @self'), []);
            assert.deepStrictEqual(on('Skills', '- skill{s=[', '', '    - heal{a=1} @self ]}'), []);
        });

        test('is one after a condition: its value or its action', () => {
            assert.deepStrictEqual(
                on('Conditions', '- day{x=1}false', '- (day && night)false', '- day\tfalse'),
                ['false', 'false', 'false']
            );
            assert.deepStrictEqual(
                on('Conditions', '- (day{x=1}&&(night{x=1})) true', '-\tday true', '- day{x=1},'),
                []
            );
        });

        test('that says nothing to the line is none', () => {
            assert.deepStrictEqual(on('Skills', '- damage{a=1}some', '- damage{a=1}'), []);
        });
    });

    suite('braces after a blank on a Mechanic line', () => {
        test('are one, of the mechanic, a targeter or a condition after a `?`', () => {
            assert.deepStrictEqual(findingsOf(textOf('Skills', '- damage {a=1} @self')), [
                {
                    on: '{a=1}',
                    upTo: '- damage {a=1}',
                    message:
                        'There is a blank before these braces, so MythicMobs drops them and ' +
                        '`damage` has no attributes. Write no blank before the `{`.',
                },
            ]);
            assert.deepStrictEqual(
                on(
                    'Skills',
                    '- damage{a=1} ?day {x=1}',
                    '- damage{a=1} @Ring {r=5; p={a}} ~onSpawn',
                    '- skill:Foo   {b=1}',
                    '- damage \t{c=1}',
                    '- skill{s=[ - heal {d=1} @self ]}'
                ),
                ['{x=1}', '{r=5; p={a}}', '{b=1}', '{c=1}', '{d=1}']
            );
        });

        test('are one after a tab or a blank row, which is a part of the name', () => {
            assert.deepStrictEqual(findingsOf(textOf('Skills', '- damage\t{a=1} @self')), [
                {
                    on: '{a=1}',
                    upTo: '- damage\t{a=1}',
                    message:
                        'To MythicMobs, the tab before these braces is a part of the name, and it ' +
                        'knows no `damage` with a tab. Write no blank before the `{`.',
                },
            ]);
            const messages = (...lines: string[]) =>
                findingsOf(textOf('Skills', ...lines)).map(({ message }) => message.split('.')[0]);
            const partOfName = (blank: string, name: string) =>
                `To MythicMobs, the ${blank} before these braces is a part of the name, and it ` +
                `knows no \`${name}\` with `;
            assert.deepStrictEqual(messages('- damage{a=1} ?day\t {x=1} @Ring\t{r=1}'), [
                `${partOfName('tab', '?day')}a tab`,
                `${partOfName('tab', '@Ring')}a tab`,
            ]);
            assert.deepStrictEqual(messages('- damage', '', '  {a=1}'), [
                `${partOfName('empty row', 'damage')}an empty row`,
            ]);
            // YAML takes the blanks beside a row break away.
            assert.match(messages('- damage\t', '  {a=1}')[0], /^There is a blank before/);
        });

        test('are one over several rows', () => {
            assert.deepStrictEqual(on('Skills', '- damage {', '    a=1', '  } @self'), [
                '{\n      a=1\n    }',
            ]);
        });

        test('in a list of conditions or in a group are none', () => {
            assert.deepStrictEqual(on('Conditions', '- distance {d=5} true'), []);
            assert.deepStrictEqual(
                on(
                    'Skills',
                    '- damage{a=1} ?(distance {d=5} && day {x=1}) @self',
                    '- heal{a=1} @PIR{conditions=[ - distance {d=5} true ]}'
                ),
                []
            );
        });

        test('that are of no object are none', () => {
            assert.deepStrictEqual(
                on('Skills', '- {a=1}', '- damage{a=1} 0.5 {x=1}', '- damage {a=1'),
                []
            );
        });
    });

    suite('conditions joined with no parentheses', () => {
        const namesOf = (text: string) => {
            const store = new NodeStore();
            store.replaceDocument(
                skillsFile,
                datasetsInUse().fileTypes.getNodeFileType(skillsFile)!,
                text
            );
            return store
                .findingsOf(skillsFile)
                .filter(({ check }) => check === 'unknown-name')
                .map(({ message }) => /`([^`]+)`/.exec(message)![1]);
        };

        test('are one, from the operator to the end of the line', () => {
            assert.deepStrictEqual(findingsOf(textOf('Conditions', '- day && night')), [
                {
                    on: '&& night',
                    upTo: '- day && night',
                    message:
                        'MythicMobs joins conditions only in parentheses, so it drops all from ' +
                        'this `&&` on. Write parentheses around it all, as in `(day && night)`.',
                },
            ]);
            assert.deepStrictEqual(
                on(
                    'Conditions',
                    '- day || night{x=1} true || raining  # a comment',
                    '- day true && night',
                    '- (day && night) && raining',
                    '- day{x=1}&& night',
                    '- day &&',
                    '    night true',
                    '- day true'
                ),
                [
                    '|| night{x=1} true || raining',
                    '&& night',
                    '&& raining',
                    '&& night',
                    '&&\n      night true',
                ]
            );
        });

        test('are one in an inline list too, up to the end of the entry', () => {
            assert.deepStrictEqual(
                on(
                    'Skills',
                    '- heal{a=1} @PIR{conditions=[ - day && night - raining || day ]} @self'
                ),
                ['&& night', '|| day']
            );
        });

        test('are none in parentheses, and after a sign', () => {
            assert.deepStrictEqual(
                on('Conditions', '- (day && night) true', '- ( day && (night || raining) )'),
                []
            );
            assert.deepStrictEqual(on('Skills', '- damage{a=1} ?(day && night)'), []);
        });

        test('are one on a Mechanic line, up to the next part that says something to it', () => {
            assert.deepStrictEqual(findingsOf(textOf('Skills', '- damage{a=1} ?day && night')), [
                {
                    on: '&& night',
                    upTo: '- damage{a=1} ?day && night',
                    message:
                        'MythicMobs joins conditions only in parentheses, so it drops `&& night`. ' +
                        'Write parentheses around them all, after the sign, as in ' +
                        '`?(day && night)`.',
                },
            ]);
            const lines: [line: string, dropped: string[]][] = [
                ['?day || zzzone{x=1} @self', ['|| zzzone{x=1}']],
                ['?day && zzzone 0.5 ~onSpawn', ['&& zzzone']],
                ['?day && (night || zzzone) >50%', ['&& (night || zzzone)']],
                ['?(day && night) && zzzone || zzztwo @self', ['&& zzzone || zzztwo']],
                ['?day&&zzzone @self', ['&&zzzone']],
                ['?day && zzzone {x=1} @self', ['&& zzzone {x=1}']],
                ['?day && zzzone{x=:(} @self', ['&& zzzone{x=:(}']],
                // Each of these conditions counts by itself.
                ['?day && ?night @self', []],
                ['?day || @self', []],
            ];
            for (const [line, expected] of lines) {
                const text = textOf('Skills', `- damage{a=1} ${line}`);
                const found = findingsOf(text).filter(({ on }) => on !== '(');
                assert.deepStrictEqual(
                    found.map(({ on }) => on),
                    expected,
                    line
                );
                assert.deepStrictEqual(namesOf(text), [], line);
            }
            assert.deepStrictEqual(
                on('Skills', '- skill{s=[ - heal{a=1} ?day && night - heal{a=1} @self ]}'),
                ['&& night']
            );
            // The `|` of a placeholder joins nothing.
            for (const argument of ['<skill.var.x|0>', '<skill.var.x||0>', '(<a|0>*<b|1>)+<c|0>']) {
                const text = textOf('Skills', `- delay ${argument} @self`);
                assert.deepStrictEqual(findingsOf(text), [], argument);
                assert.deepStrictEqual(namesOf(text), [], argument);
            }
            assert.deepStrictEqual(
                namesOf(textOf('Skills', '- damage{a=1} ?day && night @zzzone', '- zzztwo')),
                ['zzzone', 'zzztwo']
            );
        });

        test('what is dropped is no condition: no `unknown-name`, in its braces neither', () => {
            const line = '- zzzone && zzztwo{conditions=[ - zzzthree ]} || (zzzfour)';
            assert.deepStrictEqual(namesOf(textOf('Conditions', line, '- zzzfive')), [
                'zzzone',
                'zzzfive',
            ]);
            assert.deepStrictEqual(namesOf(textOf('Conditions', '- (zzzone && zzztwo)')), [
                'zzzone',
                'zzztwo',
            ]);
        });

        test('nothing else of what is dropped is one', () => {
            assert.deepStrictEqual(
                on('Conditions', '- day && night{x=:(} true', '- day{x=:(} && night true'),
                ['&& night{x=:(} true', '&& night true']
            );
        });
    });

    suite('a quote with no partner', () => {
        /** The `dropped-text` Findings on a quote, as their row up to it. */
        const upToQuotes = (key: string, lines: string[], uri = skillsFile) =>
            findingsOf(textOf(key, ...lines), uri)
                .filter((found) => /^["']+$/.test(found.on))
                .map(({ upTo }) => upTo);
        const quotes = (...lines: string[]) => upToQuotes('Skills', lines);

        test('is one where something is after it on the line, with how to repair it', () => {
            assert.deepStrictEqual(findingsOf(textOf('Skills', "- message{m=don't} @self")), [
                {
                    on: "'",
                    upTo: "- message{m=don'",
                    message:
                        "This `'` has no partner, so MythicMobs reads the rest of the line as a " +
                        'text. Put the text in `"`, or write `<&sq>`.',
                },
            ]);
            assert.deepStrictEqual(findingsOf(textOf('Skills', '- message{m="Hi} @self')), [
                {
                    on: '"',
                    upTo: '- message{m="',
                    message:
                        'This `"` has no partner, so MythicMobs reads the rest of the line as a ' +
                        'text. Close it, or write `<&dq>`.',
                },
            ]);
            assert.deepStrictEqual(quotes("- message{m=a} @self ?day{x=it's}"), [
                "- message{m=a} @self ?day{x=it'",
            ]);
        });

        test('is none with a partner anywhere on the line, or with nothing after it', () => {
            const lines = [
                `- message{m="don't"} @self`,
                "- message{m=don't;x=it's} @self",
                '- message{m=a} @self "',
                "- message{m=a} @self '  # a comment",
                `- message{m='a "b" c'} @self`,
            ];
            for (const line of lines) {
                assert.deepStrictEqual(quotes(line), [], line);
            }
        });

        test('is at most one of each kind on a line', () => {
            assert.deepStrictEqual(quotes("- message{m=don't;x='a';y=it's} @self ?day{x=it's}"), [
                "- message{m=don't;x='a';y=it's} @self ?day{x=it'",
            ]);
            assert.deepStrictEqual(quotes(`- message{m=don't;y="b} @self`, "- heal{a=it's}"), [
                "- message{m=don'",
                `- message{m=don't;y="`,
                "- heal{a=it'",
            ]);
            // To MythicMobs, a `'` after a `"` with no partner is in its text.
            assert.deepStrictEqual(quotes(`- message{m="it's} @self`), ['- message{m="']);
            assert.deepStrictEqual(quotes(`- message{m=don't "it's} @self`), [
                "- message{m=don'",
                `- message{m=don't "`,
            ]);
        });

        test('counts the quotes of the line that YAML gives', () => {
            const none = [
                `- 'message{m="Hi"} @self'`,
                `- "message{m='Hi'} @self"`,
                `- "message{m=\\"Hi\\"} @self"  # it's`,
                `- 'message{m=''Hi''} @self'`,
            ];
            for (const line of none) {
                assert.deepStrictEqual(quotes(line), [], line);
            }
            assert.deepStrictEqual(quotes(`- "message{m=don't} @self"`), [`- "message{m=don'`]);
            assert.deepStrictEqual(quotes(`- 'message{m=don''t} @self'`), [`- 'message{m=don''`]);
            assert.deepStrictEqual(quotes(`- 'message{m="Hi} @self'`), [`- 'message{m="`]);
            assert.deepStrictEqual(quotes(`- "message{m=\\"Hi} @self"`), [`- "message{m=\\"`]);
            // Written as the quotes around the entry take it.
            const [{ message }] = findingsOf(textOf('Skills', `- "message{m=don't} @self"`));
            assert.match(message, /Put the text in `\\"`, or write `<&sq>`\.$/);
        });

        test('in quotes of YAML that close on a later row, counts what is between them', () => {
            const none = [
                [`- 'message{m="Hi"}`, `    @self'`],
                [`- "message{m='Hi'}`, `    @self"`],
                [`- "message{m=\\"Hi\\"}`, `    @self"`],
                [`- 'message{m=''Wave`, `    #1''} @self'`],
                [`- "message{m='Wave #1'}`, `    @self ?day"`],
                // Not closed yet.
                [`- 'message{m=don''t}`, `    @self`],
                [`- "message{m='Hi'}`, `    @self`],
            ];
            for (const lines of none) {
                assert.deepStrictEqual(quotes(...lines), [], lines.join('\n'));
            }
            assert.deepStrictEqual(quotes(`- 'message{m=don''t}`, `    @self'`), [
                `- 'message{m=don''`,
            ]);
            assert.deepStrictEqual(quotes(`- "message{m=don't}`, `    @self"`), [
                `- "message{m=don'`,
            ]);
            assert.deepStrictEqual(quotes(`- "message{m=\\"Hi}`, `    @self"`), [
                `- "message{m=\\"`,
            ]);
            assert.deepStrictEqual(quotes(`- "message{m=a}`, `    @self'"`), []);
        });

        test('in a text after a `>` or a `|` counts as on one row', () => {
            assert.deepStrictEqual(quotes('- >-', `    message{m="don't"}`, '    @self'), []);
            assert.deepStrictEqual(quotes('- >-', `    message{m=don't}`, '    @self'), [
                "message{m=don'",
            ]);
            // A ` #` is a part of the text to YAML, and the partner is after it.
            assert.deepStrictEqual(quotes('- |', '    message{m="Wave #1"}', '    @self'), []);
        });

        test('whose partner a ` #` hides says that a comment starts there', () => {
            /** What the message of the one Finding of a line says, but for its first words. */
            const saysOf = (...lines: string[]) => {
                const [{ message }, ...others] = findingsOf(textOf('Skills', ...lines));
                assert.deepStrictEqual(others, []);
                return message.replace(/^This `["']` has no partner, /, '');
            };
            const cut = (repair: string) =>
                'as the ` #` after it starts a comment, so MythicMobs reads the rest of the line ' +
                `as a text. Put the whole entry in ${repair}, or write no blank before the \`#\`.`;
            assert.strictEqual(saysOf('- message{m="Wave #1 starts"} @self'), cut("`'`"));
            assert.strictEqual(saysOf("- message{m='Wave #1 starts'} @self"), cut('`"`'));
            assert.strictEqual(
                saysOf('- message{', '    m="Wave #1 starts"}', '  @self'),
                cut("`'`")
            );
            // The quotes in the entry are written as those around it want them.
            assert.strictEqual(
                saysOf(`- message{m="It's #1"} @self`),
                cut("`'`, with `''` for each `'` in it")
            );
            assert.strictEqual(
                saysOf(`- message{x="a";m='Wave #1'} @self`),
                cut('`"`, with `\\"` for each `"` in it')
            );
            // Here the comment is one that the author wants, or has no partner of the quote.
            for (const line of [
                "- message{m=don't} @self # it's one",
                '- message{m="Wave #1 starts',
                `- "message{m=don't} @self" # it's`,
                `- 'message{m="Hi} @self' # "a"`,
            ]) {
                assert.match(saysOf(line), /^so MythicMobs .* (Close it|Put the text in)/, line);
            }
        });

        test('in an inline list, or on a line over several rows, is one', () => {
            assert.deepStrictEqual(
                quotes("- skill{s=[ - message{m=don't} @self - heal{a=1} ]} @target"),
                ["- skill{s=[ - message{m=don'"]
            );
            assert.deepStrictEqual(
                quotes(
                    '- skill{s=[',
                    "    - message{m=don't} @self  # it's",
                    '    - heal{a=1} @self',
                    '  ]}',
                    '  @target',
                    '- heal{a=1} @self'
                ),
                ["- message{m=don'"]
            );
            assert.deepStrictEqual(
                quotes("- skill{s=[ - message{m=don't} ]}", "- skill{s=[ - message{m=it's} ]}"),
                ["- skill{s=[ - message{m=don'", "- skill{s=[ - message{m=it'"]
            );
            assert.deepStrictEqual(
                quotes("- message{m='a - b'} @self", "- skill{s=[ - message{m='a'} - heal{a=1} ]}"),
                []
            );
        });

        test('is one on each line that MythicMobs reads so: not on a consume effect', () => {
            const mobs = (key: string, line: string) => upToQuotes(key, [line], mobsFile);
            assert.deepStrictEqual(upToQuotes('Conditions', ["- day{x=it's} true"]), [
                "- day{x=it'",
            ]);
            assert.deepStrictEqual(mobs('AIGoalSelectors', "- 1 meleeattack{x=it's} @self"), [
                "- 1 meleeattack{x=it'",
            ]);
            assert.deepStrictEqual(mobs('AITargetSelectors', "- 1 players{x=it's}"), [
                "- 1 players{x=it'",
            ]);
            const item = [
                'a:',
                '  Consumable:',
                '    ConsumeEffects:',
                "    - potion{type=it's;d=5}",
            ].join('\n');
            assert.deepStrictEqual(findingsOf(item, itemsFile), []);
        });

        test('in a comment, and in a value that is no Mechanic line, is none', () => {
            assert.deepStrictEqual(
                quotes("# don't @self", "- message{m=a} # don't @self", "  # it's a", '  @self'),
                []
            );
            const mob = ["Display: Don't look", 'Description:', "- Don't look", 'Options:'];
            const rows = [...mob, "  Title: it's one"].map((row) => `  ${row}`);
            assert.deepStrictEqual(
                findingsOf(['a:', '  Type: ZOMBIE', ...rows].join('\n'), mobsFile),
                []
            );
        });

        test('is silenced by the line comment of the quick fix', () => {
            const text = textOf('Skills', '- skill{s=[', "    - message{m=don't} @self", '  ]}');
            assert.strictEqual(findingsOf(text).length, 1);
            const fix = silenceCheck(text, text.indexOf("'"), 'dropped-text');
            assert.ok(fix);
            const fixed = text.substring(0, fix.offset) + fix.text + text.substring(fix.offset);
            assert.match(fixed, /^ {2}# mythicscribe-disable-next-line dropped-text$/m);
            assert.deepStrictEqual(findingsOf(fixed), []);
        });
    });

    test('the Findings of a line come in the order of the text', () => {
        assert.deepStrictEqual(on('Skills', '- message {m=:(} @Ring{r=1}~onSpawn @self'), [
            '{m=:(}',
            '(',
            '~onSpawn',
        ]);
    });
});
