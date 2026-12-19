import * as assert from 'assert';

import { type WikiSource } from '../../../src/core/datasets/types/generated';
import { outgoingMarkdown, outgoingUrl, type ShownAt } from '../../../src/core/outgoingUrls';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const fromCommand = { campaign: 'tools', content: 'command' } as const;

// Every URL that the extension sends to a site it does not run (docs/architecture.md).
suite('An outgoing URL', () => {
    test('gets the four tags, in order, after its query', () => {
        assert.strictEqual(
            outgoingUrl('https://example.com/page', fromCommand, { query: { search: 'bell' } }),
            'https://example.com/page?search=bell&utm_source=mythicscribe&utm_medium=referral' +
                '&utm_campaign=tools&utm_content=command'
        );
    });

    test('with no anchor parameters gets no #', () => {
        assert.ok(!outgoingUrl('https://aurafx.vercel.app', fromCommand).includes('#'));
    });

    test('with no query and no anchor gets its tags alone', () => {
        assert.strictEqual(
            outgoingUrl('https://aurafx.vercel.app', fromCommand),
            'https://aurafx.vercel.app?utm_source=mythicscribe&utm_medium=referral' +
                '&utm_campaign=tools&utm_content=command'
        );
    });

    test('escapes each name and value of its query and its anchor', () => {
        const url = outgoingUrl('https://example.com', fromCommand, {
            query: { 'a&b': 'c=d' },
            anchor: { s0: 'minecraft:block.bell.use', t: 'x&y=z' },
        });
        assert.ok(url.startsWith('https://example.com?a%26b=c%3Dd&utm_source='), url);
        assert.ok(url.endsWith('#?s0=minecraft%3Ablock.bell.use&t=x%26y%3Dz'), url);
    });

    test('leaves the objects it is given unchanged', () => {
        const shownAt: ShownAt = { campaign: 'tools', content: 'command' };
        const query = { search: 'bell' };
        const anchor = { s0: 'minecraft:block.bell.use' };
        const parameters = { query, anchor };
        outgoingUrl('https://example.com', shownAt, parameters);
        assert.deepStrictEqual(shownAt, { campaign: 'tools', content: 'command' });
        assert.deepStrictEqual(query, { search: 'bell' });
        assert.deepStrictEqual(anchor, { s0: 'minecraft:block.bell.use' });
        assert.deepStrictEqual(parameters, { query, anchor });
    });

    test('puts its tags after the query that the URL has, and replaces a tag it has already', () => {
        assert.strictEqual(
            outgoingUrl(
                'https://example.com/page?lang=en&utm_source=other&utm_content=x',
                fromCommand
            ),
            'https://example.com/page?lang=en&utm_source=mythicscribe&utm_medium=referral' +
                '&utm_campaign=tools&utm_content=command'
        );
    });

    test('keeps the anchor of the URL after its tags', () => {
        assert.strictEqual(
            outgoingUrl(
                'https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage#attributes',
                { campaign: 'wiki', content: 'hover' }
            ),
            'https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage' +
                '?utm_source=mythicscribe&utm_medium=referral&utm_campaign=wiki&utm_content=hover' +
                '#attributes'
        );
    });

    // The changelog prompt opens one: MythicScribe's own site needs no tags to count its visits.
    test("to MythicScribe's own GitHub gets no tags, and no bare ?", () => {
        const changelog = 'https://github.com/MythicScribe/MythicScribe/blob/master/CHANGELOG.md';
        assert.strictEqual(outgoingUrl(changelog, fromCommand), changelog);
        assert.strictEqual(
            outgoingUrl(`${changelog}#unreleased`, fromCommand),
            `${changelog}#unreleased`
        );
    });

    test("to MythicScribe's own GitHub still gets the query and anchor it is given", () => {
        assert.strictEqual(
            outgoingUrl('https://github.com/MythicScribe/MythicScribe/issues', fromCommand, {
                query: { q: 'is:open' },
                anchor: { line: '2' },
            }),
            'https://github.com/MythicScribe/MythicScribe/issues?q=is%3Aopen#?line=2'
        );
    });

    test("to MythicScribe's own GitHub over http or www gets no tags either", () => {
        for (const url of [
            'http://github.com/MythicScribe/MythicScribe/releases',
            'https://www.github.com/MythicScribe/MythicScribe/releases',
            'http://WWW.GitHub.com/mythicscribe',
        ]) {
            assert.strictEqual(outgoingUrl(url, fromCommand), url);
        }
    });

    test('to an account whose name starts with MythicScribe, or to another site, is tagged', () => {
        for (const url of [
            'https://github.com/MythicScribeFan/repo',
            'https://gist.github.com/MythicScribe/1',
            'https://example.com/MythicScribe/page',
        ]) {
            assert.ok(outgoingUrl(url, fromCommand).includes('?utm_source=mythicscribe'), url);
        }
    });

    test('to another GitHub account is tagged', () => {
        assert.ok(
            outgoingUrl('https://github.com/sponsors/Lxlp38', fromCommand).includes(
                '?utm_source=mythicscribe'
            )
        );
    });
});

const HOVER_TAGS =
    '?utm_source=mythicscribe&utm_medium=referral&utm_campaign=wiki&utm_content=hover';

// The Markdown of a hover or of a completion's documentation: the Datasets' descriptions hold
// these, as the Bundled copy does.
suite('The links of outgoing Markdown', () => {
    test('a Markdown image is left as it is: it loads without a click', () => {
        const image = '![](https://i.imgur.com/ZiHWeBQ.png)';
        assert.strictEqual(outgoingMarkdown(image, 'hover'), image);
    });

    test('a link around an image is tagged, and the image is not', () => {
        assert.strictEqual(
            outgoingMarkdown('[![](https://i.imgur.com/a.png)](https://example.com/b)', 'hover'),
            `[![](https://i.imgur.com/a.png)](https://example.com/b${HOVER_TAGS})`
        );
    });

    test('a link with a title keeps its title after the tags', () => {
        assert.strictEqual(
            outgoingMarkdown('[valid](https://example.com/Material.html "CLICK ME")', 'hover'),
            `[valid](https://example.com/Material.html${HOVER_TAGS} "CLICK ME")`
        );
    });

    test('a link with parentheses in its URL is tagged at its end', () => {
        assert.strictEqual(
            outgoingMarkdown('[grade](https://en.wikipedia.org/wiki/Grade_(slope))', 'hover'),
            `[grade](https://en.wikipedia.org/wiki/Grade_(slope)${HOVER_TAGS})`
        );
    });

    test('a link with a query of its own gets the tags after it', () => {
        assert.strictEqual(
            outgoingMarkdown(
                '[MythicRPG](https://mythiccraft.io/index.php?resources/x.129/)',
                'hover'
            ),
            `[MythicRPG](https://mythiccraft.io/index.php?resources/x.129/&${HOVER_TAGS.slice(1)})`
        );
    });

    test('a link that is not to an http or https URL is left as it is', () => {
        const text = '[here](L) and [mail](mailto:a@b.c) and https://example.com';
        assert.strictEqual(outgoingMarkdown(text, 'completion'), text);
    });

    // Code shows its text as written: a tag in it would be seen, not clicked.
    test('a link written inside a code span is left as written', () => {
        for (const text of [
            'Write `[x](https://a.b)` in the description.',
            'Write ``[x](https://a.b) or `y` `` in it.',
            'Not [a `link](https://a.b)` either.',
            // A longer run of backticks does not close a span.
            'Write `a ``` [x](https://a.b)` in it.',
        ]) {
            assert.strictEqual(outgoingMarkdown(text, 'hover'), text);
        }
    });

    test('a link written inside a fenced code block is left as written', () => {
        for (const text of [
            'Example:\n```yaml\nlink: [x](https://a.b)\n```\n',
            'Example:\n  ~~~~\n[x](https://a.b)\n~~~\n~~~~~',
            'Example:\n```\n[x](https://a.b)',
            // Its fence indented as the text of the list item it is in.
            '- item\n\n    ```\n\n    [x](https://a.b)\n    ```',
        ]) {
            assert.strictEqual(outgoingMarkdown(text, 'hover'), text);
        }
    });

    test('a link after an escaped bracket is left as written', () => {
        const text = 'Write \\[x](https://a.b) to show the brackets.';
        assert.strictEqual(outgoingMarkdown(text, 'hover'), text);
    });

    test('a link around code, beside code, after a fence or after an escaped backslash is tagged', () => {
        assert.strictEqual(
            outgoingMarkdown(
                '[`damage`](https://a.b) `c` [\\[d\\]](https://a.b)\n```\nx\n```\n\\\\[e](https://a.b)',
                'hover'
            ),
            `[\`damage\`](https://a.b${HOVER_TAGS}) \`c\` [\\[d\\]](https://a.b${HOVER_TAGS})\n` +
                `\`\`\`\nx\n\`\`\`\n\\\\[e](https://a.b${HOVER_TAGS})`
        );
    });

    test('an image with an escaped ! is a link, and is tagged', () => {
        assert.strictEqual(
            outgoingMarkdown('\\![x](https://a.b)', 'hover'),
            `\\![x](https://a.b${HOVER_TAGS})`
        );
    });

    // In a URL, `\)` is a `)` of the URL, not the end of the link.
    test('a link whose URL holds an escaped parenthesis is tagged at its end, and still opens it', () => {
        for (const [url, shown] of [
            ['https://a.b/x\\)y', 'https://a.b/x\\)y'],
            ['https://a.b/x\\(y', 'https://a.b/x\\(y'],
            // Each parenthesis escaped, once one has to be: the same URL opens.
            ['https://a.b/(x\\)y)', 'https://a.b/\\(x\\)y\\)'],
        ]) {
            assert.strictEqual(
                outgoingMarkdown(`[page](${url}) after`, 'hover'),
                `[page](${shown}${HOVER_TAGS}) after`
            );
        }
    });

    test('a link written inside an indented code block is left as written', () => {
        for (const text of [
            '    [x](https://a.b)',
            'Example:\n\n    [x](https://a.b)\n',
            'Example:\n\n\t[x](https://a.b)',
            '# Example\n    [x](https://a.b)',
            'Example:\n\n    first\n\n    [x](https://a.b)',
            '- item\n\n      [x](https://a.b)',
            '1. item\n\n       [x](https://a.b)',
            // A heading or a thematic break less indented than the item's text ends the list.
            '- item\n# Heading\n    [x](https://a.b)',
            '- item\n***\n    [x](https://a.b)',
            // So does the underline of a heading.
            'Heading\n===\n    [x](https://a.b)',
        ]) {
            assert.strictEqual(outgoingMarkdown(text, 'hover'), text);
        }
    });

    test('a link indented as a paragraph goes on, or as a paragraph of a list item, is tagged', () => {
        for (const text of [
            'A line\n    [x](https://a.b)',
            '- item\n\n  [x](https://a.b)',
            '- item\n\n    [x](https://a.b)',
            '1. item\n    [x](https://a.b)',
            '- item\n  - inner\n\n    [x](https://a.b)',
            // A fenced code block in the item does not end it.
            '1. item\n   ```\n   example\n   ```\n\n    [x](https://a.b)',
            // Nor does one whose fences are indented by 3 columns past the item's text.
            '- item\n\n     ```\n     example\n     ```\n\n  [x](https://a.b)',
            // A row of `=` alone, with no paragraph above, is a paragraph.
            '===\n    [x](https://a.b)',
        ]) {
            assert.strictEqual(
                outgoingMarkdown(text, 'hover'),
                text.replace('https://a.b', `https://a.b${HOVER_TAGS}`)
            );
        }
    });
});

/**
 * Two Wiki sources, written as the Published datasets write them: Stellius lacks the wiki of
 * `ZzzOnlyOnGitLab`, and MythicCraft has two hosts of each of its wikis.
 */
const WIKI_SOURCES: WikiSource[] = [
    {
        name: 'Stellius',
        wikis: {
            MythicMobs: ['https://wiki.stellius.studio/mythicmobs/'],
            ModelEngine: ['https://wiki.stellius.studio/modelengine/'],
            MythicCrucible: ['https://wiki.stellius.studio/mythiccrucible/'],
        },
    },
    {
        name: 'MythicCraft',
        wikis: {
            MythicMobs: [
                'https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/',
                'https://git.mythiccraft.io/mythiccraft/MythicMobs/-/wikis/',
            ],
            ModelEngine: [
                'https://git.lumine.io/mythiccraft/model-engine-4/-/wikis/',
                'https://git.mythiccraft.io/mythiccraft/model-engine-4/-/wikis/',
            ],
            MythicCrucible: [
                'https://git.lumine.io/mythiccraft/mythiccrucible/-/wikis/',
                'https://git.mythiccraft.io/mythiccraft/mythiccrucible/-/wikis/',
            ],
            ZzzOnlyOnGitLab: ['https://git.lumine.io/mythiccraft/zzzonlyongitlab/-/wikis/'],
        },
    },
];

const DAMAGE_ON_GITLAB =
    'https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage';
const DAMAGE_ON_STELLIUS = 'https://wiki.stellius.studio/mythicmobs/Skills/Mechanics/damage';

/** The URL that a hover's link to `url` opens. */
function shownUrl(url: string): string {
    const shown = outgoingMarkdown(`[page](${url})`, 'hover');
    return shown.slice('[page]('.length, -')'.length);
}

// The site that a link to a page of a plugin's wiki opens: the Wiki source of
// `MythicScribe.wikiSource`, whose base takes the place of the one that the link starts with.
suite('The Wiki source of outgoing Markdown', () => {
    suiteSetup(() => useDatasets({ wikiSources: WIKI_SOURCES }));
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    /** Makes the core read `MythicScribe.wikiSource` as this value. */
    const choose = (wikiSource: string) =>
        setSettings(defaultSettings({ wikiSource: () => wikiSource }));

    test("with the default, a MythicMobs link opens Stellius's page", () => {
        setSettings(defaultSettings());
        assert.strictEqual(shownUrl(DAMAGE_ON_GITLAB), `${DAMAGE_ON_STELLIUS}${HOVER_TAGS}`);
    });

    test("with MythicCraft, a MythicMobs link stays GitLab's", () => {
        choose('MythicCraft');
        assert.strictEqual(shownUrl(DAMAGE_ON_GITLAB), `${DAMAGE_ON_GITLAB}${HOVER_TAGS}`);
    });

    test('a ModelEngine link, on model-engine-4, opens modelengine', () => {
        choose('Stellius');
        assert.strictEqual(
            shownUrl('https://git.lumine.io/mythiccraft/model-engine-4/-/wikis/Bones/Behaviors'),
            `https://wiki.stellius.studio/modelengine/Bones/Behaviors${HOVER_TAGS}`
        );
    });

    test('a link on git.mythiccraft.io, or on a host written in capitals, is swapped too', () => {
        choose('Stellius');
        for (const host of ['git.mythiccraft.io', 'GIT.Lumine.io']) {
            assert.strictEqual(
                shownUrl(`https://${host}/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage`),
                `${DAMAGE_ON_STELLIUS}${HOVER_TAGS}`
            );
        }
    });

    test("a link of MythicCrucible's wiki that climbs out to MythicMobs' opens MythicMobs' page", () => {
        choose('Stellius');
        assert.strictEqual(
            shownUrl(
                'https://git.lumine.io/mythiccraft/mythiccrucible/-/wikis/../../../MythicMobs/-/wikis/Skills/Targeters/Origin'
            ),
            `https://wiki.stellius.studio/mythicmobs/Skills/Targeters/Origin${HOVER_TAGS}`
        );
    });

    test('a link of a Plugin whose wiki the chosen source does not publish stays', () => {
        choose('Stellius');
        const link = 'https://git.lumine.io/mythiccraft/zzzonlyongitlab/-/wikis/Home';
        assert.strictEqual(shownUrl(link), `${link}${HOVER_TAGS}`);
    });

    test('a value of the setting that the data does not know leaves every link', () => {
        choose('Nowhere');
        for (const link of [DAMAGE_ON_GITLAB, DAMAGE_ON_STELLIUS]) {
            assert.strictEqual(shownUrl(link), `${link}${HOVER_TAGS}`);
        }
    });

    test('a link to another site stays', () => {
        choose('Stellius');
        const link = 'https://hub.spigotmc.org/javadocs/spigot/org/bukkit/Material.html';
        assert.strictEqual(shownUrl(link), `${link}${HOVER_TAGS}`);
    });

    test('the query and the anchor of the link stay, the tags before the anchor', () => {
        choose('Stellius');
        assert.strictEqual(
            shownUrl(`${DAMAGE_ON_GITLAB}?version=2#attributes`),
            `${DAMAGE_ON_STELLIUS}?version=2&${HOVER_TAGS.slice(1)}#attributes`
        );
    });

    test('the longest base that the link starts with wins', () => {
        useDatasets({
            wikiSources: [
                {
                    name: 'Here',
                    wikis: { Outer: ['https://a.b/wiki/'], Inner: ['https://a.b/wiki/inner/'] },
                },
                {
                    name: 'There',
                    wikis: { Outer: ['https://c.d/outer/'], Inner: ['https://c.d/inner/'] },
                },
            ],
        });
        choose('There');
        try {
            assert.strictEqual(
                shownUrl('https://a.b/wiki/inner/Page'),
                `https://c.d/inner/Page${HOVER_TAGS}`
            );
            assert.strictEqual(
                shownUrl('https://a.b/wiki/Page'),
                `https://c.d/outer/Page${HOVER_TAGS}`
            );
        } finally {
            useDatasets({ wikiSources: WIKI_SOURCES });
        }
    });
});
