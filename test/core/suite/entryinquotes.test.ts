import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { completionsAt } from '../../../src/core/completions';
import { hoverAt } from '../../../src/core/hover';
import { doubledSemicolonAt } from '../../../src/core/mechanicLineCompletions';
import { attributeValueOf, fileTextOf } from '../../../src/core/mechanicLine';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

// An entry of Mechanic lines in the quotes of YAML, as in `- 'message{m="Hi"} @self'`, which YAML
// takes away before MythicMobs reads it: the shipped Datasets and a store of plain text.
suite('An entry in quotes', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    /** What a metaskill with these rows under the key says: each place as the text that is there. */
    function readUnder(key: string, ...lines: string[]) {
        const text = ['a:', `  ${key}:`, ...lines.map((line) => `  ${line}`)].join('\n');
        const rows = text.split('\n');
        const store = new NodeStore();
        const fileType = datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;
        store.replaceDocument(skillsFile, fileType, text);
        const file = fileTextOf(text, fileType, store);
        return {
            objects: file.objects.map(({ type, name, start, end }) => {
                assert.strictEqual(text.substring(start, end), name);
                return `${type}:${name}`;
            }),
            values: file.attributes.flatMap((object) =>
                object.attributes.map(({ name }) => `${name}=${attributeValueOf(object, name)}`)
            ),
            findings: store
                .findingsOf(skillsFile)
                .map(({ check, message, range: { start, end } }) => {
                    assert.strictEqual(start.line, end.line);
                    const on = rows[start.line].substring(start.character, end.character);
                    return `${check} on ${on}: ${message}`;
                }),
            links: store.getNode('metaskill', 'a')!.links.map(({ link }) => link.name),
        };
    }
    const read = (...lines: string[]) => readUnder('Skills', ...lines);
    /** The Findings, as `check on text`. */
    const found = (...lines: string[]) =>
        read(...lines).findings.map((finding) => finding.split(':')[0]);

    test('says the same as without its quotes', () => {
        const MESSAGE = ['mechanic:message', 'targeter:self'];
        for (const [quoted, plain] of [
            [`- 'message{m="Wave 1 starts"} @self'`, '- message{m="Wave 1 starts"} @self'],
            [`- "message{m='Wave 1 starts'} @self"`, `- message{m='Wave 1 starts'} @self`],
        ]) {
            assert.deepStrictEqual(read(quoted), read(plain), quoted);
            assert.deepStrictEqual(read(quoted).objects, MESSAGE, quoted);
            assert.deepStrictEqual(read(quoted).findings, [], quoted);
        }
        const condition = readUnder('Conditions', `- 'playersinradius{a=0;r=16} true '`);
        assert.deepStrictEqual(
            condition,
            readUnder('Conditions', '- playersinradius{a=0;r=16} true')
        );
        assert.deepStrictEqual(condition.objects, ['condition:playersinradius']);
        assert.deepStrictEqual(condition.findings, []);
    });

    test('a wrong name in it is one `unknown-name`, with no quote in its message or range', () => {
        for (const quote of [`'`, `"`]) {
            const { findings } = read(`- ${quote}zzzone{a=1} @self${quote}`);
            assert.strictEqual(findings.length, 1);
            assert.ok(findings[0].startsWith('unknown-name on zzzone: Unknown mechanic `zzzone`'));
        }
    });

    test('a metaskill in it is a Link, and a `missing-node` when there is none', () => {
        for (const quote of [`'`, `"`]) {
            const { findings, links } = read(`- ${quote}skill:Gone{a=1} @self${quote}`);
            assert.deepStrictEqual(links, ['Gone']);
            assert.strictEqual(findings.length, 1);
            assert.ok(findings[0].startsWith('missing-node on Gone:'), findings[0]);
            assert.deepStrictEqual(read(`- ${quote}skill{s=a} @self${quote}`).links, ['a']);
        }
    });

    test('a metaskill that a condition casts at its end is a Link', () => {
        for (const quote of [`'`, `"`]) {
            for (const line of ['day cast Gone', 'day true', 'day cast [ - skill:Gone ]']) {
                assert.deepStrictEqual(
                    readUnder('Conditions', `- ${quote}${line}${quote}`),
                    readUnder('Conditions', `- ${line}`)
                );
            }
            const { links } = readUnder('Conditions', `- ${quote}day cast Gone${quote}`);
            assert.deepStrictEqual(links, ['Gone']);
        }
    });

    test("ends where YAML ends it: not at a `''` in `'`, nor at a `\\\"` in `\"`", () => {
        const single = `- 'message{m="It''s one"} @self'`;
        assert.deepStrictEqual(read(single), read(`- message{m="It's one"} @self`));
        assert.deepStrictEqual(read(single).values, [`m=It's one`]);
        const double = `- "message{m=\\"One; two\\"} @self"`;
        assert.deepStrictEqual(read(double), read(`- message{m="One; two"} @self`));
        assert.deepStrictEqual(read(double).values, ['m=One; two']);
        assert.deepStrictEqual(
            readUnder('Conditions', `- "day{a=\\"night {b=1}\\"}"`),
            readUnder('Conditions', `- day{a="night {b=1}"}`)
        );
    });

    test('a `\\"` outside a value is a quote as without its `"`', () => {
        const entries = [
            ['Skills', 'skill:"Foo-Bar" @self'],
            ['Skills', 'message{m=a} @self"x"'],
            ['Skills', 'message{m=a} @zzzone "b" ~onSpawn'],
            ['Skills', 'message{m=a} @self{x="1"} ~onTimer:"20"'],
            ['Skills', 'message{"m"=a;"b"} @self'],
            ['Skills', 'message{m=a}@self"x"'],
            ['Skills', 'skill{s=[ - "message{m=Hi} @self" ]}'],
            ['Skills', 'skill{s=[ - heal"a" - "heal @zzzone" @self - y <#> - "a - b" - z ]}'],
            ['Skills', 'skill{s=[ - heal{a=1} "@self - zzzone'],
            ['Conditions', 'day "1" cast Gone'],
            ['Conditions', '(day "a" cast Gone && "night") true'],
        ];
        for (const [key, entry] of entries) {
            assert.deepStrictEqual(
                readUnder(key, `- "${entry.replaceAll('"', '\\"')}"`),
                readUnder(key, `- ${entry}`),
                entry
            );
        }
        assert.deepStrictEqual(read('- "skill:\\"Foo-Bar\\""').findings, []);
    });

    test('is read without its quotes on a row below its dash too', () => {
        for (const [quoted, plain] of [
            [`'message{m="Hi"} @zzzone'`, `message{m="Hi"} @zzzone`],
            [`"message{m=\\"a #1\\"} @self"  # x`, `message{m="a 1"} @self`],
            [`'skill:Gone'`, `skill:Gone`],
        ]) {
            for (const above of [['-'], ['-  # a note'], ['- # it"s', '', '    # another']]) {
                const { findings, ...said } = read(...above, `    ${quoted}`, '- heal');
                const expected = read(...above, `    ${plain}`, '- heal');
                const same = said.values.map((value) => value.replace('#', ''));
                assert.deepStrictEqual(
                    { ...said, values: same, findings },
                    expected,
                    [...above, quoted].join('\n')
                );
            }
        }
        assert.deepStrictEqual(found('- # it"s', `    'message{m=don''t} @self' # it's`), [
            `dropped-text on ''`,
        ]);
        // Not the entry: a row of another value.
        for (const rows of [
            ['- heal', `    'skill:Gone'`],
            ['- - heal', `  'skill:Gone'`],
            ['- |', `    'skill:Gone'`],
            ['- skill{s=[', '    -', `      'skill:Gone'`, '    ]}'],
        ]) {
            assert.ok(!read(...rows).links.includes('Gone'), rows.join('\n'));
        }
    });

    test('is read with its quote where that does not close on its row, or more follows it', () => {
        for (const lines of [
            [`- 'message{m=Hi} @self`],
            [`- 'message{m=Hi}`, `    @self'`],
            [`- 'message{m=Hi}' @self`],
            [`- 'message{m=Hi}'' @self`],
        ]) {
            assert.deepStrictEqual(read(...lines).objects[0], `mechanic:'message`, lines[0]);
        }
        assert.deepStrictEqual(read(`- "message{m='Hi'} @self\\"`).objects, []);
    });

    test('of an inline list keeps its quotes, which YAML does not see', () => {
        for (const lines of [
            [`- skill{s=[ - 'message{m=Hi} @self' ]}`],
            [`- "skill{s=[ - 'message{m=Hi} @self' ]}"`],
            ['- skill{s=[', `    - 'message{m=Hi} @self'`, '    ]}'],
            ['- skill{s=[', `  - 'message{m=Hi} @self'`, '    ]}'],
        ]) {
            assert.deepStrictEqual(
                found(...lines),
                [`unknown-name on 'message{m=Hi} @self'`],
                lines.join('\n')
            );
        }
    });

    suite('and a ` #`', () => {
        test('in it starts no comment', () => {
            for (const line of [
                `- 'message{m="Wave #1 starts"} @self'`,
                `- "message{m='Wave #1 starts'} @self"`,
                `- 'message{m="Wave #1 starts"} @self' # and 'one #2'`,
            ]) {
                const { objects, values, findings } = read(line);
                assert.deepStrictEqual(objects, ['mechanic:message', 'targeter:self'], line);
                assert.match(values[0], /^m='?Wave #1 starts'?$/, line);
                assert.deepStrictEqual(findings, [], line);
            }
            const wrong = [`- 'message{m="Wave #1"} @zzzone'`, `- 'message{m=a} #b @zzzone'`];
            for (const line of wrong) {
                assert.deepStrictEqual(found(line), ['unknown-name on zzzone'], line);
            }
        });

        test('after it, or in quotes that are not around it, starts one', () => {
            assert.deepStrictEqual(read(`- 'message{m=a}' # @self`).objects, ['mechanic:message']);
            assert.deepStrictEqual(read('- message{m="Wave #1 starts"} @self').objects, [
                'mechanic:message',
            ]);
        });

        test('in quotes on a row of an inline list starts one', () => {
            const rows = ['- skill{s=[', `    - 'message{m=Hi #1} @self'`, '    ]} @self'];
            assert.deepStrictEqual(found(...rows), [
                `unknown-name on 'message`,
                `dropped-text on '`,
            ]);
        });
    });

    /** The text with the row under the key, and where its `|` is. */
    function at(key: string, rowWithCursor: string) {
        const { text, offset } = splitCursor(`a:\n  ${key}:\n  - ${rowWithCursor}`);
        const fileType = datasetsInUse().fileTypes.getFileType(skillsFile)!;
        return { text, offset, fileType };
    }

    test('has the hovers of its names', () => {
        const hover = (key: string, row: string) => {
            const { text, offset, fileType } = at(key, row);
            return hoverAt(text, offset, fileType, new NodeStore(), skillsFile)?.contents;
        };
        for (const [key, quoted, plain] of [
            ['Skills', `'mess|age{m=a} @self'`, 'mess|age{m=a} @self'],
            ['Skills', `"message{m=a} @se|lf"`, 'message{m=a} @se|lf'],
            ['Skills', `'message{m=a} @self|'`, 'message{m=a} @self|'],
            ['Skills', `'message{|m="a #b"} @self'`, 'message{|m=a} @self'],
            ['Skills', `'message{m="a #b"} @se|lf'`, 'message{m="a"} @se|lf'],
            ['Conditions', `'playersinradius{r|=1}'`, 'playersinradius{r|=1}'],
        ]) {
            assert.ok(hover(key, plain), plain);
            assert.deepStrictEqual(hover(key, quoted), hover(key, plain), quoted);
        }
        assert.strictEqual(hover('Skills', 'message{m="a #b"} @se|lf'), undefined);
    });

    suite('completes', () => {
        /** Each item at the `|`, as the row that it leaves. */
        function rowsAt(key: string, rowWithCursor: string, trigger?: string): string[] {
            const { text, offset, fileType } = at(key, rowWithCursor);
            const items = completionsAt(text, offset, fileType, trigger, new NodeStore()) ?? [];
            const start = text.lastIndexOf('\n') + 5;
            return items.map(({ label, insertText = label, textEdit }) => {
                if (!textEdit) {
                    const word = text.substring(0, offset).split(/\W/).at(-1)!.length;
                    return (
                        text.substring(start, offset - word) + insertText + text.substring(offset)
                    );
                }
                const range = 'range' in textEdit ? textEdit.range : textEdit.replace;
                return (
                    text.substring(start, start - 4 + range.start.character) +
                    textEdit.newText +
                    text.substring(start - 4 + range.end.character)
                );
            });
        }

        test('as without its quotes, and what it writes stays in them', () => {
            for (const [key, row, trigger] of [
                ['Skills', '|', undefined],
                ['Skills', 'dam|', undefined],
                ['Skills', 'effect:par|', undefined],
                ['Skills', 'message{|}', '{'],
                ['Skills', 'message{m=a;|} @self', ';'],
                ['Skills', 'message{m=a} |', ' '],
                ['Skills', 'message{m=a} @|', '@'],
                ['Skills', 'message{m=a} @se|', undefined],
                ['Skills', 'damage{a=1;cause=|}', '='],
                ['Skills', 'damage{a=1;cause=FI|}', undefined],
                ['Skills', 'skill{s=[|]}', '['],
                ['Skills', 'message{m=<|}', '<'],
                ['Conditions', '|', undefined],
                ['Conditions', 'day |', ' '],
                ['Conditions', '( day |)', ' '],
            ] as const) {
                const plain = rowsAt(key, row, trigger);
                assert.ok(plain.length > 0, row);
                for (const quote of [`'`, `"`]) {
                    assert.deepStrictEqual(
                        rowsAt(key, quote + row + quote, trigger),
                        plain.map((left) => quote + left + quote),
                        quote + row
                    );
                }
            }
        });

        test('after a ` #`', () => {
            for (const [row, trigger] of [
                ['message{m="a #b";|}', ';'],
                ['message{m="a #b"} @|', '@'],
                ['message{m="a #b <|"}', '<'],
            ]) {
                const plain = rowsAt('Skills', row.replace('#', ''), trigger);
                assert.ok(plain.length > 0, row);
                assert.deepStrictEqual(
                    rowsAt('Skills', `'${row}'`, trigger),
                    plain.map((left) => `'${left.replace('a ', 'a #')}'`),
                    row
                );
                assert.deepStrictEqual(rowsAt('Skills', row, trigger), [], row);
            }
        });

        test("in a value in the `\\\"` or `''` of its quotes, or in the other kind", () => {
            for (const [quote, inner, said] of [
                [`"`, `\\"`, `"`],
                [`"`, `'`, `'`],
                [`'`, `''`, `'`],
                [`'`, `"`, `"`],
            ]) {
                const plain = rowsAt('Skills', `damage{cause=${said}FI|${said}}`);
                assert.ok(plain.length > 0, said);
                assert.deepStrictEqual(
                    rowsAt('Skills', `${quote}damage{cause=${inner}FI|${inner}}${quote}`),
                    plain.map((left) => quote + left.replaceAll(said, inner) + quote),
                    quote + inner
                );
            }
        });

        test("no value between the two `'` of a quote, or after a text with nothing in it", () => {
            for (const row of [
                `'damage{cause='|'FI''}'`,
                `'damage{cause='|'}'`,
                `damage{cause=''|}`,
                `damage{cause=''FI|}`,
                `damage{cause=""|}`,
            ]) {
                assert.deepStrictEqual(rowsAt('Skills', row), [], row);
            }
        });

        test('nothing outside its quotes', () => {
            for (const row of [`|'message{m=a}'`, `'message{m=a}'|`, `'message{m=a}' |`]) {
                assert.deepStrictEqual(rowsAt('Skills', row), [], row);
                assert.deepStrictEqual(rowsAt('Skills', row, ' '), [], row);
            }
        });

        test('after a second `;`, which the extension deletes', () => {
            const { text, offset, fileType } = at('Skills', `'message{m="a #b";;|}'`);
            const doubled = doubledSemicolonAt(text, offset, fileType, ';', new NodeStore());
            assert.strictEqual(doubled?.end.character, `  - 'message{m="a #b";;`.length);
        });
    });
});
