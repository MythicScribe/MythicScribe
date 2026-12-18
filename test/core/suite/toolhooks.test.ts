import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { nodeFileType } from '../nodeFileType';
import { shippedDatasets, useShippedObjectTypes } from '../shippedDatasets';
import { publishedText } from '../testDatasets';
import {
    readMechanicDataset,
    readSchemaDataset,
} from '../../../src/core/datasets/customDatasetParser';
import { setExternalTools } from '../../../src/core/datasets/externalTools';
import { parsePublishedDatasets } from '../../../src/core/datasets/publishedDatasets';
import { ScribeMechanicHandler } from '../../../src/core/datasets/ScribeMechanic';
import { setSpecialCharacters } from '../../../src/core/datasets/specialCharacters';
import { type ExternalTool, type ToolHook } from '../../../src/core/datasets/types/generated';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import { setSettings } from '../../../src/core/settings';
import { toolHookHoverText, toolHookLinksAt } from '../../../src/core/toolHooks';

const description = '';

/** Items, whose `Display` and `Lore` are Texts, `Sound` and `Sounds` sounds, `Type` a material. */
const itemType = nodeFileType('item', {
    Display: { type: 'string', text: true, description },
    Lore: { type: 'list', text: true, description },
    Sound: { type: 'enum', enum: 'sound', description },
    Sounds: { type: 'list', of: 'sound', description },
    Type: { type: 'enum', enum: 'material', description },
    Skills: { type: 'list', lines: 'mechanic', description },
});

/** A Mechanic of these tests: `message` is a Text, `sound` a sound, `volume` a number. */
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
    return toolHookLinksAt(text, offset, type)?.links;
}

/** The URLs of the links at the `|`, none if there is no link. */
function urlsAt(textWithCursor: string, type = itemType): string[] {
    return linksAt(textWithCursor, type)?.map(({ url }) => url) ?? [];
}

suite('Tool hooks', () => {
    suiteSetup(() => {
        useShippedObjectTypes();
        ScribeMechanicHandler.registry.mechanic.addMechanic(zzzMessage);
    });
    teardown(() => {
        setExternalTools(shippedDatasets().externalTools);
        setSettings(defaultSettings());
    });
    suiteTeardown(() => ScribeMechanicHandler.replaceRegistries());

    suite('which values they match', () => {
        test('a Text Option matches a Tool hook of Texts, with its value in the URL', () => {
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(linksAt('Sword:\n  Display: <green>Sw|ord\n'), [
                {
                    title: 'Open in Zzz Preview',
                    url: `https://zzz.example/?mode=lore&input=%3Cgreen%3ESword&${HOVER_TAGS}`,
                },
            ]);
        });

        test('a Text in quotes is sent without them', () => {
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(urlsAt("Sword:\n  Display: '<gold>It''s a |sword'"), [
                `https://zzz.example/?mode=lore&input=%3Cgold%3EIt's%20a%20sword&${HOVER_TAGS}`,
            ]);
        });

        test('a list Option of Texts, such as a Lore, is sent as its rows joined with line breaks, from any row', () => {
            setExternalTools([tool('Zzz Preview', preview)]);
            const lore = "Sword:\n  Lore:\n  - '<red>First'\n  - Second\n";
            const url = `https://zzz.example/?mode=lore&input=%3Cred%3EFirst%0ASecond&${HOVER_TAGS}`;

            assert.deepStrictEqual(urlsAt(lore.replace('First', 'Fi|rst')), [url]);
            assert.deepStrictEqual(urlsAt(lore.replace('Second', 'Sec|ond')), [url]);
        });

        test('the hover covers the row of the list that the cursor is on', () => {
            setExternalTools([tool('Zzz Preview', preview)]);
            const { text, offset } = splitCursor('Sword:\n  Lore:\n  - First\n  - Sec|ond\n');

            const found = toolHookLinksAt(text, offset, itemType);

            assert.strictEqual(text.substring(found!.start, found!.end), 'Second');
        });

        test('an Option of the Enum of a Tool hook matches it, whatever the case of its name', () => {
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sound: entity.zombie.am|bient'), [
                `https://zzz.example/?sound=entity.zombie.ambient&${HOVER_TAGS}`,
            ]);
        });

        test('a list Option of the Enum matches, with each element on its row', () => {
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sounds:\n  - a.b\n  - c|.d'), [
                `https://zzz.example/?sound=a.b%0Ac.d&${HOVER_TAGS}`,
            ]);
        });

        test('a value whose Option or attribute takes another Enum gets no link', () => {
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.strictEqual(linksAt('Sword:\n  Type: DIAMOND_SW|ORD'), undefined);
            assert.strictEqual(linksAt('Sword:\n  Skills:\n  - zzzm{mat=STO|NE}'), undefined);
        });

        test('a Text gets no link with no Tool hook of Texts', () => {
            setExternalTools([tool('Zzz Sounds', play), tool('Zzz Bare')]);

            assert.strictEqual(linksAt('Sword:\n  Display: <green>Sw|ord'), undefined);
        });

        test('a Tool hook of form mark gives no link in a hover', () => {
            setExternalTools([tool('Zzz Preview', { ...preview, form: 'mark', scope: 'line' })]);

            assert.strictEqual(linksAt('Sword:\n  Display: <green>Sw|ord'), undefined);
        });

        test('the key of a Text Option gets no link', () => {
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.strictEqual(linksAt('Sword:\n  Disp|lay: <green>Sword'), undefined);
        });

        test('each matching Tool hook gives a link, in the order of the tools and their Tool hooks', () => {
            setExternalTools([
                tool('Zzz First', preview, { ...preview, name: 'again', title: 'Again' }),
                tool('Zzz Second', { ...preview, title: 'Second' }),
            ]);

            assert.deepStrictEqual(
                linksAt('Sword:\n  Display: Sw|ord')?.map(({ title }) => title),
                ['Open in Zzz Preview', 'Again', 'Second']
            );
        });

        test('a Text attribute on a Mechanic line matches by any of its Aliases, sent without its quotes', () => {
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(
                urlsAt('Sword:\n  Skills:\n  - zzzm{msg="<green>Hi| there";v=2} @self'),
                [`https://zzz.example/?mode=lore&input=%3Cgreen%3EHi%20there&${HOVER_TAGS}`]
            );
            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzmessage{message=H|i}'), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test("a Text attribute of a mechanic in an inline skill's list matches", () => {
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.deepStrictEqual(
                urlsAt('Sword:\n  Skills:\n  - skill{s=[ - zzzm{m=H|i} ]} @self'),
                [`https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`]
            );
        });

        test("a value of a Custom dataset's attribute matches", () => {
            setExternalTools([tool('Zzz Preview', preview)]);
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
            ScribeMechanicHandler.registry.mechanic.addMechanic(custom);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzcustom{line=H|i}'), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });

        test("a value of a Custom dataset's Option matches", () => {
            setExternalTools([tool('Zzz Preview', preview)]);
            const customType = nodeFileType(
                'item',
                readSchemaDataset({ Title: { type: 'string', text: true, description } })
            );

            assert.deepStrictEqual(urlsAt('Sword:\n  Title: H|i', customType), [
                `https://zzz.example/?mode=lore&input=Hi&${HOVER_TAGS}`,
            ]);
        });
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
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(
                urlsAt('Sword:\n  Skills:\n  - zzzm{s=entity.zombie.am|bient;v=0.5} @self'),
                [`https://zzz.example/?sound=entity.zombie.ambient&vol=0.5&${HOVER_TAGS}`]
            );
        });

        test('an attribute that the line does not write is its default value in the data', () => {
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Skills:\n  - zzzm{s=a|.b}'), [
                `https://zzz.example/?sound=a.b&vol=1&${HOVER_TAGS}`,
            ]);
        });

        test("an attribute parameter is left out for an Option's value", () => {
            setExternalTools([tool('Zzz Sounds', play)]);

            assert.deepStrictEqual(urlsAt('Sword:\n  Sound: a|.b'), [
                `https://zzz.example/?sound=a.b&${HOVER_TAGS}`,
            ]);
        });

        test('the parameters of the anchor make it, after the query and its tags', () => {
            setExternalTools([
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
            setup(() => setSpecialCharacters(shippedDatasets().specialCharacters));
            teardown(() => setSpecialCharacters(shippedDatasets().specialCharacters));

            test('a value is sent with its Special character turned back into its character', () => {
                setExternalTools([tool('Zzz Preview', preview)]);

                assert.deepStrictEqual(urlsAt('Sword:\n  Display: Hello<&co> wo|rld'), [
                    `https://zzz.example/?mode=lore&input=Hello%3A%20world&${HOVER_TAGS}`,
                ]);
            });

            /** The `input` that the link at the `|` of an item file sends. */
            function inputAt(textWithCursor: string): string | null {
                const [url] = urlsAt(textWithCursor);
                return new URL(url).searchParams.get('input');
            }

            test('each Special character of the data is turned back into its character', () => {
                setExternalTools([tool('Zzz Preview', preview)]);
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
                setExternalTools([tool('Zzz Preview', preview)]);

                assert.strictEqual(
                    inputAt('Sword:\n  Display: It<&sq>s a <^dot2> o|r <&lt>&co>'),
                    "It's a <^dot> or <&co>"
                );
            });

            test('a value with no Special character is sent as written, a tag that none has too', () => {
                setExternalTools([tool('Zzz Preview', preview)]);

                assert.strictEqual(
                    inputAt('Sword:\n  Display: <green>Sw|ord <&zzz>'),
                    '<green>Sword <&zzz>'
                );
            });

            test('with no Special characters in the Datasets, a value is sent as written', () => {
                setSpecialCharacters(
                    parsePublishedDatasets(publishedText({})).datasets.specialCharacters
                );
                setExternalTools([tool('Zzz Preview', preview)]);

                assert.strictEqual(
                    inputAt('Sword:\n  Display: Hello<&co> wo|rld'),
                    'Hello<&co> world'
                );
            });

            test('an attribute or a constant parameter is sent as it is', () => {
                setExternalTools([
                    tool('Zzz Preview', {
                        ...preview,
                        query: {
                            input: { value: true },
                            sound: { attribute: 'sound' },
                            mode: { constant: 'a<&co>b' },
                        },
                    }),
                ]);

                const [url] = urlsAt('Sword:\n  Skills:\n  - zzzm{m=x<&co>|y;s=a<&co>b}');
                const query = new URL(url).searchParams;

                assert.deepStrictEqual(
                    [query.get('input'), query.get('sound'), query.get('mode')],
                    ['x:y', 'a<&co>b', 'a<&co>b']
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

    suite('the setting MythicScribe.toolHooks', () => {
        /** Settings whose `MythicScribe.toolHooks` is this. */
        function withToolHooks(toolHooks: Record<string, boolean>) {
            setSettings(defaultSettings({ toolHookShown: (key) => toolHooks[key] }));
        }

        test('a Tool hook that it does not name is shown as its Dataset says', () => {
            withToolHooks({ 'Zzz Other.preview': false });
            setExternalTools([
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
            setExternalTools([tool('Zzz Preview', preview)]);

            assert.strictEqual(linksAt('Sword:\n  Display: Sw|ord'), undefined);
        });

        test('true turns on a Tool hook that its Dataset does not show', () => {
            withToolHooks({ 'Zzz Preview.preview': true });
            setExternalTools([tool('Zzz Preview', { ...preview, shown: false })]);

            assert.strictEqual(linksAt('Sword:\n  Display: Sw|ord')?.length, 1);
        });
    });
});
