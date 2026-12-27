/**
 * Places in the plain text of a file: where its rows start and end, which scalars are in quotes on
 * their row, where its comments are, where its Nodes start, which symbol the cursor is after, what
 * follows the dash of an entry, and what a scalar is without its quotes or the blanks around it.
 * Other modules ask here instead of writing these rules again.
 * The links module and the reader of Nodes count every place from the start of the file.
 */
import { Position, Range } from 'vscode-languageserver-types';

import type { Check } from './packageData';

/** A word of a text, and where it starts. */
export interface Word {
    text: string;
    start: number;
}

/** Where something starts and ends in a text. */
export interface TextPlace {
    start: number;
    end: number;
}

// --- Rows ---

/** Where the row that holds the offset starts. A line break is in the row that it ends. */
export function rowStart(text: string, offset: number): number {
    // `lastIndexOf` reads a negative start as 0, and would find a line break at 0.
    return offset <= 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1;
}

/** Where the row that holds the offset ends: at its line break, or at the end of the text. */
export function rowEnd(text: string, offset: number): number {
    const end = text.indexOf('\n', offset);
    return end === -1 ? text.length : end;
}

/** The offset where each row of a text starts. */
export function lineStarts(text: string): number[] {
    const starts = [0];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) {
        starts.push(i + 1);
    }
    return starts;
}

/** The rows of a text, without their line breaks. Row `i` starts at `lineStarts(text)[i]`. */
export function rowsOf(text: string): string[] {
    return text.split(/\r?\n/);
}

/** The row that holds the offset, without its line break. */
export function rowAt(text: string, offset: number): string {
    const end = rowEnd(text, offset);
    return text.substring(rowStart(text, offset), text[end - 1] === '\r' ? end - 1 : end);
}

/**
 * The text with each lone carriage return made a line feed. The editor ends a row at either, and
 * the rows here end at a line feed only: text read from the disk, not from the editor, needs this.
 */
export function withLineFeeds(text: string): string {
    return text.replace(/\r(?!\n)/g, '\n');
}

/** A symbol: the last character that is no word character or `:`, and the word after it. */
const SYMBOL = /([^\w:])[\w:]*$/;

/**
 * The symbol that the cursor is after, as completions ask it: the character typed, or, when the
 * user asks, the last character before the cursor that is no word character or `:`, looking up to
 * `depth` rows above when its row has none. Nothing if there is none.
 */
export function symbolBefore(
    text: string,
    offset: number,
    trigger: string | undefined,
    depth = 0
): string {
    if (trigger !== undefined) {
        return text.substring(rowStart(text, offset), offset).slice(-1);
    }
    let end = offset;
    for (let rows = 0; rows <= depth; rows++) {
        const start = rowStart(text, end);
        const match = SYMBOL.exec(text.substring(start, end));
        if (match) {
            return match[1];
        }
        if (start === 0) {
            break;
        }
        // The row above ends before its line break: `\n`, or `\r\n`.
        end = text[start - 2] === '\r' ? start - 2 : start - 1;
    }
    return '';
}

/** Rows of a text that follow each other, with their line breaks, and where the first starts. */
export interface Rows {
    text: string;
    start: number;
}

/**
 * Which rows under a key are its own:
 * - `block`: the blank and comment rows, the rows indented deeper, and the entries of a list at
 *   the key's indent.
 * - `list`: the rows of spaces and tabs only, and the rows that start with `-` at any indent.
 */
type Under = 'block' | 'list';

/** A row of a `list`: spaces and tabs, then an entry or nothing. */
const LIST_ROW = /^[ \t]*(?:-.*)?$/;

/**
 * The rows under each row that holds `key:` and nothing else but its indent, in the order of the
 * text. In a `block` the key may be followed by any blank, in a `list` by spaces and tabs only.
 */
export function keyRows(text: string, key: string, under: Under = 'block'): Rows[] {
    const found: Rows[] = [];
    const written = `${key}:`;
    let lastListEnd = -1;
    for (let at = text.indexOf(written); at !== -1; at = text.indexOf(written, at + 1)) {
        const start = rowStart(text, at);
        const row = rowAt(text, at);
        const indent = at - start;
        const rest = row.substring(indent + written.length);
        const keyAlone =
            indentOf(row) === indent &&
            (under === 'block' ? rest.trim() === '' : /^[ \t]*$/.test(rest));
        // The regex that read the lists of `Bindings` ate the indent of the row after a list, so an
        // indented key on that row opened no list.
        if (!keyAlone || (under === 'list' && start === lastListEnd && indent > 0)) {
            continue;
        }
        const rows = rowsUnder(text, at, under);
        found.push(rows);
        lastListEnd = rows.start + rows.text.length;
    }
    return found;
}

/** The rows under the key in the row that holds the offset, and where they start. */
function rowsUnder(text: string, offset: number, under: Under): Rows {
    const indent = indentOf(rowAt(text, offset));
    const start = Math.min(rowEnd(text, offset) + 1, text.length);
    let end = start;
    while (end < text.length && isUnder(rowAt(text, end), indent, under)) {
        end = Math.min(rowEnd(text, end) + 1, text.length);
    }
    return { text: text.substring(start, end), start };
}

/** Whether a row is under a key of the indent. */
function isUnder(row: string, indent: number, under: Under): boolean {
    if (under === 'list') {
        return LIST_ROW.test(row);
    }
    const rowIndent = indentOf(row);
    return (
        row.trim() === '' ||
        isCommentRow(row) ||
        rowIndent > indent ||
        (rowIndent === indent && row[rowIndent] === '-')
    );
}

/**
 * The pattern of a row's indent: its spaces and tabs. It is `[ \t]*`, not `\s*`, so that it
 * stays in its row.
 */
export const indentPattern = String.raw`[ \t]*`;
const indentRegex = new RegExp(`^${indentPattern}`);

/** How many spaces and tabs a row starts with. */
export function indentOf(row: string): number {
    return indentRegex.exec(row)![0].length;
}

/** One row break with the blanks around it, or else spaces. */
const SPACES = /[ \t]*\r?\n[ \t]*| */y;

/**
 * Where the blanks at the offset end that are spaces alone in what YAML reads of a plain text or one
 * in quotes: it reads a row break, with the blanks around it, as a space. The break of a blank row
 * stays one, so they end before it.
 */
export function endOfSpaces(text: string, offset: number): number {
    SPACES.lastIndex = offset;
    return offset + (SPACES.exec(text)?.[0].length ?? 0);
}

/**
 * The blanks just before the offset in what YAML reads there: as written in a row, a space for a row
 * break, and a row break for blank rows. {@link endOfSpaces} says which break is a space.
 */
export function blanksReadBefore(text: string, offset: number): string {
    let start = offset;
    while (start > 0 && ' \t\r\n'.includes(text[start - 1])) {
        start--;
    }
    const blanks = text.substring(start, offset);
    if (!blanks.includes('\n')) {
        return blanks;
    }
    return endOfSpaces(text, start) === offset ? ' ' : '\n';
}

// --- Scalars in quotes ---

/** A quote, of a text on a Mechanic line or of a scalar of YAML. */
export type Quote = '"' | "'";

function isQuote(char: string): char is Quote {
    return char === '"' || char === "'";
}

/** How a quote is written in a scalar, by the quotes of YAML around that, if it has some. */
export function writtenQuote(quote: Quote, around: Quote | undefined): string {
    if (quote !== around) {
        return quote;
    }
    return quote === '"' ? '\\"' : "''";
}

/** A scalar in quotes that ends on its row, as YAML ends it: not at a `''` in `'`, or a `\"` in `"`. */
const IN_QUOTES = String.raw`(?:"(?:[^"\\\r\n]|\\[^\r\n])*"|'(?:[^'\r\n]|'')*'(?!'))`;

/** What can follow a scalar on its row: blanks, or a comment. */
const NOTHING_AFTER = String.raw`(?=[ \t]*(?:[ \t]#[^\r\n]*)?\r?$)`;

/** The dashes of the entries that a row starts, with the indent. */
const DASHES = String.raw`^${indentPattern}(?:-[ \t]+)*`;

/**
 * A key, in quotes or not, with its `:`, as YAML reads one: also with a blank in it, or a `:` before no
 * blank. It tells where the value of a row starts, to find the quotes around that. Which keys
 * MythicScribe reads is another question, of `keyOfLine` in `schemas/schemaElement.ts`: fewer, as a row
 * of a value over several rows can look like a key by this rule, such as `m=Wave one: go}` of a
 * Mechanic line.
 */
const KEY = String.raw`(?:${IN_QUOTES}|[^\s'"#[\]{}](?:[^:#\r\n]|:(?![ \t])|(?<![ \t])#)*):(?=[ \t]|$)`;

/** What a row has before its scalar, or before its list or map in brackets. */
const BEFORE_VALUE = new RegExp(String.raw`${DASHES}(?:${KEY}[ \t]+)?`);

/** The scalar in quotes that is the whole value of a row, from where the value starts. */
const WHOLE_VALUE = new RegExp(IN_QUOTES + NOTHING_AFTER, 'y');

/** A scalar in quotes of a list or map in brackets, with what an item or a value starts after. */
const IN_BRACKETS = new RegExp(String.raw`([[{,][ \t]*|:[ \t]+)(${IN_QUOTES})`, 'g');

/** A row whose scalar in quotes is an entry, if a dash is before it on the row or alone above. */
const ENTRY_IN_QUOTES = new RegExp(
    String.raw`^(${indentPattern}(?:-[ \t]+)?)(${IN_QUOTES})${NOTHING_AFTER}`,
    'gm'
);

/** A row that holds the dash of an entry and no more of it. */
const DASH_ALONE = new RegExp(`^${indentPattern}-${NOTHING_AFTER}`);

/** What a row starts with: its dashes, then a key or no more. */
const START_OF_ROW = new RegExp(String.raw`${DASHES}(?:-$|${KEY})?`);

/** Anchors and tags, which say no value, and a comment. */
const NO_VALUE = /^(?:[&!]\S*(?:\s+|$))*(?:#|$)/;

/** What is before the first key or entry in an entry: its dash, and those of the entries around it. */
const ONLY_DASHES = new RegExp(String.raw`^${indentPattern}(?:-[ \t]+)+$`);

const FIRST_KEY = new RegExp(`^${KEY}`);

/** The scalars in quotes that a row holds whole: its value, or those in the brackets of its value. */
function scalarsInQuotes(row: string): TextPlace[] {
    const start = BEFORE_VALUE.exec(row)![0].length;
    if (row[start] === '[' || row[start] === '{') {
        return [...row.substring(start).matchAll(IN_BRACKETS)].map((match) => {
            const from = start + match.index + match[1].length;
            return { start: from, end: from + match[2].length };
        });
    }
    WHOLE_VALUE.lastIndex = start;
    const text = WHOLE_VALUE.exec(row)?.[0];
    return text === undefined ? [] : [{ start, end: start + text.length }];
}

/** Whether the rows below a row go in it: it has a dash or a key, and no value. */
function opensRows(row: string): boolean {
    return NO_VALUE.test(row.substring(START_OF_ROW.exec(row)![0].length).trimStart());
}

/**
 * Whether a row starts an entry with a key at the column, or with an entry if `isEntry`: the rows
 * below it in that column are the other keys or entries of the same section or list.
 */
function isBesideFirst(row: string, column: number, isEntry: boolean): boolean {
    return (
        ONLY_DASHES.test(row.substring(0, column)) &&
        (isEntry ? startsEntry(row.substring(column)) : FIRST_KEY.test(row.substring(column)))
    );
}

/**
 * Tells of rows of the text, by where they start, whether each goes on with a value of a row above
 * it, as in a text after a `|` or an inline list on rows of its own: what looks like a dash, a key or
 * a quote there is a part of that value. Ask for the rows in their order: each looks no further up
 * than the last one at its indent.
 */
function goesOnReader(text: string): (start: number) => boolean {
    const known = new Map<number, { start: number; goesOn: boolean }>();
    const readUp = (start: number, indent: number): boolean => {
        for (let below = start; below > 0;) {
            const above = rowStart(text, below - 1);
            const row = rowAt(text, above);
            below = above;
            if (isBlankOrComment(row)) {
                continue;
            }
            const aboveIndent = indentOf(row);
            const isEntry = text[start + indent] === '-';
            if (aboveIndent < indent) {
                return !opensRows(row) && !isBesideFirst(row, indent, isEntry);
            }
            // The dashes of a list can be in the column of its key.
            if (aboveIndent === indent && isEntry && row[indent] !== '-' && opensRows(row)) {
                return false;
            }
            const last = known.get(indent);
            if (last?.start === above) {
                return last.goesOn;
            }
        }
        return false;
    };
    return (start) => {
        const indent = indentOf(rowAt(text, start));
        const goesOn = readUp(start, indent);
        known.set(indent, { start, goesOn });
        return goesOn;
    };
}

/**
 * The scalar in quotes of a row that starts at `start`, as {@link ENTRY_IN_QUOTES} finds it, if it is a
 * whole entry. `goesOn`: a {@link goesOnReader} of the text.
 */
function entryOfRow(
    text: string,
    start: number,
    goesOn: (start: number) => boolean,
    { 1: before, 2: scalar }: RegExpMatchArray
): TextPlace | undefined {
    const dashRow = before.includes('-') ? start : dashAbove(text, start);
    if (dashRow === undefined || goesOn(dashRow)) {
        return undefined;
    }
    const from = start + before.length;
    return { start: from, end: from + scalar.length };
}

/** The row above a row that holds the dash of its entry alone, by where it starts, if one does. */
function dashAbove(text: string, start: number): number | undefined {
    for (let below = start; below > 0;) {
        const above = rowStart(text, below - 1);
        const row = rowAt(text, above);
        if (!isBlankOrComment(row)) {
            const isDeeper = indentOf(rowAt(text, start)) > indentOf(row);
            return isDeeper && DASH_ALONE.test(row) ? above : undefined;
        }
        below = above;
    }
    return undefined;
}

/**
 * The scalar in quotes that is a whole entry, on the row that holds the offset, if it has one. Its
 * dash is before it, or alone on a row above.
 */
export function entryInQuotes(text: string, offset: number): TextPlace | undefined {
    const start = rowStart(text, offset);
    const [match] = rowAt(text, offset).matchAll(ENTRY_IN_QUOTES);
    return match && entryOfRow(text, start, goesOnReader(text), match);
}

/**
 * The text with the quotes around each whole entry, as in `- 'message{m="Hi"} @self'`, turned to
 * spaces, so that places stay where they are: YAML takes them away. Its comments are blanked before.
 */
export function blankQuotesOfEntries(text: string): string {
    const goesOn = goesOnReader(text);
    const quotes: TextPlace[] = [];
    for (const match of text.matchAll(ENTRY_IN_QUOTES)) {
        const entry = entryOfRow(text, match.index, goesOn, match);
        if (entry) {
            const { start, end } = entry;
            quotes.push({ start, end: start + 1 }, { start: end - 1, end });
        }
    }
    return quotes.length === 0 ? text : blankPlaces(text, quotes);
}

/**
 * A text to read Mechanic lines from: as written, and as the Reader gets it, where spaces are in place
 * of its comments (`blankComments`) and of the quotes around each entry (`blankQuotesOfEntries`). Every
 * other character is at one place in both.
 */
export interface TextOfLines {
    written: string;
    asRead: string;
}

/** The quotes that the Reader does not get around an entry, from where the text of that starts. */
export function quoteAround({ written, asRead }: TextOfLines, start: number): Quote | undefined {
    const quote = written[start];
    return isQuote(quote) && asRead[start] !== quote ? quote : undefined;
}

/** What a stretch of an entry says, by the quotes of YAML around the entry. */
export function saidInEntry(stretch: string, around: Quote | undefined): string {
    switch (around) {
        case "'":
            return stretch.replace(/''/g, "'");
        case '"':
            return stretch.replace(/\\(["\\])/g, '$1');
        default:
            return stretch;
    }
}

/** What is before the text of an entry: its dash, or more, blanks and comments. */
const BEFORE_ENTRY = /(?:\s|-(?=\s)|#[^\r\n]*)*/y;

/** Where the text of an entry starts, its quotes included, from where its first row does. */
export function startOfEntryText(text: string, start: number): number {
    BEFORE_ENTRY.lastIndex = start;
    return start + BEFORE_ENTRY.exec(text)![0].length;
}

/** A scalar in quotes over any rows, from where it starts. */
const OVER_ROWS = /"(?:[^"\\]|\\[^])*"|'(?:[^']|'')*'(?!')/y;

/** What starts a text after a `|` or a `>`, up to the end of its row. */
const BLOCK_START = /[|>][-+\d]*[ \t]*(?:#[^\r\n]*)?\r?\n/y;

/** The text of an entry, without the quotes around all of it, and where it starts. */
export interface TextOfEntry {
    line: string;
    start: number;
    /** The quotes around it, on one row or more: see {@link writtenQuote}. */
    around?: Quote;
}

/**
 * The text that YAML reads of an entry, from its first character to the end of its rows, as written
 * but for its comments. `asRead` takes a ` #` for a comment in quotes over several rows and after a `|`
 * or a `>` too. So it is not asked about the first, and an entry of the second with a ` #` gives
 * undefined, as does one whose quotes do not close.
 */
export function textOfEntry(
    { written, asRead }: TextOfLines,
    start: number,
    end: number
): TextOfEntry | undefined {
    const quote = written[start];
    if (isQuote(quote)) {
        OVER_ROWS.lastIndex = start;
        const scalar = OVER_ROWS.exec(written.substring(0, end))?.[0];
        return scalar === undefined
            ? undefined
            : { line: scalar.slice(1, -1), start: start + 1, around: quote };
    }
    BLOCK_START.lastIndex = start;
    if (BLOCK_START.test(written)) {
        const from = BLOCK_START.lastIndex;
        if (asRead.substring(from, end) !== written.substring(from, end)) {
            return undefined;
        }
    }
    return { line: asRead.substring(start, end), start };
}

// --- Comments ---

/**
 * Whether a comment can start at the offset: a `#` at the start of a row, or after a space or a tab.
 * In a scalar in quotes none does: {@link blankComments} and {@link isInComment} know those.
 */
export function startsComment(text: string, offset: number): boolean {
    return text[offset] === '#' && (offset === 0 || ' \t\r\n'.includes(text[offset - 1]));
}

/** Whether a row holds a comment and nothing else but its indent. */
export function isCommentRow(row: string): boolean {
    const at = row.length - row.trimStart().length;
    return startsComment(row, at);
}

/** The comments of a text that start in a stretch of it, in its order: each ends with its row. */
function commentsOf(text: string, from = 0, to = text.length): TextPlace[] {
    const comments: TextPlace[] = [];
    const goesOn = goesOnReader(text);
    const isInQuotes = (at: number): boolean => {
        const start = rowStart(text, at);
        // Most comments have no quote before them on their row.
        return (
            /["']/.test(text.substring(start, at)) &&
            scalarsInQuotes(rowAt(text, at)).some(
                (scalar) => scalar.start < at - start && at - start < scalar.end
            ) &&
            !goesOn(start)
        );
    };
    let at = text.indexOf('#', from);
    while (at !== -1 && at < to) {
        let end = at + 1;
        if (startsComment(text, at) && !isInQuotes(at)) {
            end = endOfComment(text, at);
            comments.push({ start: at, end });
        }
        at = text.indexOf('#', end);
    }
    return comments;
}

/** Where a comment starts on the row of the offset, at it or after. */
export function commentAfter({ written, asRead }: TextOfLines, offset: number): number | undefined {
    const rest = written.substring(offset, rowEnd(written, offset));
    for (let at = rest.indexOf('#'); at !== -1; at = rest.indexOf('#', at + 1)) {
        if (asRead[offset + at] !== '#') {
            return offset + at;
        }
    }
    return undefined;
}

/** Whether the offset opens a comment row: just after its `#`, or one space or tab after it. */
export function opensCommentRow(text: string, offset: number): boolean {
    const hash = text[offset - 1] === '#' ? offset - 1 : offset - 2;
    if (hash < 0 || text[hash] !== '#' || (hash < offset - 1 && !' \t'.includes(text[hash + 1]))) {
        return false;
    }
    return text.substring(rowStart(text, hash), hash).trim() === '';
}

/**
 * The comment rows in the first column without their `#`: the text of a Node's description. The
 * line comments among them are for MythicScribe, not for the reader, and are left out.
 */
export function uncommentRows(text: string): string {
    const rows = text.includes(DISABLE_NEXT_LINE)
        ? text
              .split(/(?<=\n)/)
              .filter((row) => !lineCommentNames(row.trimEnd()))
              .join('')
        : text;
    return rows.replace(/^#/gm, '');
}

/** Whether the offset is in a comment, or just after its `#`. */
export function isInComment(text: string, offset: number): boolean {
    return commentsOf(text, rowStart(text, offset), offset).length > 0;
}

/** The text with each comment turned to spaces, so that places stay where they are. */
export function blankComments(text: string): string {
    return blankPlaces(text, commentsOf(text));
}

/** The text with each of the places, in its order, turned to spaces, but for its row breaks. */
export function blankPlaces(text: string, places: readonly TextPlace[]): string {
    let blanked = '';
    let from = 0;
    for (const { start, end } of places) {
        blanked += text.substring(from, start);
        blanked += text.substring(start, end).replace(/[^\r\n]/g, ' ');
        from = end;
    }
    return blanked + text.substring(from);
}

/** Where the comment that starts at the offset ends: before the line break of its row. */
function endOfComment(text: string, offset: number): number {
    const end = rowEnd(text, offset);
    return text[end - 1] === '\r' ? end - 1 : end;
}

/** A first row that turns the reading of the file off. */
const DISABLE_PARSING = '# mythicscribe-disable file-parsing';

/** Whether the first row of a text says that MythicScribe does not read the file. */
export function isParsingOff(text: string): boolean {
    return rowAt(text, 0) === DISABLE_PARSING;
}

// --- The line comment ---

/** The tag of a comment row that silences Checks on the rows below it. */
const DISABLE_NEXT_LINE = 'mythicscribe-disable-next-line';

/** A line comment: its `#`, the tag, then names after a blank, or nothing. */
const LINE_COMMENT = new RegExp(String.raw`^[ \t]*#[ \t]*${DISABLE_NEXT_LINE}(?:[ \t](.*))?$`);

/** The words between the commas and blanks of a list of names. */
function namesIn(list: string): string[] {
    return list.split(/[\s,]+/).filter((name) => name !== '');
}

/** Whether a character parts two names: a comma or a blank. */
function isSeparator(char: string): boolean {
    return char === ',' || char.trim() === '';
}

/** The names that a line comment gives, as written, or undefined for a row that is none. */
function lineCommentNames(row: string): string[] | undefined {
    const match = LINE_COMMENT.exec(row);
    return match ? namesIn(match[1] ?? '') : undefined;
}

/** A line comment of a text: the names it gives, and the rows it covers, `first` to `last`. */
export interface LineComment {
    names: string[];
    first: number;
    last: number;
}

/**
 * Each line comment of a text, on its own row, and the rows it covers: the next row that is no
 * comment row, and when that row starts an entry of a list, such as a Mechanic line that spans
 * several rows, every row of the entry.
 */
export function lineComments(text: string): LineComment[] {
    if (!text.includes(DISABLE_NEXT_LINE)) {
        return [];
    }
    const rows = rowsOf(text);
    const found: LineComment[] = [];
    rows.forEach((row, index) => {
        const names = lineCommentNames(row);
        if (!names) {
            return;
        }
        let first = index + 1;
        while (first < rows.length && isCommentRow(rows[first])) {
            first++;
        }
        if (first < rows.length) {
            found.push({ names, first, last: lastRowOfEntry(rows, first) });
        }
    });
    return found;
}

/**
 * A scalar without the quotes around it, if it has them. A `''` in single quotes is one `'`; the
 * escapes of double quotes are kept as written.
 */
export function unquoted(scalar: string): string {
    const quote = scalar[0];
    if (!isQuote(quote) || scalar.length < 2 || !scalar.endsWith(quote)) {
        return scalar;
    }
    const inner = scalar.slice(1, -1);
    return quote === "'" ? inner.replace(/''/g, "'") : inner;
}

/** What a stretch of a text that starts at `at` says without the blanks around it, and where. */
export function trimmedWord(stretch: string, at: number): Word {
    return { text: stretch.trim(), start: at + stretch.length - stretch.trimStart().length };
}

/** Whether a row starts an entry of a list: a `-`, then a blank or nothing. */
function startsEntry(row: string, indent = indentOf(row)): boolean {
    return row[indent] === '-' && /^\s?$/.test(row.charAt(indent + 1));
}

/** Whether a row starts an entry whose dash is no deeper than the indent. */
export function startsEntryWithin(row: string, indent: number): boolean {
    const dash = indentOf(row);
    return dash <= indent && startsEntry(row, dash);
}

/** Whether the dash of a row's entry has a value already, with a blank after it. */
function dashHasValue(row: string): boolean {
    return /^\s*-\s*\S+\s/.test(row);
}

/**
 * What goes before a value written after the dash of an entry, from the row and the row up to the
 * cursor: a space if the cursor is just after the dash, else nothing. `undefined` if the last
 * symbol before the cursor, blanks aside, is no dash, or the dash has a value already.
 */
export function spaceAfterDash(row: string, before: string): string | undefined {
    if (dashHasValue(row) || /([^\w\s:])[\w\s:]*$/.exec(before)?.[1] !== '-') {
        return undefined;
    }
    return spaceToAdd(before);
}

/** The space that a value needs before it, after the row up to the cursor: one just after a dash. */
export function spaceToAdd(before: string): string {
    return before.endsWith('-') ? ' ' : '';
}

/**
 * Whether the cursor is at the first word after the dash that starts a row, from the row and the
 * row up to the cursor: before the word or in it, whatever its characters, with nothing after it.
 */
export function isAtFirstWord(row: string, before: string): boolean {
    return /^\s*-\s*\S*$/.test(before) && !dashHasValue(row);
}

/**
 * Where the value of a completion that is written at an offset ends: at a blank, or at a character
 * that no such value has.
 */
export function endOfValue(text: string, offset: number): number {
    const length = text.substring(offset).search(/[\s,;"'=<>()[\]{}|&\\]/);
    return length === -1 ? text.length : offset + length;
}

/**
 * Where the value of a completion ends where a blank is a part of it, as in `Skeleton King`: before
 * the blanks that end the row or come before its comment, or at a character that no such value has.
 */
export function endOfWholeValue(text: string, offset: number): number {
    const row = blankComments(rowAt(text, offset)).substring(offset - rowStart(text, offset));
    const [value] = /^[^,;"'=<>()[\]{}|&]*/.exec(row)!;
    return offset + value.trimEnd().length;
}

/** Whether a row holds nothing but blanks, or a comment. */
function isBlankOrComment(row: string): boolean {
    return row.trim() === '' || isCommentRow(row);
}

/**
 * The last row of the entry that starts at a row: the last row indented deeper than its `-`
 * before a row that is not. A row that starts no entry is its own last row.
 */
function lastRowOfEntry(rows: string[], first: number): number {
    if (!startsEntry(rows[first])) {
        return first;
    }
    const indent = indentOf(rows[first]);
    let last = first;
    for (let index = first + 1; index < rows.length; index++) {
        if (isBlankOrComment(rows[index])) {
            continue;
        }
        if (indentOf(rows[index]) <= indent) {
            break;
        }
        last = index;
    }
    return last;
}

/**
 * The row where the entry that holds a row starts: the farthest row above it, or the row itself,
 * that starts an entry with every row from it down to the row indented deeper than its `-`. A
 * row in no entry, such as a key, is its own first row.
 */
function firstRowOfEntry(rows: string[], row: number): number {
    let first = row;
    let indent = startsEntry(rows[row]) ? indentOf(rows[row]) : Infinity;
    const deepest = indentOf(rows[row]);
    for (let index = row - 1; index >= 0; index--) {
        const above = rows[index];
        if (isBlankOrComment(above) || indentOf(above) >= Math.min(indent, deepest)) {
            continue;
        }
        if (!startsEntry(above)) {
            break;
        }
        first = index;
        indent = indentOf(above);
    }
    return first;
}

/** Text to put in at an offset. */
export interface Insertion {
    offset: number;
    text: string;
}

/**
 * What silences a Check on the row of an offset, as ESLint's quick fix does: the name added to
 * the line comment just above the entry that holds the row, or else a line comment that names
 * it, on a new row above the entry, at its indent. Nothing on a comment row, such as that of a
 * comment Link: a line comment covers no comment row.
 */
export function silenceCheck(text: string, offset: number, check: Check): Insertion | undefined {
    const rows = rowsOf(text);
    const row = rangesOf(text)(offset, offset).start.line;
    if (isCommentRow(rows[row])) {
        return undefined;
    }
    const starts = lineStarts(text);
    const first = firstRowOfEntry(rows, row);
    for (let above = first - 1; above >= 0 && isCommentRow(rows[above]); above--) {
        if (lineCommentNames(rows[above])?.length) {
            return { offset: starts[above] + rows[above].trimEnd().length, text: `, ${check}` };
        }
    }
    const indent = rows[first].substring(0, indentOf(rows[first]));
    const lineBreak = text.includes('\r\n') ? '\r\n' : '\n';
    return { offset: starts[first], text: `${indent}${lineCommentFor(check)}${lineBreak}` };
}

/** The line comment that silences a Check. */
export function lineCommentFor(check: Check): string {
    return `# ${DISABLE_NEXT_LINE} ${check}`;
}

/**
 * Where the name of a line comment at the character of the row starts and ends, and the other
 * names that the comment gives. The name runs to the next comma or blank. Undefined unless the
 * row is a line comment and the character is after its tag and a blank: at the start of a name,
 * or in one.
 */
export function lineCommentNameAt(
    row: string,
    character: number
): { start: number; end: number; others: string[] } | undefined {
    const written = LINE_COMMENT.exec(row.substring(0, character))?.[1];
    if (written === undefined) {
        return undefined;
    }
    let typed = written.length;
    while (typed > 0 && !isSeparator(written[typed - 1])) {
        typed--;
    }
    const rest = /^[^\s,]*/.exec(row.substring(character))![0];
    return {
        start: character - (written.length - typed),
        end: character + rest.length,
        others: [
            ...namesIn(written.substring(0, typed)),
            ...namesIn(row.substring(character + rest.length)),
        ],
    };
}

// --- Nodes ---

/** The words of the name of a Node after the first, each with the blanks before it. */
const MORE_WORDS = String.raw`(?:[ \t]+[\w-]+)`;

const NODE_NAME = new RegExp(String.raw`^[\w-]+${MORE_WORDS}*$`);

/** Whether a text can name a Node: words of word characters and `-`, as `Skeleton King`. */
export function isNodeName(text: string): boolean {
    return NODE_NAME.test(text);
}

/** Whether a name can be written where a blank ends it, as after `skill:` or in a drop. */
export function hasNoBlank(name: string): boolean {
    return !/\s/.test(name);
}

/**
 * A key in the first column starts a Node. It can be in quotes, and have a namespace. One with
 * blanks in it ends with a `:` and a blank, as YAML asks, and starts with no dash of an entry.
 */
const NODE_KEY = new RegExp(
    String.raw`^(["']?)((?:[\w-]+:)?)([\w-]+(?=\1:)|(?!-[ \t])[\w-]+${MORE_WORDS}+(?=\1:(?:\s|$)))`,
    'gm'
);

/**
 * The name of each key in the first column of a text, without the quotes around it and without its
 * namespace, as `foo` of `namespace:foo:`: a Node starts at its row.
 */
export function nodeKeys(text: string): Word[] {
    return [...text.matchAll(NODE_KEY)].map((match) => ({
        text: match[3],
        start: match.index + match[1].length + match[2].length,
    }));
}

/** Where a Node is in the text. */
export interface NodePlace {
    /** Where it starts: at its description, or at the row of its key if it has none. */
    start: number;
    /** Where the row of its key starts: before the key, with its namespace and its quote. */
    keyRow: number;
    /** Its name: its key, without the quotes around it and without its namespace. */
    key: Word;
    /** Where it ends: at the end of the last row before the next Node. */
    end: number;
}

/**
 * Each Node of a text. A Node starts at a key in the first column, with the comment rows in the
 * first column just above it, and ends where the next one starts.
 */
export function nodePlaces(text: string): NodePlace[] {
    const keys = nodeKeys(text);
    const rowsOfKeys = keys.map(({ start }) => rowStart(text, start));
    const starts = rowsOfKeys.map((start) => descriptionStart(text, start));
    return keys.map((key, index) => ({
        start: starts[index],
        keyRow: rowsOfKeys[index],
        key,
        end: index + 1 < keys.length ? endOfRowBefore(text, starts[index + 1]) : text.length,
    }));
}

/** Where the comment rows in the first column just above a row start, or the row if none. */
function descriptionStart(text: string, start: number): number {
    while (start > 0) {
        const above = rowStart(text, start - 1);
        if (!startsComment(text, above)) {
            break;
        }
        start = above;
    }
    return start;
}

/** Where the row before the row that starts at `start` ends, before its line break. */
function endOfRowBefore(text: string, start: number): number {
    return text[start - 2] === '\r' ? start - 2 : start - 1;
}

/** Turns offsets of a text into ranges, as a document of that text would. */
export function rangesOf(text: string): (start: number, end: number) => Range {
    const starts = lineStarts(text);
    const positionAt = (offset: number): Position => {
        let low = 0;
        let high = starts.length - 1;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (starts[middle] <= offset) {
                low = middle;
            } else {
                high = middle - 1;
            }
        }
        return Position.create(low, offset - starts[low]);
    };
    return (start, end) => Range.create(positionAt(start), positionAt(end));
}
