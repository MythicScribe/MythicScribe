import * as assert from 'assert';

import { outgoingMarkdown, outgoingUrl, type ShownAt } from '../../../src/core/outgoingUrls';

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
        outgoingUrl('https://minecraftsounds.com', shownAt, parameters);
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
        ]) {
            assert.strictEqual(outgoingMarkdown(text, 'hover'), text);
        }
    });

    test('a link written inside a fenced code block is left as written', () => {
        for (const text of [
            'Example:\n```yaml\nlink: [x](https://a.b)\n```\n',
            'Example:\n  ~~~~\n[x](https://a.b)\n~~~\n~~~~~',
            'Example:\n```\n[x](https://a.b)',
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
});
