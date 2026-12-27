import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { nodeFileType } from '../nodeFileType';
import { shippedDatasets } from '../shippedDatasets';
import { publishedText } from '../testDatasets';
import { byPlugin, useDatasets } from '../useDatasets';
import {
    readMechanicDataset,
    readSchemaDataset,
} from '../../../src/core/datasets/customDatasetParser';
import { parsePublishedDatasets } from '../../../src/core/datasets/publishedDatasets';
import {
    type ExternalTool,
    type SpecialCharacterDataset,
    type ToolHook,
} from '../../../src/core/datasets/types/generated';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { readNodes } from '../../../src/core/mythicnodes/readNodes';
import { outgoingUrl } from '../../../src/core/outgoingUrls';
import { setSettings } from '../../../src/core/settings';
import { toolHookHoverText, toolHookLinksAt } from '../../../src/core/toolHooks';

const description = '';

/**
 * Items, whose `Display` and `Lore` are Texts, the `Lore` of the kind `lore`, `Sound` and `Sounds`
 * sounds, `Type` a material.
 */
const itemType = nodeFileType('item', {
    Display: { type: 'string', text: true, description },
    Lore: { type: 'list', text: true, textKind: 'lore', description },
    Sound: { type: 'enum', enum: 'sound', description },
    Sounds: { type: 'list', of: 'sound', description },
    Type: { type: 'enum', enum: 'material', description },
    Skills: { type: 'list', lines: 'mechanic', description },
});

/**
 * A Mechanic of these tests: `message` is a Text of the kind `chat`, `sound` a sound, `volume` a
 * number.
 */
const zzzMessage: Mechanic = {
    plugin: 'MythicMobs',
    class: 'ZzzMessage',
    name: ['zzzmessage', 'zzzm'],
    description,
    link: '',
    attributes: [
        {
            name: ['message', 'm', 'msg'],
            type: 'string',
            text: true,
            textKind: 'chat',
            description,
            default_value: '',
        },
        { name: ['sound', 's'], type: 'enum', enum: 'sound', description, default_value: null },
        { name: ['volume', 'v'], type: 'float', description, default_value: '1' },
        {
            name: ['material', 'mat'],
            type: 'enum',
            enum: 'material',
            description,
            default_value: null,
        },
    ],
};

/** A Tool hook that previews a Text, in a hover, with `mode=lore` and the value as `input`. */
const preview: ToolHook = {
    name: 'preview',
    form: 'hover',
    title: 'Open in Zzz Preview',
    shown: true,
    match: { text: true },
    query: { mode: { constant: 'lore' }, input: { value: true } },
};

/**
 * A Tool hook that previews a Text, in a hover, with a `mode` picked by its Text kind: `zchat` for
 * a `chat`, `zlore` for a `lore`, else `zother`.
 */
const previewByKind: ToolHook = {
    ...preview,
    query: {
        mode: { byTextKind: { chat: 'zchat', lore: 'zlore' }, otherwise: 'zother' },
        input: { value: true },
    },
};

/** A Tool hook that plays a sound, in a hover, with its volume. */
const play: ToolHook = {
    name: 'play',
    form: 'hover',
    title: 'Play',
    shown: true,
    match: { enum: 'Sound' },
    query: { sound: { value: true }, vol: { attribute: 'volume' } },
};

/** An External tool of these tests, with these Tool hooks. */
function tool(name: string, ...hooks: ToolHook[]): ExternalTool {
    return { name, author: 'Zzz', url: 'https://zzz.example/', description, hooks };
}

/** The tags that `outgoingUrl` adds to the URL of a Tool hook in a hover. */
const HOVER_TAGS =
    'utm_source=mythicscribe&utm_medium=referral&utm_campaign=tools&utm_content=hover';

/** The links of the Tool hooks on the value at the `|` of an item file, if it has any. */
function linksAt(textWithCursor: string, type = itemType) {
    const { text, offset } = splitCursor(textWithCursor);
    return toolHookLinksAt(text, offset, type, new NodeStore())?.links;
}

/** What a set of these tests holds besides its External tools. */
interface ToolsSet {
    /** Its Special characters: none if not given. */
    specialCharacters?: SpecialCharacterDataset;
    /** Its Mechanics besides `zzzmessage`. */
    mechanics?: Mechanic[];
}

/**
 * Puts in use a set of these External tools, with the shipped Object types, the mechanic
 * `zzzmessage` and these others, and these Special characters.
 */
function useTools(
    externalTools: ExternalTool[],
    { specialCharacters = {}, mechanics = [] }: ToolsSet = {}
): void {
    useDatasets(
        {
            externalTools,
            specialCharacters,
            objects: { mechanic: byPlugin([zzzMessage, ...mechanics]) },
        },
        { shipped: ['objectTypes'] }
    );
}

/** The URLs of the links at the `|`, none if there is no link. */
function urlsAt(textWithCursor: string, type = itemType): string[] {
    return linksAt(textWithCursor, type)?.map(({ url }) => url) ?? [];
}

suite('Tool hooks', () => {
    setup(() => useTools(shippedDatasets().externalTools));
    teardown(() => setSettings(defaultSettings()));
    suiteTeardown(() => useDatasets());

    suite('which values they match', () => {
        test('a Text Option matches a Tool hook of Texts, with its value in the URL', () => {
            useTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(linksAt('Sword:\n  Display: <green>Sw|ord\n'), [
                {
                    title: 'Open in Zzz Preview',
                    url: `https://zzz.example/?mode=lore&input=%3Cgreen%3ESword&${HOVER_TAGS}`,
                },
            ]);
        });

        test('a Text in quotes is sent without them', () => {
            useTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(urlsAt("Sword:\n  Display: '<gold>It''s a |sword'"), [
                `https://zzz.example/?mode=lore&input=%3Cgold%3EIt's%20a%20sword&${HOVER_TAGS}`,
            ]);
        });

        test('a list Option of Texts, such as a Lore, is sent as its rows joined with line breaks, from any row', () => {
            useTools([tool('Zzz Preview', preview)]);
            const lore = "Sword:\n  Lore:\n  - '<red>First'\n  - Second\n";
            const url = `https://zzz.example/?mode=lore&input=%3Cred%3EFirst%0ASecond&${HOVER_TAGS}`;

            assert.deepStrictEqual(urlsAt(lore.replace('First', 'Fi|rst')), [url]);
            assert.deepStrictEqual(urlsAt(lore.replace('Second', 'Sec|ond')), [url]);
        });

        test('the hover covers the row of the list that the cursor is on', () => {
            useTools([tool('Zzz Preview', preview)]);
            const { text, offset } = splitCursor('Sword:\n  Lore:\n  - First\n  - Sec|ond\n');

            const found = toolHookLinksAt(text, offset, itemType, new NodeStore());

            assert.strictEqual(text.substring(found!.start, found!.end), 'Second');
        });

        test('a list Option of Texts written in brackets is sent as its elements joined with line breaks, from any element', () => {
            useTools([tool('Zzz Preview', preview)]);
            const lore = "Sword:\n  Lore: ['<red>First, then', Second]\n";
            const url = `https://zzz.example/?mode=lore&input=%3Cred%3EFirst%2C%20then%0ASecond&${HOVER_TAGS}`;

            assert.deepStrictEqual(urlsAt(lore.replace('First', 'Fi|rst')), [url]);
            assert.deepStrictEqual(urlsAt(lore.replace('Second', 'Sec|ond')), [url]);
        });

        test('the hover covers the element in brackets that the cursor is on, quotes included', () => {
            useTools([tool('Zzz Preview', preview)]);
            const { text, offset } = splitCursor("Sword:\n  Lore: [First, 'Sec|ond']\n");

            const found = toolHookLinksAt(text, offset, itemType, new NodeStore());

            assert.strictEqual(text.substring(found!.start, found!.end), "'Second'");
        });

        test('an Option of the Enum of a Tool hook matches it, whatever the case of its name', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sound: entity.zombie.am|bient'), [
                `https://zzz.example/?sound=entity.zombie.ambient&${HOVER_TAGS}`,
            ]);
        });

        test('a list Option of the Enum matches, with each element on its row', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sounds:\n  - a.b\n  - c|.d'), [
                `https://zzz.example/?sound=a.b%0Ac.d&${HOVER_TAGS}`,
            ]);
        });

        test('a value whose Option or attribute takes another Enum gets no link', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.strictEqual(linksAt('Sword:\n  Type: DIAMOND_SW|ORD'), undefined);
            assert.strictEqual(linksAt('Sword:\n  Skills:\n  - zzzm{mat=STO|NE}'), undefined);
        });

        test('a Text gets no link with no Tool hook of Texts', () => {
            useTools([tool('Zzz Sounds', play), tool('Zzz Bare')]);

            assert.strictEqual(linksAt('Sword:\n  Display: <green>Sw|ord'), undefined);
        });

        test('a Tool hook of form mark gives no link in a hover', () => {
            useTools([tool('Zzz Preview', { ...preview, form: 'mark', scope: 'line' })]);

            assert.strictEqual(linksAt('Sword:\n  Display: <green>Sw|ord'), undefined);
        });

        test('the key of a Text Option gets no link', () => {
            useTools([tool('Zzz Preview', preview)]);

            assert.strictEqual(linksAt('Sword:\n  Disp|lay: <green>Sword'), undefined);
        });

        test('each matching Tool hook gives a link, in the order of the External tools and their Tool hooks', () => {
            useTools([
                tool('Zzz First', preview, { ...preview, name: 'again', title: 'Again' }),
                tool('Zzz Second', { ...preview, title: 'Second' }),
            ]);

            assert.deepStrictEqual(
                linksAt('Sword:\n  Display: Sw|ord')?.map(({ title }) => title),
                ['Open in Zzz Preview', 'Again', 'Second']
            );
        });

        test('a Text attribute on a Mechanic line matches by any of its Aliases, sent without its quotes', () => {
            useTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(
                urlsAt('Sword:\n  Skills:\n  - zzzm{msg="<green>Hi| there";v=2}'),
                [`https://zzz.example/?mode=lore&input=%3Cgreen%3EHi%20there&${HOVER_TAGS}`]
            );
            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzmessage{message=H|i}'), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test("a Text attribute of a mechanic in an inline skill's list matches", () => {
            useTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - skill{s=[ - zzzm{m=H|i} ]}'), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test('a value in a list that follows an inline comment matches, as the list is read of the text without comments', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(
                urlsAt(
                    'Sword:\n  Skills:\n  - zzzm{skills= # note\n      [ - zzzm{s=a.b|} ]\n    }\n'
                ),
                [`https://zzz.example/?sound=a.b&vol=1&${HOVER_TAGS}`]
            );
        });

        test("a value of a Custom dataset's attribute matches", () => {
            const [custom] = readMechanicDataset(
                [
                    {
                        class: 'ZzzCustom',
                        name: ['zzzcustom'],
                        description,
                        link: '',
                        attributes: [
                            { name: ['line'], text: true, description, default_value: '' },
                        ],
                    },
                ],
                'ZzzPlugin'
            );
            useTools([tool('Zzz Preview', preview)], { mechanics: [custom] });

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzcustom{line=H|i}'), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test("a value of a Custom dataset's Option matches", () => {
            useTools([tool('Zzz Preview', preview)]);
            const customType = nodeFileType(
                'item',
                readSchemaDataset({ Title: { type: 'string', text: true, description } })
            );

            assert.deepStrictEqual(urlsAt('Sword:\n  Title: H|i', customType), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });
    });

    test("a Custom dataset's attribute and Option give their Text kind, one the extension does not know kept as written", () => {
        const [custom] = readMechanicDataset(
            [
                {
                    class: 'ZzzKinds',
                    name: ['zzzkinds'],
                    description,
                    link: '',
                    attributes: [
                        {
                            name: ['line'],
                            text: true,
                            textKind: 'chat',
                            description,
                            default_value: '',
                        },
                    ],
                },
            ],
            'ZzzPlugin'
        );
        useTools(
            [
                tool('Zzz Preview', {
                    ...previewByKind,
                    query: {
                        mode: { byTextKind: { chat: 'zchat', zzzwhisper: 'zwhisper' } },
                        input: { value: true },
                    },
                }),
            ],
            { mechanics: [custom] }
        );
        const customType = nodeFileType(
            'item',
            readSchemaDataset({
                Whisper: { type: 'string', text: true, textKind: 'zzzwhisper', description },
                Skills: { type: 'list', lines: 'mechanic', description },
            })
        );

        assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzkinds{line=H|i}', customType), [
            `https://zzz.example/?mode=zchat&input=Hi&${HOVER_TAGS}`,
        ]);
        assert.deepStrictEqual(urlsAt('Sword:\n  Whisper: H|i', customType), [
            `https://zzz.example/?mode=zwhisper&input=Hi&${HOVER_TAGS}`,
        ]);
    });

    test("a Custom dataset's attribute or Option whose Text kind is not text cannot be read", () => {
        const mechanic = (textKind: unknown) => [
            {
                class: 'ZzzBadKind',
                name: ['zzzbadkind'],
                description,
                link: '',
                attributes: [
                    { name: ['line'], text: true, textKind, description, default_value: '' },
                ],
            },
        ];
        assert.throws(
            () => readMechanicDataset(mechanic(['chat']), 'ZzzPlugin'),
            /no textKind that is/
        );
        assert.doesNotThrow(() => readMechanicDataset(mechanic('zzzwhisper'), 'ZzzPlugin'));
        assert.throws(
            () =>
                readSchemaDataset({
                    Title: { type: 'string', text: true, textKind: 7, description },
                }),
            /no textKind that is/
        );
    });

    test("a Custom dataset's attribute or Option whose text is not true or false cannot be read", () => {
        const mechanic = (text: unknown) => [
            {
                class: 'ZzzBad',
                name: ['zzzbad'],
                description,
                link: '',
                attributes: [{ name: ['line'], text, description, default_value: '' }],
            },
        ];
        assert.throws(() => readMechanicDataset(mechanic('yes'), 'ZzzPlugin'), /no text that is/);
        assert.doesNotThrow(() => readMechanicDataset(mechanic(false), 'ZzzPlugin'));
        assert.throws(
            () => readSchemaDataset({ Title: { type: 'string', text: 1, description } }),
            /no text that is/
        );
    });

    suite('the URL', () => {
        test('an attribute parameter is another attribute of the same Mechanic line, by any of its names', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(
                urlsAt('Sword:\n  Skills:\n  - zzzm{s=entity.zombie.am|bient;v=0.5}'),
                [`https://zzz.example/?sound=entity.zombie.ambient&vol=0.5&${HOVER_TAGS}`]
            );
        });

        test('an attribute parameter written twice, in any case, has the last value, as in MythicMobs', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b;v=1;V=2;v=3}'), [
                `https://zzz.example/?sound=a.b&vol=3&${HOVER_TAGS}`,
            ]);
        });

        test('of an attribute parameter written by two Aliases, the one written first has the value, its last', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b;v=1;volume=2;v=3}'), [
                `https://zzz.example/?sound=a.b&vol=3&${HOVER_TAGS}`,
            ]);
            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b;volume=2;v=3}'), [
                `https://zzz.example/?sound=a.b&vol=2&${HOVER_TAGS}`,
            ]);
        });

        test('an attribute that the line does not write is its default value in the data', () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b}'), [
                `https://zzz.example/?sound=a.b&vol=1&${HOVER_TAGS}`,
            ]);
        });

        test("an attribute parameter is left out for an Option's value", () => {
            useTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sound: a|.b'), [
                `https://zzz.example/?sound=a.b&${HOVER_TAGS}`,
            ]);
        });

        test("a parameter by Text kind is the text of the value's kind: a message's on a Mechanic line, a Lore's", () => {
            useTools([tool('Zzz Preview', previewByKind)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{m=H|i}'), [
                `https://zzz.example/?mode=zchat&input=Hi&${HOVER_TAGS}`,
            ]);
            assert.deepStrictEqual(urlsAt('Sword:\n  Lore:\n  - H|i'), [
                `https://zzz.example/?mode=zlore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test('a Text of no kind, or of a kind that the map does not name, gets its otherwise', () => {
            useTools([tool('Zzz Preview', previewByKind)]);
            const titleType = nodeFileType('item', {
                Title: { type: 'string', text: true, textKind: 'title', description },
            });

            assert.deepStrictEqual(urlsAt('Sword:\n  Display: H|i'), [
                `https://zzz.example/?mode=zother&input=Hi&${HOVER_TAGS}`,
            ]);
            assert.deepStrictEqual(urlsAt('Sword:\n  Title: H|i', titleType), [
                `https://zzz.example/?mode=zother&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test('a value matched by its Enum has no kind: it gets the otherwise', () => {
            useTools([
                tool('Zzz Sounds', { ...play, query: { ...play.query, ...previewByKind.query } }),
            ]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b;v=2}'), [
                `https://zzz.example/?sound=a.b&vol=2&mode=zother&input=a.b&${HOVER_TAGS}`,
            ]);
        });

        test('a parameter by Text kind with no otherwise is left out for a value of no kind the map names', () => {
            useTools([
                tool('Zzz Preview', {
                    ...preview,
                    query: { mode: { byTextKind: { lore: 'zlore' } }, input: { value: true } },
                }),
            ]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Display: H|i'), [
                `https://zzz.example/?input=Hi&${HOVER_TAGS}`,
            ]);
            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{m=H|i}'), [
                `https://zzz.example/?input=Hi&${HOVER_TAGS}`,
            ]);
            assert.deepStrictEqual(urlsAt('Sword:\n  Lore:\n  - H|i'), [
                `https://zzz.example/?mode=zlore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test('the parameters of the anchor make it, after the query and its tags', () => {
            useTools([
                {
                    ...tool('Zzz Anchor'),
                    url: 'https://zzz.example/app?theme=dark#top',
                    hooks: [
                        {
                            ...preview,
                            query: { mode: { constant: 'lore' } },
                            anchor: { input: { value: true }, lang: { constant: 'en' } },
                        },
                    ],
                },
            ]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Display: <b>A & |B'), [
                `https://zzz.example/app?theme=dark&mode=lore&${HOVER_TAGS}#?input=%3Cb%3EA%20%26%20B&lang=en`,
            ]);
        });

        suite('Special characters', () => {
            /** The Special characters of these tests: `<^zdot2>` gives another tag. */
            const zzzCharacters = {
                '<&zco>': ':',
                '<&zsq>': "'",
                '<&zlt>': '<',
                '<^zdot2>': '<^zdot>',
            };
            /** Puts in use these External tools, with these Special characters. */
            const useZzzTools = (
                tools: ExternalTool[],
                specialCharacters: SpecialCharacterDataset = zzzCharacters
            ) => useTools(tools, { specialCharacters });

            test('a value is sent with its Special character turned back into its character', () => {
                useZzzTools([tool('Zzz Preview', preview)]);

                assert.deepStrictEqual(urlsAt('Sword:\n  Display: Hello<&zco> wo|rld'), [
                    `https://zzz.example/?mode=lore&input=Hello%3A%20world&${HOVER_TAGS}`,
                ]);
            });

            /** The `input` that the link at the `|` of an item file sends. */
            function inputAt(textWithCursor: string): string | null {
                const [url] = urlsAt(textWithCursor);
                return new URL(url).searchParams.get('input');
            }

            test('each Special character of the data is turned back into its character', () => {
                useZzzTools([tool('Zzz Preview', preview)], shippedDatasets().specialCharacters);
                const specialCharacters = Object.entries(shippedDatasets().specialCharacters);
                assert.ok(
                    specialCharacters.length > 0,
                    'the shipped Datasets have Special characters'
                );

                for (const [tag, character] of specialCharacters) {
                    assert.strictEqual(
                        inputAt(`Sword:\n  Display: Zz|z${tag}zzz`),
                        `Zzz${character}zzz`,
                        tag
                    );
                }
            });

            test('two Special characters in one value are both turned back, in one pass: what a tag gives is not read again', () => {
                useZzzTools([tool('Zzz Preview', preview)]);

                assert.strictEqual(
                    inputAt('Sword:\n  Display: It<&zsq>s a <^zdot2> o|r <&zlt>&zco>'),
                    "It's a <^zdot> or <&zco>"
                );
            });

            test('a value with no Special character is sent as written, a tag that none has too', () => {
                useZzzTools([tool('Zzz Preview', preview)]);

                assert.strictEqual(
                    inputAt('Sword:\n  Display: <green>Sw|ord <&zzz>'),
                    '<green>Sword <&zzz>'
                );
            });

            test('with no Special characters in the Datasets, a value is sent as written', () => {
                useZzzTools(
                    [tool('Zzz Preview', preview)],
                    parsePublishedDatasets(publishedText({})).datasets.specialCharacters
                );

                assert.strictEqual(
                    inputAt('Sword:\n  Display: Hello<&zco> wo|rld'),
                    'Hello<&zco> world'
                );
            });

            test('an attribute or a constant parameter is sent as it is', () => {
                useZzzTools([
                    tool('Zzz Preview', {
                        ...preview,
                        query: {
                            input: { value: true },
                            sound: { attribute: 'sound' },
                            mode: { constant: 'a<&zco>b' },
                        },
                    }),
                ]);

                const [url] = urlsAt('Sword:\n  Skills:\n  - zzzm{m=x<&zco>|y;s=a<&zco>b}');
                const query = new URL(url).searchParams;

                assert.deepStrictEqual(
                    [query.get('input'), query.get('sound'), query.get('mode')],
                    ['x:y', 'a<&zco>b', 'a<&zco>b']
                );
            });
        });

        test('the hover writes each link on its own row, its title escaped', () => {
            assert.strictEqual(
                toolHookHoverText([
                    { title: 'Open in [Zzz]', url: 'https://zzz.example/?a=(b)' },
                    { title: 'Play *it*', url: 'https://zzz.example/' },
                ]),
                '[Open in \\[Zzz\\]](https://zzz.example/?a=(b))\n\n[Play \\*it\\*](https://zzz.example/)'
            );
        });
    });

    suite('Marks', () => {
        /** A Tool hook that plays a sound, in a Mark on each row, with its volume. */
        const playOnRows: ToolHook = { ...play, form: 'mark', scope: 'line', title: 'Play here' };

        /** The Marks of Tool hooks in an item file: their row, title and the URL they open. */
        function marksOf(text: string, type = itemType) {
            return readNodes(text, type, 'untitled:marks.yml', new NodeStore())
                .marks.filter((mark) => mark.kind === 'toolHook')
                .map(({ range, command }) => ({
                    row: range.start.line,
                    title: command?.title,
                    url: outgoingUrl(...(command?.arguments as Parameters<typeof outgoingUrl>)),
                }));
        }

        /** The tags that `outgoingUrl` adds to the URL of a Tool hook in a Mark. */
        const MARK_TAGS =
            'utm_source=mythicscribe&utm_medium=referral&utm_campaign=tools&utm_content=mark';

        test('a Tool hook of scope line marks each row with a value it matches, with its title', () => {
            useTools([tool('Zzz Sounds', playOnRows)]);
            const text = 'Sword:\n  Sound: a.b\n  Skills:\n  - zzzm{s=c.d;v=2}\n  - zzzm{m=Hi}\n';

            assert.deepStrictEqual(marksOf(text), [
                { row: 1, title: 'Play here', url: `https://zzz.example/?sound=a.b&${MARK_TAGS}` },
                {
                    row: 3,
                    title: 'Play here',
                    url: `https://zzz.example/?sound=c.d&vol=2&${MARK_TAGS}`,
                },
            ]);
        });

        test('a row with two values it matches has one Mark, of the first', () => {
            useTools([tool('Zzz Sounds', playOnRows)]);

            assert.deepStrictEqual(marksOf('Sword:\n  Skills:\n  - zzzm{s=a.b;s=c.d}\n'), [
                {
                    row: 2,
                    title: 'Play here',
                    url: `https://zzz.example/?sound=a.b&vol=1&${MARK_TAGS}`,
                },
            ]);
        });

        test('a value in a list that follows an inline comment has a Mark', () => {
            useTools([tool('Zzz Sounds', playOnRows)]);
            const text =
                'Sword:\n  Skills:\n  - zzzm{skills= # note\n      [ - zzzm{s=a.b} ]\n    }\n';

            assert.deepStrictEqual(marksOf(text), [
                {
                    row: 3,
                    title: 'Play here',
                    url: `https://zzz.example/?sound=a.b&vol=1&${MARK_TAGS}`,
                },
            ]);
        });

        test('a Tool hook of scope node marks the name of each Node with a match, numbering the matches from 0', () => {
            useTools([
                tool('Zzz Sounds', {
                    ...play,
                    form: 'mark',
                    scope: 'node',
                    title: 'Play them all',
                    query: {
                        's{i}': { value: true },
                        'v{i}': { attribute: 'volume' },
                        mode: { constant: 'all' },
                    },
                }),
            ]);
            const text = [
                'Sword:',
                '  Sound: a.b',
                '  Skills:',
                '  - zzzm{s=c.d;v=2}',
                'Shield:',
                '  Type: STONE',
                'Bow:',
                '  Sounds:',
                '  - e.f',
                '',
            ].join('\n');

            assert.deepStrictEqual(marksOf(text), [
                {
                    row: 0,
                    title: 'Play them all',
                    url: `https://zzz.example/?s0=a.b&mode=all&s1=c.d&v1=2&${MARK_TAGS}`,
                },
                {
                    row: 6,
                    title: 'Play them all',
                    url: `https://zzz.example/?s0=e.f&mode=all&${MARK_TAGS}`,
                },
            ]);
        });

        test('in a Mark of scope node, each match gives the parameter by Text kind of its own kind', () => {
            useTools([
                tool('Zzz Preview', {
                    ...preview,
                    form: 'mark',
                    scope: 'node',
                    query: {
                        'mode{i}': previewByKind.query!.mode,
                        'input{i}': { value: true },
                    },
                }),
            ]);
            const text = 'Sword:\n  Lore:\n  - A\n  Display: B\n  Skills:\n  - zzzm{m=C}\n';

            assert.deepStrictEqual(
                marksOf(text).map(({ url }) => url),
                [
                    'https://zzz.example/?mode0=zlore&input0=A&mode1=zother&input1=B' +
                        `&mode2=zchat&input2=C&${MARK_TAGS}`,
                ]
            );
        });

        test('MythicScribe.toolHooks turns a Mark off, and on again, with no new reading', () => {
            const toolHooks: Record<string, boolean> = {};
            setSettings(defaultSettings({ toolHookShown: (key) => toolHooks[key] }));
            useTools([
                tool('Zzz Sounds', playOnRows, { ...playOnRows, name: 'hidden', shown: false }),
            ]);
            const store = new NodeStore();
            const uri = 'untitled:shown.yml';
            store.replaceDocument(uri, itemType, 'Sword:\n  Sound: a.b\n');
            const shown = () =>
                store
                    .shownMarksOf(uri)
                    .map((mark) => mark.kind === 'toolHook' && mark.toolHook.key);

            assert.deepStrictEqual(shown(), ['Zzz Sounds.play']);

            toolHooks['Zzz Sounds.play'] = false;
            toolHooks['Zzz Sounds.hidden'] = true;
            assert.deepStrictEqual(shown(), ['Zzz Sounds.hidden']);

            delete toolHooks['Zzz Sounds.play'];
            assert.deepStrictEqual(shown(), ['Zzz Sounds.play', 'Zzz Sounds.hidden']);
        });

        test('typing on a row whose value a Mark opens drops the Mark until the next reading', () => {
            useTools([
                tool('Zzz Sounds', playOnRows, { ...playOnRows, name: 'all', scope: 'node' }),
            ]);
            const store = new NodeStore();
            const uri = 'untitled:typed.yml';
            store.replaceDocument(uri, itemType, 'Sword:\n  Sound: a.b\n  Display: Hi\n');
            const marks = () =>
                store.marksOf(uri).map((mark) => mark.kind === 'toolHook' && mark.toolHook.key);
            const typedOn = (line: number) => [
                {
                    range: { start: { line, character: 9 }, end: { line, character: 9 } },
                    text: 'x',
                },
            ];

            store.edited(uri, typedOn(2));
            assert.deepStrictEqual(marks(), ['Zzz Sounds.all', 'Zzz Sounds.play']);

            store.edited(uri, typedOn(1));
            assert.deepStrictEqual(marks(), []);
        });

        test("a line break among the values of a Mark of scope node, below the Node's name, drops the Mark; one below its values keeps it", () => {
            useTools([tool('Zzz Sounds', { ...playOnRows, scope: 'node' })]);
            const store = new NodeStore();
            const uri = 'untitled:broken.yml';
            store.replaceDocument(
                uri,
                itemType,
                'Sword:\n  Sound: a.b\n  Skills:\n  - zzzm{s=c.d}\n  Display: Hi\n'
            );
            const marks = () =>
                store.marksOf(uri).filter((mark) => mark.kind === 'toolHook').length;
            const lineBreakAt = (line: number) => [
                {
                    range: { start: { line, character: 2 }, end: { line, character: 2 } },
                    text: '\n',
                },
            ];

            store.edited(uri, lineBreakAt(4));
            assert.strictEqual(marks(), 1);

            store.edited(uri, lineBreakAt(2));
            assert.strictEqual(marks(), 0);
        });
    });

    suite('the setting MythicScribe.toolHooks', () => {
        /** Settings whose `MythicScribe.toolHooks` is this. */
        function withToolHooks(toolHooks: Record<string, boolean>) {
            setSettings(defaultSettings({ toolHookShown: (key) => toolHooks[key] }));
        }

        test('a Tool hook that it does not name is shown as its Dataset says', () => {
            withToolHooks({ 'Zzz Other.preview': false });
            useTools([
                tool('Zzz Shown', preview),
                tool('Zzz Hidden', { ...preview, shown: false }),
            ]);

            assert.deepStrictEqual(
                linksAt('Sword:\n  Display: Sw|ord')?.map(({ title }) => title),
                ['Open in Zzz Preview']
            );
        });

        test('false turns off a Tool hook that its Dataset shows', () => {
            withToolHooks({ 'Zzz Preview.preview': false });
            useTools([tool('Zzz Preview', preview)]);

            assert.strictEqual(linksAt('Sword:\n  Display: Sw|ord'), undefined);
        });

        test('true turns on a Tool hook that its Dataset does not show', () => {
            withToolHooks({ 'Zzz Preview.preview': true });
            useTools([tool('Zzz Preview', { ...preview, shown: false })]);

            assert.strictEqual(linksAt('Sword:\n  Display: Sw|ord')?.length, 1);
        });
    });
});
