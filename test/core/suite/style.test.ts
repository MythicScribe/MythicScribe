import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { completionsAt } from '../../../src/core/completions';
import { hoverAt } from '../../../src/core/hover';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { silenceCheck } from '../../../src/core/textPlaces';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

const AFTER_DASH = 'Write a space after the `-`';
const BEFORE_BRACES = 'Write no space before the `{`';

// The Check `style`, and what the lines it is on are read as: the shipped Datasets, and plain text.
suite('style', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    /** The lines under a key of a Node, as the text of a file. */
    const textOf = (key: string, ...lines: string[]) =>
        ['a:', `  ${key}:`, ...lines.map((line) => `  ${line}`)].join('\n');

    const skillFileType = () => datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;

    /**
     * What a file says: its Findings, as `check on text` with what `>` marks before it, the messages
     * of those of `style`, its objects as `condition:day`, with the attributes in their braces, and
     * its Links.
     */
    function read(text: string, store = new NodeStore()) {
        store.replaceDocument(skillsFile, skillFileType(), text);
        const rows = text.split('\n');
        const offsetOf = ({ line, character }: { line: number; character: number }) =>
            rows.slice(0, line).join('\n').length + (line > 0 ? 1 : 0) + character;
        const found = store.findingsOf(skillsFile);
        const file = fileTextOf(text, skillFileType(), store);
        return {
            findings: found.map(({ check, range: { start, end } }) => {
                const on = text.substring(offsetOf(start), offsetOf(end));
                return `${check} on ${on}`;
            }),
            styles: found.flatMap(({ check, message, range: { start, end } }) =>
                check === 'style' ? [{ message, start: offsetOf(start), end: offsetOf(end) }] : []
            ),
            objects: file.objects.map((object) => {
                assert.strictEqual(text.substring(object.start, object.end), object.name);
                const braces = file.attributes.filter(
                    (written) => written.object.start === object.start
                );
                const attributes = braces.flatMap((written) =>
                    written.attributes.map(({ name, nameStart, value, start, end }) => {
                        assert.strictEqual(text.substring(start, end), value);
                        assert.strictEqual(text.substring(nameStart).indexOf(name), 0);
                        return `${name}=${value}`;
                    })
                );
                const inBraces = braces.length > 0 ? `{${attributes.join(';')}}` : '';
                return `${object.type}:${object.name}${inBraces}`;
            }),
            links: store.getNode('metaskill', 'a')!.links.map(({ link }) => link.name),
        };
    }

    /** The objects of an inline skill, without the mechanic around it. */
    const entriesOf = (list: string) => read(textOf('Skills', `- skill{s=[${list}]}`));

    suite('a `-` with no blank after it, in an inline list', () => {
        test('starts an entry before a known name, and is one Finding', () => {
            const text = textOf('Skills', '- skill{s=[ -message{m=a} - damage{a=1} ]}');
            const { objects, findings, styles } = read(text);

            assert.deepStrictEqual(objects.slice(1), [
                'mechanic:message{m=a}',
                'mechanic:damage{a=1}',
            ]);
            assert.deepStrictEqual(findings, ['style on -']);
            const at = text.indexOf('-message');
            assert.deepStrictEqual(styles, [{ message: AFTER_DASH, start: at, end: at + 1 }]);
        });

        test('starts one wherever a word starts, in the list of any Object type', () => {
            const dashes = (count: number) => Array<string>(count).fill('style on -');
            for (const list of [
                ' -message{m=a} -damage{a=1} ',
                '-MESSAGE{m=a}-damage{a=1}',
                '\n    -message{m=a}\n    -damage{a=1}\n    ',
            ]) {
                const { objects, findings } = entriesOf(list);
                assert.strictEqual(objects.length, 3, list);
                assert.match(objects[1], /^mechanic:message\{m=a\}$/i, list);
                assert.strictEqual(objects[2], 'mechanic:damage{a=1}', list);
                assert.deepStrictEqual(findings, dashes(2), list);
            }
            const conditions = read(
                textOf(
                    'Skills',
                    '- damage{a=1} @PIR{r=5;conditions=[ -day - night true -raining ]}'
                )
            );
            assert.deepStrictEqual(conditions.objects.slice(2), [
                'condition:day',
                'condition:night',
                'condition:raining',
            ]);
            assert.deepStrictEqual(conditions.findings, dashes(2));
        });

        test('starts one that calls a metaskill, known or not, or a Lambda Mechanic', () => {
            const store = new NodeStore();
            store.replaceDocument(
                'file:///w/MythicMobs/Skills/b.yml',
                skillFileType(),
                '# @mechanic\n# Mine.\nMine:\n  Skills:\n  - damage{a=1}'
            );
            const line = '- skill{s=[ -skill:Gone -META:Lost -skill:Mine ]}';
            const { objects, links, findings } = read(textOf('Skills', line), store);
            assert.deepStrictEqual(objects.slice(1), [
                'mechanic:skill:Gone',
                'mechanic:META:Lost',
                'mechanic:skill:Mine',
            ]);
            assert.deepStrictEqual(links, ['Gone', 'Lost', 'Mine']);
            assert.deepStrictEqual(
                findings.filter((finding) => finding.startsWith('style')).length,
                3
            );
        });

        test('starts one that a `-` later in its name cuts', () => {
            assert.deepStrictEqual(entriesOf(' -skill:My-Skill ').findings, [
                'dropped-text on -',
                'style on -',
                'missing-node on My-Skill',
            ]);
        });

        test('starts none before another word, which is read as with no such rule', () => {
            for (const [list, objects, findings] of [
                [' -5 ', [], []],
                [' - message{m=a} -5 ', ['mechanic:message{m=a}'], []],
                [' - message{m=a} -oldthing ', ['mechanic:message{m=a}'], []],
                [' -oldthing{a=1} ', ['mechanic:-oldthing{a=1}'], ['unknown-name on -oldthing']],
                [' --message{m=a} ', ['mechanic:--message{m=a}'], ['unknown-name on --message']],
            ] as const) {
                const found = entriesOf(list);
                assert.deepStrictEqual(found.objects.slice(1), objects, list);
                assert.deepStrictEqual(found.findings, findings, list);
            }
        });

        test('starts none in a list that holds no objects, nor under a key', () => {
            const text = textOf(
                'Skills',
                '- message{m=[ -damage ]}',
                '- damage{a=1}',
                '  -message{m=a}'
            );
            assert.deepStrictEqual(read(text).styles, []);
        });

        test('is none in an entry that a `<#>` comments out, nor in the rest of its name', () => {
            for (const out of [
                '<#> -message{m=a}',
                '<#>-damage{a=1}',
                '<#> - skill{s=[ -message{m=a} ]}',
                '<#> - skill:My-Skill',
            ]) {
                const { objects, findings } = entriesOf(` ${out} - message{m=b} `);
                assert.deepStrictEqual(objects.slice(1), ['mechanic:message{m=b}'], out);
                assert.deepStrictEqual(findings, [], out);
            }
            const after = entriesOf(' <#> - message{m=a} -message{m=b} ');
            assert.deepStrictEqual(after.objects.slice(1), ['mechanic:message{m=b}']);
            assert.deepStrictEqual(after.findings, ['style on -']);
        });
    });

    suite('blanks before the braces of a condition', () => {
        test('leave it its attributes, and are one Finding', () => {
            const text = textOf('Conditions', '- distance {d=5} true');
            const { objects, findings, styles } = read(text);

            assert.deepStrictEqual(objects, ['condition:distance{d=5}']);
            assert.deepStrictEqual(findings, ['style on  ']);
            const at = text.indexOf(' {');
            assert.deepStrictEqual(styles, [{ message: BEFORE_BRACES, start: at, end: at + 1 }]);
        });

        test('do so in a list on a line, in a group, and over a row break', () => {
            for (const [line, blanks] of [
                ['- damage{a=1} @PIR{conditions=[ - day - distance {d=5} true ]}', ' '],
                ['- damage{a=1} @PIR{conditions=[ -distance   {d=5} ]}', '   '],
                ['- damage{a=1} ?(day && (distance {d=5} false || night)) @self', ' '],
                ['- damage{a=1} ?~!(distance\n    {d=5})', '\n    '],
            ]) {
                const text = textOf('Skills', line);
                const { objects, styles } = read(text);
                assert.ok(objects.includes('condition:distance{d=5}'), line);
                const at = text.indexOf('distance') + 'distance'.length;
                assert.deepStrictEqual(
                    styles.filter(({ message }) => message === BEFORE_BRACES),
                    [{ message: BEFORE_BRACES, start: at, end: at + blanks.length }],
                    line
                );
            }
            const group = read(textOf('Conditions', '- (day && distance {d=5}) true'));
            assert.deepStrictEqual(group.objects, ['condition:day', 'condition:distance{d=5}']);
            assert.deepStrictEqual(group.findings, ['style on  ']);
        });

        test('leave the attributes and what is after them their Findings', () => {
            assert.deepStrictEqual(
                read(textOf('Conditions', '- distance {d=5;d=:(} true')).findings.sort(),
                ['dropped-text on (', 'duplicate-attribute on d', 'style on  ']
            );
            assert.deepStrictEqual(read(textOf('Conditions', '- olddist {d=5}')).findings, [
                'unknown-name on olddist',
                'style on  ',
            ]);
        });

        test('give it none after a second word, other braces, a tab or a blank row', () => {
            for (const line of [
                '- distance true {d=5}',
                '- distance{d=5} {d=6}',
                '- distance {d=5} {d=6}',
                '- distance\t{d=5}',
                '- distance\n\n    {d=5}',
            ]) {
                const { objects, styles } = read(textOf('Conditions', line));
                const isFirstRead = /distance ?\{/.test(line);
                assert.deepStrictEqual(
                    objects,
                    [`condition:distance${isFirstRead ? '{d=5}' : ''}`],
                    JSON.stringify(line)
                );
                assert.strictEqual(styles.length, line.includes('distance {') ? 1 : 0);
            }
        });

        test('give none to a mechanic, a targeter or a condition after a sign', () => {
            const text = textOf('Skills', '- damage {a=1} @PIR {r=5} ?distance {d=5}');
            const { objects, findings } = read(text);
            assert.deepStrictEqual(objects, [
                'mechanic:damage',
                'targeter:PIR',
                'condition:distance',
            ]);
            assert.deepStrictEqual(findings, [
                'dropped-text on {a=1}',
                'dropped-text on {r=5}',
                'dropped-text on {d=5}',
            ]);
        });

        test('are none after a `&&` that MythicMobs drops', () => {
            const { objects, styles } = read(textOf('Conditions', '- day && distance {d=5}'));
            assert.deepStrictEqual([objects, styles], [['condition:day'], []]);
        });

        test('leave hover and completions as with none, in the braces and after them', () => {
            const at = (line: string) => {
                const { text, offset } = splitCursor(textOf('Conditions', line));
                const nodes = new NodeStore();
                const hover = hoverAt(text, offset, skillFileType(), nodes, skillsFile);
                const items = completionsAt(text, offset, skillFileType(), undefined, nodes);
                return {
                    hover: hover?.contents,
                    completions: items?.map(({ label }) => label) ?? [],
                };
            };
            const spaced = [
                '- distance {|}',
                '- distance {d|=5} true',
                '- distance {d=5;|} true',
                '- distance {d=5} |',
                '- (day && distance {|})',
            ];
            const found = spaced.map((line) => {
                const here = at(line);
                assert.deepStrictEqual(here, at(line.replace(' {', '{')), line);
                return here;
            });
            assert.match(found[1].hover!.join('\n'), /distance/i);
            for (const { completions } of [found[0], found[2], found[4]]) {
                assert.ok(
                    completions.some((label) => label.split(', ').includes('d')),
                    completions.join()
                );
            }
            assert.ok(found[3].completions.length > 0);
        });
    });

    test('the line comment and its quick fix silence it', () => {
        for (const [key, line, on] of [
            ['Skills', '- skill{s=[ -message{m=a} ]}', '-message'],
            ['Conditions', '- distance {d=5} true', ' {'],
        ]) {
            const text = textOf(key, line);
            assert.strictEqual(read(text).styles.length, 1);
            const fix = silenceCheck(text, text.indexOf(on), 'style');
            assert.ok(fix);
            const fixed = text.substring(0, fix.offset) + fix.text + text.substring(fix.offset);
            assert.match(fixed, /^ {2}# mythicscribe-disable-next-line style$/m);
            assert.deepStrictEqual(read(fixed).findings, []);
        }
    });

    test('what is right in its place gives the same objects, and no Finding', () => {
        const text = [
            textOf('Skills', '- skill{s=[ -message{m=a} -damage{a=1} ?(day && distance {d=5}) ]}'),
            '  Conditions:',
            '  - distance',
            '    {d=5} true',
        ].join('\n');
        const { badStyles } = fileTextOf(text, skillFileType(), new NodeStore());
        assert.strictEqual(badStyles.length, 4);
        const right = [...badStyles]
            .reverse()
            .reduce(
                (written, { start, end, right }) =>
                    written.substring(0, start) + right + written.substring(end),
                text
            );
        assert.strictEqual(
            right,
            [
                textOf(
                    'Skills',
                    '- skill{s=[ - message{m=a} - damage{a=1} ?(day && distance{d=5}) ]}'
                ),
                '  Conditions:',
                '  - distance{d=5} true',
            ].join('\n')
        );
        assert.deepStrictEqual(read(right).objects.slice(1), read(text).objects.slice(1));
        assert.deepStrictEqual(read(right).findings, []);
    });
});
