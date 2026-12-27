import * as assert from 'assert';

import { type CompletionItem, MarkupKind } from 'vscode-languageserver-types';

import { rowAfter } from '../rowAfter';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { DESCRIPTION_WITH_LINKS, taggedFor } from '../linksInDescriptions';
import { listing, useDatasets } from '../useDatasets';
import { completionsAt } from '../../../src/core/completions';
import { ObjectTypes } from '../../../src/core/datasets/objectTypes';
import { convertSchema } from '../../../src/core/datasets/schemaConversion';
import type { EnumDatasetValue } from '../../../src/core/datasets/types/Enum';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import type { FileTypeInfo } from '../../../src/core/fileType';
import type { Schema } from '../../../src/core/objectInfos';
import { setSettings } from '../../../src/core/settings';

/** An item as the user sees it. */
interface Shown {
    label: string;
    /** The label, when the item gives no text. */
    insertText: string;
    /** The command it runs once inserted. */
    command?: string;
}

const AGAIN = 'editor.action.triggerSuggest';

/** An item that runs no command. */
function plain(label: string, insertText = label): Shown {
    return { label, insertText };
}

/** An item that asks for completions again once inserted. */
function again(label: string, insertText = label): Shown {
    return { label, insertText, command: AGAIN };
}

function shown(item: CompletionItem): Shown {
    const result: Shown = {
        label: item.label,
        insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
    };
    if (item.command) {
        result.command = item.command.command;
    }
    return result;
}

function byLabel(a: Shown, b: Shown): number {
    const key = (shown: Shown) => `${shown.label}\u0000${shown.insertText}`;
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

function schemaOf(
    data: SchemaDataset,
    getEnum: (name: string) => Map<string, EnumDatasetValue> | undefined = () => undefined
): Schema {
    return convertSchema('mob', data, {
        getSchema: () => ({}),
        getEnum,
        objectTypes: new ObjectTypes({}),
    });
}

/** The items at the `|` of the text of a file of the Schema, with an indent of 2. */
function itemsAt(
    textWithCursor: string,
    schema: Schema,
    trigger?: string
): CompletionItem[] | undefined {
    const { text, offset } = splitCursor(textWithCursor);
    const fileType: FileTypeInfo = {
        key: 'mob',
        schema,
        lineKeys: () => [],
        triggerTypes: new Map(),
    };
    return completionsAt(text, offset, fileType, trigger, new NodeStore(), { indent: 2 });
}

function offered(textWithCursor: string, schema: Schema, trigger?: string): Shown[] {
    return (itemsAt(textWithCursor, schema, trigger) ?? []).map(shown).sort(byLabel);
}

function assertOffered(
    textWithCursor: string,
    schema: Schema,
    expected: Shown[],
    trigger?: string
): void {
    assert.deepStrictEqual(offered(textWithCursor, schema, trigger), [...expected].sort(byLabel));
}

const COLOR = 'schemacompletionscolor';

/** An option of each type that a Schema can have, and a list of mechanic lines. */
const mobSchema = schemaOf({
    Flag: { type: 'boolean', description: '' },
    Name: { type: 'string', description: '' },
    Mode: { type: 'enum', values: ['FAST', 'SLOW'], description: '' },
    Health: { type: 'integer', description: '' },
    Speed: { type: 'float', description: '' },
    Offset: { type: 'vector', description: '' },
    Tint: { type: 'rgb', description: '' },
    Color: { type: 'enum', enum: COLOR, description: '' },
    Colors: { type: 'csv', of: COLOR, description: '' },
    Tags: { type: 'list', of: COLOR, description: '' },
    Choices: { type: 'list', of: COLOR, values: ['1', '2'], description: '' },
    Words: { type: 'list', values: ['up', 'down'], description: '' },
    Options: {
        type: 'section',
        description: '',
        keys: {
            Inner: { type: 'string', description: '' },
            Deep: { type: 'section', description: '', keys: {} },
        },
    },
    Variables: { type: 'map', description: '' },
    Entry: {
        type: 'tuple',
        description: '',
        parts: [
            { type: 'enum', enum: COLOR, description: '' },
            { type: 'boolean', description: '' },
        ],
    },
    Drops: {
        type: 'sections',
        description: '',
        keys: {
            Item: { type: 'string', description: '' },
            Amount: { type: 'integer', description: '' },
        },
    },
    Skills: { type: 'list', lines: 'mechanic', description: '' },
});

const COLORS = [plain('BLUE'), plain('RED')];
const BOOLEANS = [plain('false'), plain('true')];

/** Under a Node of a mob file. */
const mob = (rows: string) => `Pinned:\n${rows}`;

// What can be written under an Option, through `completionsAt`: plain text, no editor.
suite('Schema completions', () => {
    // A set without Wiki sources, so that the wiki links of descriptions keep their site.
    suiteSetup(() => {
        setSettings(defaultSettings());
        useDatasets({ enums: { [COLOR]: listing('RED', 'BLUE') } });
    });
    suiteTeardown(() => useDatasets());

    suite('on a new row', () => {
        const OPTIONS = [
            again('Choices', 'Choices:\n- $0'),
            again('Color', 'Color: $0'),
            again('Colors', 'Colors: $0'),
            again('Drops', 'Drops:\n- $0'),
            again('Entry', 'Entry: $0'),
            again('Flag', 'Flag: $0'),
            again('Health', 'Health: $0'),
            again('Mode', 'Mode: $0'),
            again('Name', 'Name: $0'),
            again('Offset', 'Offset: $0'),
            again('Options', 'Options:\n  $0'),
            again('Skills', 'Skills:\n- $0'),
            again('Speed', 'Speed: $0'),
            again('Tags', 'Tags:\n- $0'),
            again('Tint', 'Tint: $0'),
            again('Variables', 'Variables:\n  $1: $2$0'),
            again('Words', 'Words:\n- $0'),
        ];

        test('below a Node, each option of its Schema, when asked or after a line break', () => {
            assertOffered(mob('  |'), mobSchema, OPTIONS);
            assertOffered(mob('  |'), mobSchema, OPTIONS, '\n');
        });

        test('at the start of the row, each option, indented to the Node', () => {
            assertOffered(
                mob('|'),
                mobSchema,
                OPTIONS.map(({ label, insertText, command }) => ({
                    label,
                    insertText: `  ${insertText.replaceAll('\n', '\n  ')}`,
                    command,
                }))
            );
        });

        test('after another typed character, nothing', () => {
            assert.strictEqual(itemsAt(mob('  |'), mobSchema, ' '), undefined);
        });

        test('below the key of a list, a dash', () => {
            assertOffered(mob('  Skills:\n  |'), mobSchema, [again('-', '- $0')]);
            assertOffered(mob('  Skills:\n    |'), mobSchema, [again('-', '- $0')]);
            assertOffered(mob('  Drops:\n  |'), mobSchema, [again('-', '- $0')]);
        });

        test('after the rows of a section or a map, each option in the column of its key', () => {
            assertOffered(mob('  Options:\n    Inner: x\n  |'), mobSchema, OPTIONS, '\n');
            assertOffered(mob('  Variables:\n    duration: int/100\n  |'), mobSchema, OPTIONS);
            assertOffered(mob('  Options:\n    Inner: x\n|'), mobSchema, []);
        });

        test('after a list in the column of its key, a dash and each option', () => {
            const DASH = again('-', '- $0');
            assertOffered(mob('  Skills:\n  - a\n  |'), mobSchema, [DASH, ...OPTIONS]);
            assertOffered(mob('  Skills:\n    - a\n    |'), mobSchema, [DASH]);
            assertOffered(mob('  Skills:\n    - a\n  |'), mobSchema, OPTIONS);
        });

        test('below a section, its options; below one with none, nothing', () => {
            assertOffered(mob('  Options:\n    |'), mobSchema, [
                again('Deep', 'Deep:\n  $0'),
                again('Inner', 'Inner: $0'),
            ]);
            assertOffered(mob('  Options:\n    Deep:\n      |'), mobSchema, []);
        });

        test('below a map, a new key', () => {
            assertOffered(mob('  Variables:\n    |'), mobSchema, [again('New Key', '$1: $2')]);
        });

        test('an option shows its default, in Markdown, and one with none shows none', () => {
            const schema = schemaOf({
                Interval: { type: 'integer', description: 'How often', default: '`20`' },
                Mode: { type: 'string', description: 'How' },
            });
            const items = itemsAt('a:\n  |', schema) ?? [];
            const documentation = (label: string) =>
                items.find((item) => item.label === label)?.documentation;
            assert.deepStrictEqual(documentation('Interval'), {
                kind: MarkupKind.Markdown,
                value: 'Default `20`',
            });
            assert.ok(items.some((item) => item.label === 'Mode'));
            assert.strictEqual(documentation('Mode'), undefined);
        });

        // The detail is plain text, with no link to click: it stays as the data writes it.
        test("an option's default tags its links for the completion; its plain-text detail does not", () => {
            const schema = schemaOf({
                Material: {
                    type: 'string',
                    description: DESCRIPTION_WITH_LINKS,
                    default: DESCRIPTION_WITH_LINKS,
                },
            });
            const [material] = itemsAt('a:\n  |', schema) ?? [];
            assert.strictEqual(material.detail, DESCRIPTION_WITH_LINKS);
            assert.deepStrictEqual(material.documentation, {
                kind: MarkupKind.Markdown,
                value: `Default ${taggedFor('completion')}`,
            });
        });

        test('an option, not its Aliases', () => {
            const schema = schemaOf({
                Armor: { type: 'section', description: '', aliases: ['Armour'], keys: {} },
                Skills: { type: 'list', description: '', lines: 'mechanic', aliases: ['Skill'] },
            });
            assert.deepStrictEqual(
                offered('a:\n  |', schema).map(({ label }) => label),
                ['Armor', 'Skills']
            );
        });

        test('for a name that the user chooses, its display, or each name of its Enum', () => {
            const chosen = schemaOf({ '<name>': { type: 'string', description: '' } });
            assertOffered('a:\n  |', chosen, [plain('New Key', '$1:')]);
            const named = schemaOf(
                { '<name>': { type: 'string', description: '', names: 'slots' } },
                () => new Map([['HEAD', { description: 'On the head' }]])
            );
            const items = itemsAt('a:\n  |', named) ?? [];
            assert.deepStrictEqual(items.map(shown), [again('HEAD', 'HEAD: $0')]);
            assert.strictEqual(items[0].detail, 'On the head');
        });
    });

    suite('after a key or a dash, when asked', () => {
        test('in a comment, or after a typed character, nothing', () => {
            assertOffered(mob('  # Flag: |'), mobSchema, []);
            assert.strictEqual(itemsAt(mob('  Flag: |'), mobSchema, ' '), undefined);
        });

        test('after a boolean, true and false', () => {
            assertOffered(mob('  Flag: |'), mobSchema, BOOLEANS);
        });

        test('after an option with listed values, the values, in their order', () => {
            const items = itemsAt(mob('  Mode: |'), mobSchema) ?? [];
            assert.deepStrictEqual(items.map(shown), [plain('FAST'), plain('SLOW')]);
            assert.deepStrictEqual(
                items.map(({ sortText }) => sortText),
                ['0000', '0001']
            );
        });

        for (const key of ['Name', 'Health', 'Speed', 'Offset', 'Tint', 'Options', 'Variables']) {
            test(`after ${key}, nothing`, () => {
                assertOffered(mob(`  ${key}: |`), mobSchema, []);
            });
        }

        test('after an Enum, its values', () => {
            assertOffered(mob('  Color: |'), mobSchema, COLORS);
        });

        test('in a csv, the values not written yet', () => {
            assertOffered(mob('  Colors: RED,|'), mobSchema, [plain('BLUE')]);
            assertOffered(mob('  Colors: red, |'), mobSchema, [plain('BLUE')]);
        });

        test('in a list of an Enum, its values, after a space that it adds if missing', () => {
            assertOffered(mob('  Tags:\n  - |'), mobSchema, COLORS);
            assertOffered(mob('  Tags:\n  -|'), mobSchema, [
                plain('BLUE', ' BLUE'),
                plain('RED', ' RED'),
            ]);
        });

        test('in a list of an Enum, nothing once the element has a value', () => {
            assertOffered(mob('  Tags:\n  - RED |'), mobSchema, []);
        });

        test('after an option of true and false, both, true first', () => {
            assertOffered(mob('  Flag: |'), mobSchema, BOOLEANS);
            const bySortText = (itemsAt(mob('  Flag: |'), mobSchema) ?? []).sort((a, b) =>
                (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label)
            );
            assert.deepStrictEqual(
                bySortText.map(({ label }) => label),
                ['true', 'false']
            );
        });

        test('in a list of an Enum with listed values, each value, then the listed ones', () => {
            assertOffered(mob('  Choices:\n  - |'), mobSchema, [
                again('BLUE', 'BLUE '),
                again('RED', 'RED '),
            ]);
            assertOffered(mob('  Choices:\n  -|'), mobSchema, [
                again('BLUE', ' BLUE '),
                again('RED', ' RED '),
            ]);
            assertOffered(mob('  Choices:\n  - RED |'), mobSchema, [plain('1'), plain('2')]);
            assertOffered(mob('  Choices:\n  - RED 1 |'), mobSchema, []);
            assertOffered(mob('  Choices:\n  - RED| 1'), mobSchema, []);
        });

        // VS Code keeps offering the values of a `${1|a,b|}`, and nothing else, once the item that
        // wrote it is undone.
        test('no item writes a choice snippet', () => {
            for (const rows of [
                '  |',
                '  Options:\n    |',
                '  Choices:\n  - |',
                '  Drops:\n  - |',
            ]) {
                const choices = offered(mob(rows), mobSchema).filter(({ insertText }) =>
                    /\$\{\d+\|/.test(insertText)
                );
                assert.deepStrictEqual(choices, [], rows);
            }
        });

        test('in a list of listed values, the values', () => {
            assertOffered(mob('  Words:\n  -|'), mobSchema, [
                plain('down', ' down'),
                plain('up', ' up'),
            ]);
        });

        test('after the dash of a list of sections, the options of a section', () => {
            assertOffered(mob('  Drops:\n  - |'), mobSchema, [
                again('Amount', 'Amount: $0'),
                again('Item', 'Item: $0'),
            ]);
        });

        test('in a tuple, the values of each part, with a space before the next', () => {
            assertOffered(mob('  Entry: |'), mobSchema, [
                again('BLUE', 'BLUE '),
                again('RED', 'RED '),
            ]);
            assertOffered(mob('  Entry: RED |'), mobSchema, BOOLEANS);
            assertOffered(mob('  Entry: RED true |'), mobSchema, []);
        });

        test('in a tuple, a group in braces is not a part', () => {
            assertOffered(mob('  Entry: RED{a=1 b=2} |'), mobSchema, BOOLEANS);
        });

        test('on a list of mechanic lines, nothing', () => {
            assertOffered(mob('  Skills:\n  - |'), mobSchema, []);
        });

        suite('over what is written of the value', () => {
            const PREFIXED = 'schemacompletionsprefixed';
            const schema = schemaOf({
                Value: { type: 'enum', enum: PREFIXED, description: '' },
                Values: { type: 'csv', of: PREFIXED, description: '' },
                List: { type: 'list', of: PREFIXED, description: '' },
                Pairs: { type: 'list', of: PREFIXED, values: ['1', '2'], description: '' },
                Tuple: {
                    type: 'tuple',
                    description: '',
                    parts: [
                        { type: 'enum', enum: PREFIXED, description: '' },
                        { type: 'enum', enum: PREFIXED, description: '' },
                    ],
                },
            });
            setup(() =>
                useDatasets({
                    enums: {
                        [COLOR]: listing('RED', 'BLUE'),
                        [PREFIXED]: {
                            parts: [
                                { source: 'values', values: ['HEALTH'], prefix: 'stat.' },
                                { source: 'values', values: ['sharpness'], prefix: 'minecraft:' },
                                { source: 'values', values: ['PLAIN'] },
                            ],
                        },
                    },
                })
            );
            suiteTeardown(() => useDatasets({ enums: { [COLOR]: listing('RED', 'BLUE') } }));

            /** The row once the item of the label is taken, as an editor that inserts writes it. */
            const taken = (row: string, label: string) =>
                rowAfter(mob(row), itemsAt(mob(row), schema), label);

            const PLACES: [string, (value: string) => string][] = [
                ['after a key', (value) => `  Value: ${value}`],
                ['in a csv', (value) => `  Values: ${value}`],
                ['in a csv, after a comma', (value) => `  Values: other, ${value}`],
                ['in a list', (value) => `  List:\n  - ${value}`],
                ['in the first value of a pair', (value) => `  Pairs:\n  - ${value}`],
                ['in the first part of a tuple', (value) => `  Tuple: ${value}`],
                ['in the next part of a tuple', (value) => `  Tuple: PLAIN ${value}`],
            ];
            for (const [where, row] of PLACES) {
                const last = (value: string) => row(value).split('\n').at(-1)!;

                test(`${where}, a value takes the place of its prefix`, () => {
                    for (const written of ['', 'stat.', 'stat.he']) {
                        assert.strictEqual(
                            taken(row(`${written}|`), 'stat.HEALTH').trimEnd(),
                            last('stat.HEALTH')
                        );
                    }
                    assert.strictEqual(
                        taken(row('minecraft:sh|'), 'minecraft:sharpness').trimEnd(),
                        last('minecraft:sharpness')
                    );
                });

                test(`${where}, a value with no prefix takes the place of its start`, () => {
                    assert.strictEqual(taken(row('PL|'), 'PLAIN').trimEnd(), last('PLAIN'));
                });
            }

            test('after a prefix that no value has, a value leaves the prefix', () => {
                for (const [, row] of PLACES) {
                    const last = (value: string) => row(value).split('\n').at(-1)!;
                    for (const prefix of ['mythic:', 'some.other:', 'mythic:other.']) {
                        assert.strictEqual(
                            taken(row(`${prefix}pl|`), 'PLAIN').trimEnd(),
                            last(`${prefix}PLAIN`)
                        );
                    }
                }
            });

            test('after such a prefix and one that a value has, a value takes the place of its own', () => {
                assert.strictEqual(
                    taken('  Value: mythic:stat.he|', 'stat.HEALTH'),
                    '  Value: mythic:stat.HEALTH'
                );
            });

            test('a prefix in other capital letters is that of the value', () => {
                assert.strictEqual(
                    taken('  Value: STAT.he|', 'stat.HEALTH'),
                    '  Value: stat.HEALTH'
                );
            });

            test('before the value, in its key or before its dash, no value', () => {
                for (const row of [
                    '  Val|ue: PLAIN',
                    '  Value|: PLAIN',
                    '  Values|: PLAIN',
                    '  Tuple|: PLAIN',
                    '  List:\n  |- PLAIN',
                    '  List:\n  -|  PLAIN',
                ]) {
                    assertOffered(mob(row), schema, []);
                }
            });

            test('between a dash and the blanks that end its row, the values', () => {
                assert.strictEqual(taken('  List:\n  - |  ', 'PLAIN'), '  - PLAIN  ');
            });

            test('with a row below, a part of a tuple still writes the space before the next', () => {
                assert.strictEqual(
                    taken('  Tuple: PL|\n  Value: PLAIN', 'PLAIN'),
                    '  Tuple: PLAIN '
                );
            });

            test('before a next part of a tuple, a value writes no second space', () => {
                assert.strictEqual(
                    taken('  Tuple: PL| stat.HEALTH', 'PLAIN'),
                    '  Tuple: PLAIN stat.HEALTH'
                );
                const row = mob('  Tuple: PL|AN stat.HEALTH');
                assert.strictEqual(
                    rowAfter(row, itemsAt(row, schema), 'PLAIN', 'replace'),
                    '  Tuple: PLAIN stat.HEALTH'
                );
            });

            test('in quotes, the quotes stay', () => {
                for (const quote of ['"', "'"]) {
                    const inQuotes = (value: string) => `${quote}${value}${quote}`;
                    for (const place of ['  Value: ', '  Values: ', '  List:\n  - ']) {
                        assert.strictEqual(
                            taken(place + inQuotes('stat.he|'), 'stat.HEALTH'),
                            place.split('\n').at(-1) + inQuotes('stat.HEALTH')
                        );
                    }
                }
            });

            test('in the middle of a value, it is over the start, or over all where the editor replaces', () => {
                const row = mob('  Value: stat.HE|ALTH # why');
                const items = itemsAt(row, schema);
                assert.strictEqual(
                    rowAfter(row, items, 'stat.HEALTH'),
                    '  Value: stat.HEALTHALTH # why'
                );
                assert.strictEqual(
                    rowAfter(row, items, 'stat.HEALTH', 'replace'),
                    '  Value: stat.HEALTH # why'
                );
            });

            test('a value with blanks in it is over all of the value where the editor replaces', () => {
                useDatasets({ enums: { [PREFIXED]: listing('Old Zed', 'Skeleton King') } });
                const taken = (row: string) =>
                    rowAfter(mob(row), itemsAt(mob(row), schema), 'Skeleton King', 'replace');

                assert.strictEqual(
                    taken('  Value: Skel|eton Old # why'),
                    '  Value: Skeleton King # why'
                );
                assert.strictEqual(taken('  Value: "Skeleton O|ld"'), '  Value: "Skeleton King"');
                assert.strictEqual(
                    taken('  Values: A B, Skeleton |Old , C'),
                    '  Values: A B, Skeleton King , C'
                );
            });

            test('where a blank ends the value, no value with blanks in it is offered', () => {
                useDatasets({ enums: { [PREFIXED]: listing('Zed', 'Skeleton King') } });
                for (const row of ['  Tuple: |', '  Tuple: Zed |', '  Pairs:\n  - |']) {
                    const labels = itemsAt(mob(row), schema)?.map(({ label }) => label);
                    assert.deepStrictEqual(labels, ['Zed'], row);
                }
            });

            test('in a quoted csv, the values not written yet', () => {
                const labels = itemsAt(mob('  Values: "PLAIN,|"'), schema)?.map(
                    ({ label }) => label
                );
                assert.deepStrictEqual(labels, ['stat.HEALTH', 'minecraft:sharpness']);
            });
        });
    });
});
