import { lineStarts, rowsOf } from './textPlaces';
import { datasetsInUse } from './datasets/datasetsInUse';

/** Names and values, each escaped on its own when it goes into a URL. */
type UrlParameters = Readonly<Record<string, string>>;

/**
 * Where a URL is shown, which its tags tell the site it goes to: the feature it is in
 * (`utm_campaign`) and where the click was (`utm_content`). Lowercase, as analytics tells cases
 * apart.
 */
export type ShownAt = {
    campaign: 'wiki' | 'tools' | 'notification';
    content: 'hover' | 'completion' | 'command' | 'button' | 'mark';
};

/** Where Markdown with links is shown: what VS Code opens itself, on a click. */
export type ShownInMarkdown = Extract<ShownAt['content'], 'hover' | 'completion'>;

/** What `outgoingUrl` adds to a URL: parameters of its query, and of the anchor it puts in place. */
export type AddedParameters = { query?: UrlParameters; anchor?: UrlParameters };

/**
 * Whether a URL goes to a site that MythicScribe runs itself, which gets no tags: its GitHub
 * account, over `http:` or `https:`, with or without `www.`, in any case.
 */
function isOwnSite(url: string): boolean {
    if (!URL.canParse(url)) {
        return false;
    }
    const { hostname, pathname } = new URL(url);
    return (
        ['github.com', 'www.github.com'].includes(hostname) &&
        pathname.split('/')[1].toLowerCase() === 'mythicscribe'
    );
}

function joined(parameters: UrlParameters): string {
    return Object.entries(parameters)
        .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
        .join('&');
}

/** The name of a `name=value` pair as written in a URL, unescaped where it can be. */
function nameOfPair(pair: string): string {
    const name = pair.split('=', 1)[0];
    try {
        return decodeURIComponent(name);
    } catch {
        return name;
    }
}

function tagsFor(url: string, shownAt: ShownAt): UrlParameters {
    if (isOwnSite(url)) {
        return {};
    }
    return {
        utm_source: 'mythicscribe',
        utm_medium: 'referral',
        utm_campaign: shownAt.campaign,
        utm_content: shownAt.content,
    };
}

/**
 * The URL that the extension sends to a site it does not run: `url` with `query`, then the tags
 * of where it is shown, after its own query and before its anchor. A pair of its own query that
 * either names again is left out, so that no tag is doubled. `anchor`, when it has parameters,
 * makes the anchor `#?name=value&…`, in place of the URL's own. A URL to MythicScribe's own
 * GitHub gets no tags. Nothing is added for what is empty: no bare `?`, no `#?`.
 */
export function outgoingUrl(
    url: string,
    shownAt: ShownAt,
    parameters: AddedParameters = {}
): string {
    const query = { ...parameters.query, ...tagsFor(url, shownAt) };
    const anchorStart = url.indexOf('#');
    const beforeAnchor = anchorStart === -1 ? url : url.slice(0, anchorStart);
    const ownAnchor = anchorStart === -1 ? '' : url.slice(anchorStart);
    const queryStart = beforeAnchor.indexOf('?');
    const path = queryStart === -1 ? beforeAnchor : beforeAnchor.slice(0, queryStart);
    const pairs = (queryStart === -1 ? '' : beforeAnchor.slice(queryStart + 1))
        .split('&')
        .filter((pair) => pair !== '' && !Object.hasOwn(query, nameOfPair(pair)));
    if (Object.keys(query).length > 0) {
        pairs.push(joined(query));
    }
    const anchorParameters = parameters.anchor ?? {};
    const anchor =
        Object.keys(anchorParameters).length > 0 ? `#?${joined(anchorParameters)}` : ownAnchor;
    return `${path}${pairs.length > 0 ? `?${pairs.join('&')}` : ''}${anchor}`;
}

/**
 * A Markdown link: a `!` if it is an image, then `[text](`, with escaped characters and one level
 * of brackets inside the text, so that an image can be one; then an `http:` or `https:` URL, with
 * escaped punctuation (`\)` is a `)` of the URL) and one level of parentheses inside it, as
 * `Grade_(slope)`; then an optional title, and the `)`.
 */
const MARKDOWN_LINK =
    /(!?)(\[(?:\\[\s\S]|[^[\]\\]|\[(?:\\[\s\S]|[^[\]\\])*\])*\]\(\s*)(https?:\/\/(?:\\[!-/:-@[-`{-~]|\\(?![!-/:-@[-`{-~])|[^\s()\\]|\((?:\\[!-/:-@[-`{-~]|\\(?![!-/:-@[-`{-~])|[^\s()\\])*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/gi;

/** A punctuation character of ASCII: Markdown reads one after a `\` as written. */
const PUNCTUATION = /[!-/:-@[-`{-~]/g;

/** A punctuation character of ASCII after a `\`. */
const ESCAPED_PUNCTUATION = new RegExp(String.raw`\\(${PUNCTUATION.source})`, 'g');

/** A URL as Markdown reads it from a link: each escaped punctuation character without its `\`. */
function unescaped(written: string): string {
    return written.replace(ESCAPED_PUNCTUATION, '$1');
}

/** A URL that Markdown reads as written: no `\`, and its parentheses one level deep and closed. */
const READ_AS_WRITTEN = /^(?:[^\s()\\]|\([^\s()\\]*\))*$/;

/** A URL written as a link's target: as it is when Markdown reads it so, else each `\`, `(` and `)` escaped. */
function asLinkTarget(url: string): string {
    return READ_AS_WRITTEN.test(url) ? url : url.replace(/[\\()]/g, '\\$&');
}

/**
 * A Markdown link that shows the text as written, each punctuation character escaped, and opens
 * the URL.
 */
export function markdownLink(text: string, url: string): string {
    return `[${text.replace(PUNCTUATION, '\\$&')}](${asLinkTarget(url)})`;
}

/** Whether a stretch of Markdown holds a blank row, which ends a paragraph. */
function crossesParagraphs(stretch: string): boolean {
    const rows = rowsOf(stretch);
    return rows.slice(1, -1).some((row) => row.trim() === '');
}

/** Whether the character at `index` is escaped: after an odd number of backslashes. */
function isEscaped(text: string, index: number): boolean {
    let backslashes = 0;
    while (text[index - 1 - backslashes] === '\\') {
        backslashes++;
    }
    return backslashes % 2 === 1;
}

/** Where the first run of exactly `length` backticks starts, from `from` on, if there is one. */
function runOfBackticks(prose: string, from: number, length: number): number | undefined {
    const runs = /`+/g;
    runs.lastIndex = from;
    for (let run = runs.exec(prose); run; run = runs.exec(prose)) {
        if (run[0].length === length) {
            return run.index;
        }
    }
    return undefined;
}

/**
 * The places of the code spans of Markdown with no code block, each `[start, end)`: from a run
 * of backticks to the next run of as many, in the same paragraph. A run with no such closing one
 * is plain text, and so is a backtick after a `\`.
 */
function codeSpans(prose: string): [number, number][] {
    const spans: [number, number][] = [];
    const runs = /`+/g;
    for (let run = runs.exec(prose); run; run = runs.exec(prose)) {
        const start = run.index + (isEscaped(prose, run.index) ? 1 : 0);
        const end = run.index + run[0].length;
        if (start === end) {
            continue;
        }
        const close = runOfBackticks(prose, end, end - start);
        if (close !== undefined && !crossesParagraphs(prose.slice(start, close))) {
            spans.push([start, close + end - start]);
            runs.lastIndex = close + end - start;
        }
    }
    return spans;
}

/**
 * The fence of a row, after its indentation, that can open or close a fenced code block: three
 * backticks or more (with no backtick after them) or three tildes or more; and what follows it.
 */
const FENCE = /^(`{3,}(?!`)|~{3,}(?!~))(.*)$/;

/** A thematic break, after its indentation: three `-`, `*` or `_` or more, alone on their row. */
const THEMATIC_BREAK = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** The underline of a heading, after its indentation, under a paragraph: `=` alone on its row. */
const HEADING_UNDERLINE = /^=+[ \t]*$/;

/** Whether a row, after its indentation, is a heading: 1 to 6 `#`, then a space or nothing. */
function isHeading(text: string): boolean {
    let hashes = 0;
    while (text[hashes] === '#') {
        hashes++;
    }
    return hashes >= 1 && hashes <= 6 && [undefined, ' ', '\t'].includes(text[hashes]);
}

/** The marker of a list item, after its indentation, and the spaces before its text. */
const LIST_MARKER = /^([-+*]|\d{1,9}[.)])( +|$)/;

/** The columns of a row's indentation, a tab reaching the next multiple of 4, and its length. */
function indentationOf(row: string): { columns: number; length: number } {
    let columns = 0;
    let length = 0;
    for (; row[length] === ' ' || row[length] === '\t'; length++) {
        columns += row[length] === ' ' ? 1 : 4 - (columns % 4);
    }
    return { columns, length };
}

/** A row of Markdown: where it starts and ends, its indentation in columns, and its text after it. */
interface Row {
    start: number;
    end: number;
    columns: number;
    text: string;
}

/** An open fenced code block: its fence, where it starts, and where its list item's text starts. */
interface OpenFence {
    marker: string;
    start: number;
    itemText: number;
}

/** What the row before was, as far as an indented row after it is code. */
type RowBefore = 'nothing' | 'blank' | 'code' | 'paragraph';

/** The fence that a row opens, after its indentation, if it opens one. */
function fenceOpenedBy(text: string): string | undefined {
    const [, marker, rest] = FENCE.exec(text) ?? [];
    return marker !== undefined && !(marker.startsWith('`') && rest.includes('`'))
        ? marker
        : undefined;
}

/** Whether a row closes the open fenced block: a fence as indented, as long or longer, alone. */
function closesFence(fence: OpenFence, row: Row): boolean {
    const [, marker, rest] = FENCE.exec(row.text) ?? [];
    return (
        marker !== undefined &&
        row.columns - fence.itemText <= 3 &&
        marker[0] === fence.marker[0] &&
        marker.length >= fence.marker.length &&
        rest.trim() === ''
    );
}

/** The column where the text of a list item starts, from the row of its marker. */
function itemTextOf(row: Row, [whole, sign, spaces]: RegExpExecArray): number {
    const textAfter = row.text.length > whole.length;
    return row.columns + sign.length + (textAfter && spaces.length <= 4 ? spaces.length : 1);
}

/**
 * The places of the code blocks of Markdown, each `[start, end)`, in order, read a row at a time.
 * Each is indented past the text of the list item it is in, or past nothing out of a list:
 * - a fenced one, from a fence indented by 3 columns at most to the row of a fence as indented,
 *   of the same character, as long or longer and with nothing after it; or to the end of the
 *   text, or of the list item;
 * - an indented one, a row each: a row indented by 4 columns or more that does not go on a
 *   paragraph, as it follows a blank row, a heading, a thematic break, a code block or nothing.
 */
class CodeBlocks {
    readonly places: [number, number][] = [];
    // The column where the text of each list item that the row may be in starts, the inner last.
    private readonly items: number[] = [];
    private before: RowBefore = 'nothing';
    private fence: OpenFence | undefined;
    private previousEnd = 0;

    read(row: Row): void {
        const fence = this.fence;
        if (!fence) {
            this.readOutOfFence(row);
        } else if (row.text.trim() !== '' && row.columns < fence.itemText) {
            // The list item ends, and its fenced block with it.
            this.closeFence(fence, this.previousEnd);
            this.readOutOfFence(row);
        } else if (closesFence(fence, row)) {
            this.closeFence(fence, row.end);
        }
        this.previousEnd = row.end;
    }

    /** Reads the end of the text, which closes a fenced block still open. */
    end(length: number): void {
        if (this.fence) {
            this.closeFence(this.fence, length);
        }
    }

    private itemText(): number {
        return this.items[this.items.length - 1] ?? 0;
    }

    private leaveItemsPast(columns: number): void {
        while (this.items.length > 0 && columns < this.itemText()) {
            this.items.pop();
        }
    }

    private closeFence(fence: OpenFence, end: number): void {
        this.places.push([fence.start, end]);
        this.fence = undefined;
        this.before = 'nothing';
    }

    private readOutOfFence(row: Row): void {
        if (row.text.trim() === '') {
            this.before = 'blank';
            return;
        }
        if (this.before === 'blank') {
            this.leaveItemsPast(row.columns);
        }
        if (row.columns - this.itemText() < 4) {
            this.readStartOfBlock(row);
        } else if (this.before !== 'paragraph') {
            this.places.push([row.start, row.end]);
            this.before = 'code';
        }
    }

    /** Whether a row ends the block before it: a heading, a thematic break or an underline. */
    private endsBlock(row: Row): boolean {
        const underline =
            this.before === 'paragraph' &&
            row.columns >= this.itemText() &&
            HEADING_UNDERLINE.test(row.text);
        return underline || isHeading(row.text) || THEMATIC_BREAK.test(row.text);
    }

    /**
     * Reads a row indented by 3 columns at most past its item's text, or less: a fence, a row that
     * ends a block, a list item's first row or a paragraph's. All but the last leave the list
     * items whose text it is less indented than.
     */
    private readStartOfBlock(row: Row): void {
        const marker = fenceOpenedBy(row.text);
        const ends = marker === undefined && this.endsBlock(row);
        const item = marker === undefined && !ends ? LIST_MARKER.exec(row.text) : null;
        if (marker === undefined && !ends && !item) {
            this.before = 'paragraph';
            return;
        }
        this.leaveItemsPast(row.columns);
        if (marker !== undefined) {
            this.fence = { marker, start: row.start, itemText: this.itemText() };
        } else if (item) {
            this.items.push(itemTextOf(row, item));
            this.before = row.text.length > item[0].length ? 'paragraph' : 'nothing';
        } else {
            this.before = 'nothing';
        }
    }
}

/** The places of the code blocks of Markdown, each `[start, end)`, in order (`CodeBlocks`). */
function codeBlocks(markdown: string): [number, number][] {
    const starts = lineStarts(markdown);
    const blocks = new CodeBlocks();
    rowsOf(markdown).forEach((row, i) => {
        const { columns, length } = indentationOf(row);
        blocks.read({
            start: starts[i],
            end: starts[i] + row.length,
            columns,
            text: row.slice(length),
        });
    });
    blocks.end(markdown.length);
    return blocks.places;
}

/** The text with `tagged` made of each stretch out of the blocks, and the blocks as written. */
function outOfBlocks(
    text: string,
    blocks: [number, number][],
    tagged: (stretch: string) => string
): string {
    let shown = '';
    let copied = 0;
    for (const [start, end] of blocks) {
        shown += tagged(text.slice(copied, start)) + text.slice(start, end);
        copied = end;
    }
    return shown + tagged(text.slice(copied));
}

/** `outgoingMarkdown` on Markdown with no code block. */
function taggedLinks(prose: string, content: ShownInMarkdown): string {
    const spans = codeSpans(prose);
    const inCode = (start: number, end: number) =>
        spans.some(([spanStart, spanEnd]) => spanStart < end && start < spanEnd);
    const links = new RegExp(MARKDOWN_LINK);
    let shown = '';
    let copied = 0;
    for (let link = links.exec(prose); link; link = links.exec(prose)) {
        const [, image, opening, url] = link;
        if (image !== '' && !isEscaped(prose, link.index)) {
            continue;
        }
        const bracket = link.index + image.length;
        const urlStart = bracket + opening.length;
        if (
            isEscaped(prose, bracket) ||
            inCode(bracket, bracket + 1) ||
            inCode(urlStart, urlStart + url.length)
        ) {
            // Not a link: one may start inside it.
            links.lastIndex = link.index + 1;
            continue;
        }
        const opened = outgoingUrl(datasetsInUse().wikiSources.onChosen(unescaped(url)), {
            campaign: 'wiki',
            content,
        });
        shown += prose.slice(copied, urlStart) + asLinkTarget(opened);
        copied = urlStart + url.length;
    }
    return shown + prose.slice(copied);
}

/**
 * Markdown that a hover or a completion's documentation shows, with the URL of each of its links
 * on the chosen Wiki source (`onChosenWikiSource`), then made by `outgoingUrl`, in the campaign
 * `wiki` (every such link belongs to that feature, whatever its site). A link is the target of
 * `[text](url)` with an `http:` or `https:` URL. An image, `![alt](url)` or `<img src>`, is not
 * one: it loads without a click. Nor is what is shown as written: a `[text](url)` in a code span,
 * a fenced code block or an indented one, or after an escaped `\[`.
 */
export function outgoingMarkdown(markdown: string, content: ShownInMarkdown): string {
    return outOfBlocks(markdown, codeBlocks(markdown), (prose) => taggedLinks(prose, content));
}
