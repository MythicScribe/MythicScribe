/**
 * The one reader of a mechanic line, such as `- damage{amount=1} @Self ~onTimer ?incombat`.
 * It reads plain text and says what the cursor is on: which object, of which Object type,
 * which attribute, and whether it is on a name or a value. It reads unfinished lines too.
 */
import { type ObjectTypeId, type Sign, signOf } from '@core/datasets/objectTypes';
import { MythicAttribute, MythicMechanic } from '@core/datasets/ScribeMechanic';
import type { NodesInUse } from '@core/mythicnodes/nodesInUse';
import type { FileTypeInfo } from '@core/fileType';
import { KeyNames } from '@core/schemas/keyNames';
import { findKeys, keyOfLine, type SchemaKey, spellingsIn } from '@core/schemas/schemaElement';
import {
    blankComments,
    blankPlaces,
    blankQuotesOfEntries,
    blanksReadBefore,
    commentAfter,
    endOfSpaces,
    lineStarts,
    type NodePlace,
    nodePlaces,
    rowEnd,
    rowsOf,
    rowStart,
    saidInEntry,
    startOfEntryText,
    textOfEntry,
    type TextPlace,
    trimmedWord,
    type Word,
} from '@core/textPlaces';
import { datasetsInUse } from '@core/datasets/datasetsInUse';
import { drawsFromEveryNodeOf } from '@core/datasets/composedEnums';
import {
    type BadStyle,
    blanksBeforeBraces,
    dashWithNoBlank,
    keyInAnotherCase,
    type PlacedBadStyle,
} from '@core/badStyle';
import {
    countsParentheses,
    droppedFor,
    droppedForQuote,
    type DroppedText,
    pairsQuotes,
    type Parenthesis,
    WordsOfLine,
} from '@core/droppedText';

/**
 * The Object type of the lines under a key, whose entries start with one of it, or undefined if
 * they are not mechanic lines, or the section has the key in another case too and that one is read.
 * `spellings`: see `KeyNames.find`.
 */
export type LinesOfKey = (
    key: string,
    spellings?: () => readonly string[]
) => ObjectTypeId | undefined;

/** A mechanic, targeter, trigger, condition and so on, that a line names. */
export interface LineObject {
    /** As written, without its sign or a trigger's argument. */
    name: string;
    /** Unknown for the first word of an entry under a key that holds no mechanic lines. */
    type?: ObjectTypeId;
    /** What starts it, such as `@`: none for the first word of an entry, or in a group. */
    sign?: Sign;
    /** The sign of the group that it is in, such as `?` in `?(day && night)`. */
    groupSign?: Sign;
    /** What the dataset says about it, if it knows the name. */
    mechanic?: MythicMechanic;
    /** The metaskill that a `skill:Name` or `meta:Name` names, as `Name`, Lambda Mechanic or not. */
    metaskill?: string;
    /**
     * Set when the metaskill is a Lambda Mechanic: `mechanic` is then the Lambda Mechanic itself,
     * not the plain `skill`.
     */
    lambda?: true;
    /** Where the name starts and ends in the text. */
    start: number;
    end: number;
}

interface LineAttribute {
    name: string;
    /** What the dataset says about it, if it knows the object and the name. */
    attribute?: MythicAttribute;
    /** Where the name starts and ends in the text. */
    start: number;
    end: number;
}

/** An attribute written in the braces of an object, with its value. */
interface WrittenAttribute {
    name: string;
    /** Where the name starts in the text. */
    nameStart: number;
    /** What the dataset says about it, if it knows the object and the name. */
    attribute?: MythicAttribute;
    /** As MythicMobs reads it: without the blanks around it, and the quotes if it has them. */
    value: string;
    /** Where the value starts and ends in the text, quotes included. */
    start: number;
    end: number;
}

/** An object of a Mechanic line with braces, and the attributes written in them, in order. */
export interface ObjectAttributes {
    object: LineObject;
    attributes: WrittenAttribute[];
}

/**
 * The value of an attribute of the object, by any of its names: as written, or else its default
 * value in the Datasets. An object that no Dataset knows has the attributes written by the name,
 * whatever the capital letters. Of a name written twice, the last value, as MythicMobs keeps one
 * for each name; of two Aliases, that of the one written first, as no Dataset says which it takes.
 */
export function attributeValueOf(
    { object, attributes }: ObjectAttributes,
    name: string
): string | undefined {
    const known = object.mechanic?.getAttributeByName(name);
    const first = attributes.find((attribute) =>
        known ? attribute.attribute === known : isSameName(attribute.name, name)
    );
    const written =
        first && attributes.filter((attribute) => isSameName(attribute.name, first.name)).at(-1);
    return written?.value ?? known?.default_value ?? undefined;
}

/** An attribute that its object has more than once, by its name or by another Alias. */
interface RepeatedAttribute extends WrittenAttribute {
    /** The Alias before it that is the same attribute: none where its own name comes again later. */
    aliasBefore?: string;
}

/**
 * The attributes that the object has more than once, in its order. MythicMobs keeps one value for
 * each name, in any case, the last: each before it is one of these. Of the names it keeps, it uses
 * one Alias of an attribute alone: each after the first is one, if the Datasets know the attribute.
 * A name that two attributes have tells of neither, as each can take a name of its own.
 */
export function repeatedAttributes({ object, attributes }: ObjectAttributes): RepeatedAttribute[] {
    const last = new Map(attributes.map(({ name }, index) => [name.toLowerCase(), index]));
    const aliases = new Map<MythicAttribute, string[]>();
    const isOfOne = (name: string) => object.mechanic?.attributesNamed(name).length === 1;
    return attributes.flatMap((written, index) => {
        const { name, attribute } = written;
        if (last.get(name.toLowerCase()) !== index) {
            return [written];
        }
        if (!attribute) {
            return [];
        }
        const before = aliases.get(attribute) ?? [];
        aliases.set(attribute, [...before, name]);
        const aliasBefore = before.length > 0 && isOfOne(name) ? before.find(isOfOne) : undefined;
        return aliasBefore === undefined ? [] : [{ ...written, aliasBefore }];
    });
}

/** Whether two names of attributes are one to MythicMobs: whatever their capital letters. */
function isSameName(name: string, other: string): boolean {
    return name.toLowerCase() === other.toLowerCase();
}

/** What is at a place of a mechanic line. */
export interface MechanicLineHere {
    /** The key above the line, if there is one. */
    key?: string;
    /** What the key above holds; mechanics in the inline skill that a condition casts. */
    lines?: ObjectTypeId;
    /**
     * What the cursor is on: the name of an object (also where a name can start), the name
     * of an attribute, a value, or something else of the line.
     */
    on: 'object' | 'attribute' | 'value' | 'line';
    /** The object whose name the cursor is on, or in whose braces it is. */
    object?: LineObject;
    /** The attribute whose name or value the cursor is on. */
    attribute?: LineAttribute;
    /**
     * On a word of the value: where the word starts. Any word, not only the first of an entry: `2`
     * in `Foo 2,Bar`. Blanks, a `,`, quotes, brackets and braces end a word. In quotes, or in
     * brackets or braces that are not of an object, it is where one starts, written or not: after
     * the last blank or `,`, or at their start.
     */
    valueWordStart?: number;
    /**
     * In a list in a value, such as `conditions=[ - ... ]`: what its entries are, if they are
     * objects, and the attribute, if the dataset knows it. See `Reader.listType`. Also in the inline
     * skill that a condition casts, which `isCast` says.
     */
    list?: { type?: ObjectTypeId; attribute?: MythicAttribute; isCast?: true };
    /**
     * Outside braces: the objects that the entry the cursor is in names before the word at the
     * cursor, such as the mechanic, the targeter and the conditions.
     */
    objects?: LineObject[];
    /** In a group, such as `?(day && night)`, but not in the braces there: the sign of the group. */
    groupSign?: Sign;
    /** Outside braces: whether a `(` before it is not closed yet, where conditions can be joined. */
    isInParentheses?: true;
}

/** The prefixes of a mechanic name that calls a metaskill, in lower case. */
const metaskillPrefixes = ['skill:', 'meta:'];
const metaskillPrefix = new RegExp(`^(?:${metaskillPrefixes.join('|')})`, 'i');

/**
 * The prefix `skill:` or `meta:`, in lower case, that a mechanic name has at its start in any case.
 * Undefined for a name with neither.
 */
export function metaskillPrefixOf(name: string): string | undefined {
    return metaskillPrefix.exec(name)?.[0].toLowerCase();
}

/**
 * The metaskill that a mechanic name names after its prefix `skill:` or `meta:`, as `Fire` in
 * `meta:Fire`: MythicMobs reads `meta:Name`, in any case, as `skill:Name`. Undefined for a name
 * with neither prefix at its start.
 */
export function metaskillOf(name: string): string | undefined {
    const prefix = metaskillPrefixOf(name);
    return prefix === undefined ? undefined : name.substring(prefix.length);
}

/**
 * The mechanic names that call a metaskill, in lower case, as `skill:fire` and `meta:fire` for
 * `Fire`: those that {@link metaskillOf} reads as naming it, in any case.
 */
export function metaskillCalls(metaskill: string): string[] {
    return metaskillPrefixes.map((prefix) => prefix + metaskill.toLowerCase());
}

/**
 * The keys that hold lines of an Object type in a file of the type: only what its Schema
 * says. A file with no type has none.
 */
export function keysOfLines(
    type: Pick<FileTypeInfo, 'lineKeys'> | null | undefined,
    lines: ObjectTypeId
): string[] {
    return type ? type.lineKeys(lines) : [];
}

/**
 * What the lines under a key are in a file of the type, by the Datasets in use now: ask it again for
 * each reading. Of a key that holds lines of two Object types, the first. See `keysOfLines`. The key
 * is in any case, as `schemas/keyNames.ts` says.
 */
export function linesOfKeys(type?: Pick<FileTypeInfo, 'lineKeys'> | null): LinesOfKey {
    const linesByKey = new Map<string, ObjectTypeId>();
    for (const lines of datasetsInUse().objectTypes.ids()) {
        for (const key of keysOfLines(type, lines)) {
            if (!linesByKey.has(key)) {
                linesByKey.set(key, lines);
            }
        }
    }
    const names = new KeyNames(linesByKey.keys());
    return (key, spellings) => {
        const found = names.find(key, spellings);
        return found?.read === key ? linesByKey.get(found.name) : undefined;
    };
}

/**
 * What is at `offset` of a mechanic line of the text. The line is read from the key above
 * it, so it may span several rows. Undefined on the key itself.
 */
export function readMechanicLine(
    text: string,
    offset: number,
    linesOf: LinesOfKey,
    nodes: NodesInUse
): MechanicLineHere | undefined {
    const start = listStart(text, offset, rowOf(text, rowStart(text, offset)));
    if (!start) {
        return undefined;
    }
    const list = openList(text, start, offset, linesOf, nodes);
    return {
        ...list.about,
        ...list.reader.here(offset),
        ...(list.reader.isInCastSkill && { lines: 'mechanic' as const }),
    };
}

/**
 * A bracket, the `=` after the name of an attribute, the `;` after its value, or the dash of an
 * entry of a list in a value.
 */
type PartChar = '{' | '}' | '[' | ']' | '=' | ';' | '-';

const PART_CHARS: ReadonlySet<string> = new Set<PartChar>(['{', '}', '[', ']', '=', ';', '-']);
const isPartChar = (char: string): char is PartChar => PART_CHARS.has(char);

/** A character that gives a Mechanic line its shape. */
export interface LinePart {
    char: PartChar;
    at: number;
    /**
     * What it is of: the attributes of an object, a list in a value, or else a text. The brackets of
     * the inline skill that a condition casts are of a `cast`, and its dashes of a `list`.
     */
    of: 'attributes' | 'list' | 'cast' | 'text';
}

/**
 * The parts of a Mechanic line, on one row and without the dash before it, in its order. The
 * braces after any word hold attributes here, whether or not the word names an object. A bracket in
 * a text in quotes (`quotedTexts`), or with no partner in the braces, brackets or line around it, is
 * none: it is a part of a text. One that an unfinished line does not close yet is one. The dash of an
 * entry that a `<#>` comments out is where the `<#>` starts: the two stay together.
 */
export function partsOfLine(line: string, nodes: NodesInUse, lines?: ObjectTypeId): LinePart[] {
    const parts: LinePart[] = [];
    const listeners: Listeners = { part: (part) => parts.push(part) };
    const shape = withoutLoneSigns(textsHidden(line));
    const reader = new Reader(shape, 0, line.length, nodes, lines, listeners, true);
    reader.readTo(line.length);
    return parts;
}

/** A text in quotes on a Mechanic line, with its quotes, and what is between them. */
interface QuotedText extends TextPlace {
    inner: TextPlace;
}

/** The quotes of a Mechanic line. */
interface LineQuotes {
    /** The texts in quotes, in the order of the line: of one that holds another, the outer alone. */
    texts: QuotedText[];
    /** The quotes with no partner, in none of the texts: the last of each kind at most. */
    lone: TextPlace[];
}

/** The quotes of a Mechanic line, in the order in which MythicMobs pairs them up. */
const QUOTES = [/"/g, /'/g];
/** The same in an entry in the `'` of YAML, where `''` is one `'`. */
const QUOTES_IN_SINGLE = [/"/g, /''/g];
/** The layout also keeps a text in backticks, which are letters to MythicMobs. */
const QUOTES_OF_LAYOUT = [...QUOTES, /`/g];

/** Those of the places that are in none of the texts, both in the order of the line. */
function outside<T extends TextPlace>(places: T[], texts: TextPlace[]): T[] {
    let next = 0;
    return places.filter(({ start }) => {
        while (next < texts.length && texts[next].end <= start) {
            next++;
        }
        return next === texts.length || start < texts[next].start;
    });
}

/**
 * The quotes of a Mechanic line, paired up as MythicMobs does over the whole line, wherever they are:
 * those of the first kind from the left, then those of the next kind that are in none of its texts.
 */
function quotesOf(line: string, kinds: readonly RegExp[] = QUOTES): LineQuotes {
    let texts: QuotedText[] = [];
    let lone: TextPlace[] = [];
    for (const kind of kinds) {
        const places = [...line.matchAll(kind)].map(({ 0: quote, index: start }) => ({
            start,
            end: start + quote.length,
        }));
        const quotes = outside(places, texts);
        const found: QuotedText[] = [];
        for (let i = 1; i < quotes.length; i += 2) {
            const [opening, closing] = [quotes[i - 1], quotes[i]];
            const inner = { start: opening.end, end: closing.start };
            found.push({ start: opening.start, end: closing.end, inner });
        }
        texts = [...outside(texts, found), ...found].sort((a, b) => a.start - b.start);
        lone = [...outside(lone, found), ...quotes.slice(found.length * 2)];
    }
    return { texts, lone };
}

/**
 * The texts in quotes of a Mechanic line, with their quotes, in its order, for its layout: those of
 * MythicMobs, and those in backticks, which the layout leaves as written too.
 */
export function quotedTexts(line: string): TextPlace[] {
    return quotesOf(line, QUOTES_OF_LAYOUT).texts;
}

/**
 * The quotes of a Mechanic line as MythicMobs reads it, in an entry in the quotes of YAML, if it is in
 * some. What is after a `"` with no partner is the text of that one before the `'` are paired up, so
 * none is there.
 */
function quotesRead(line: string, around: '"' | "'" | undefined): LineQuotes {
    const kinds = around === "'" ? QUOTES_IN_SINGLE : QUOTES;
    const [double] = quotesOf(line, kinds.slice(0, 1)).lone;
    if (!double) {
        return quotesOf(line, kinds);
    }
    const before = quotesOf(line.substring(0, double.start), kinds);
    return { texts: before.texts, lone: [...before.lone, double] };
}

/** The value of an attribute without its quotes, as MythicMobs reads it: those of one text around it all. */
function withoutQuotes(value: string): string {
    if (!/^(["'])[^]*\1$/.test(value)) {
        return value;
    }
    const [{ end, inner }] = quotesOf(value).texts;
    return end === value.length ? value.substring(inner.start, inner.end) : value;
}

/** The texts in quotes of the lines of a stretch that have a `'`, by where their two quotes start. */
type TextsByQuote = ReadonlyMap<number, QuotedText>;

const NO_TEXTS: TextsByQuote = new Map();

/**
 * The texts in quotes of each Mechanic line with a `'` from `start` to `end`, where no key is: a line
 * is an entry with all its rows, as YAML gives it. In one with no `'`, each `"` pairs up with the next
 * one, which needs no search before the reading. `written`: see {@link Reader}. The `'` that a line
 * starts with is YAML's, whether or not it closes on its row, so in that line `''` is a quote.
 */
function textsByQuote(text: string, written: string, start: number, end: number): TextsByQuote {
    if (!text.substring(start, end).includes("'")) {
        return NO_TEXTS;
    }
    const texts = new Map<number, QuotedText>();
    for (const { start: from, end: to } of linesIn(text, start, end)) {
        if (!text.substring(from, to).includes("'")) {
            continue;
        }
        const value = startOfEntryText(written, from);
        const isInSingle = written[value] === "'";
        const first = isInSingle ? value + 1 : from;
        const line = text.substring(first, to);
        for (const found of quotesRead(line, isInSingle ? "'" : undefined).texts) {
            const inner = { start: first + found.inner.start, end: first + found.inner.end };
            const quoted = { start: first + found.start, end: first + found.end, inner };
            texts.set(quoted.start, quoted);
            texts.set(inner.end, quoted);
        }
    }
    return texts;
}

/**
 * Where the `\\` of each `\\"` is, from `start` to `end`, in an entry that is a scalar in the `"` of
 * YAML: YAML takes it away, so it is no part of the line. `written`: see {@link Reader}.
 */
function escapesIn(text: string, written: string, start: number, end: number): ReadonlySet<number> {
    const escapes = new Set<number>();
    if (!text.substring(start, end).includes('\\"')) {
        return escapes;
    }
    for (const line of linesIn(text, start, end)) {
        const value = startOfEntryText(written, line.start);
        if (written[value] !== '"' || text[value] === '"') {
            continue;
        }
        let at = text.indexOf('\\"', value);
        for (; at !== -1 && at < line.end; at = text.indexOf('\\"', at + 1)) {
            escapes.add(at);
        }
    }
    return escapes;
}

/** The lines from `start` to `end`, where no key is: an entry with all its rows each, but the first. */
function linesIn(text: string, start: number, end: number): TextPlace[] {
    const lines: TextPlace[] = [];
    let from = start;
    let indent = Infinity;
    for (let at = rowEnd(text, start) + 1; at < end; at = rowEnd(text, at) + 1) {
        const row = text.substring(at, rowEnd(text, at));
        if (startsEntryWithin(row, indent)) {
            lines.push({ start: from, end: at });
            from = at;
            indent = row.length - row.trimStart().length;
        }
    }
    lines.push({ start: from, end });
    return lines;
}

/**
 * What each quote with no partner of the lines from `start` to `end` makes MythicMobs drop, in their
 * order: none where only blanks are after it. YAML's quotes are no part of the line, also where they
 * close on a later row. `blanked`: the text without its comments.
 */
function droppedForQuotes(
    text: string,
    blanked: string,
    start: number,
    end: number
): DroppedText[] {
    return linesIn(blanked, start, end).flatMap((place) => {
        if (!/["']/.test(blanked.substring(place.start, place.end))) {
            return [];
        }
        const start = startOfEntryText(text, place.start);
        const entry = blanked.substring(place.start, start).includes('-')
            ? textOfEntry(text, blanked, start, place.end)
            : undefined;
        if (!entry) {
            return [];
        }
        const { line, quote } = entry;
        const written = quote === '"' ? '\\"' : '"';
        return quotesRead(line, quote)
            .lone.filter((lone) => line.substring(lone.end).trim() !== '')
            .map((lone) => {
                const kind = line[lone.start] === '"' ? '"' : "'";
                const place = { start: entry.start + lone.start, end: entry.start + lone.end };
                const cutEnd = quote ? undefined : endOfCutText(text, blanked, place.end, kind);
                const cutEntry =
                    cutEnd === undefined ? undefined : text.substring(entry.start, cutEnd);
                return droppedForQuote(place, kind, written, cutEntry);
            });
    });
}

/**
 * Where the row of a quote with no partner ends, if a comment starts on it that has one: the author
 * takes the ` #` for a part of the text. Not after a `}`, where the text has ended.
 */
function endOfCutText(
    text: string,
    blanked: string,
    from: number,
    quote: string
): number | undefined {
    const comment = commentAfter(text, blanked, from);
    const end = rowEnd(text, from);
    return comment !== undefined &&
        !text.substring(from, comment).includes('}') &&
        text.substring(comment, end).includes(quote)
        ? end
        : undefined;
}

/** Whether a row starts an entry whose dash is no deeper than the indent. */
function startsEntryWithin(row: string, indent: number): boolean {
    const content = row.trimStart();
    return /^-(\s|$)/.test(content) && row.length - content.length <= indent;
}

/** The line, as long as it is, with letters in place of what its texts in quotes hold. */
export function textsHidden(line: string): string {
    let hidden = '';
    let from = 0;
    for (const { start, end } of quotedTexts(line)) {
        hidden += line.substring(from, start + 1) + 'x'.repeat(end - start - 2);
        from = end - 1;
    }
    return hidden + line.substring(from);
}

/** A line whose texts are hidden, with a letter in place of each quote and bracket with no partner. */
function withoutLoneSigns(line: string): string {
    const lone = quotesOf(line).lone.map(({ start }) => start);
    const open: { closer: string; at: number }[] = [];
    const waiting = new Map([
        ['}', 0],
        [']', 0],
    ]);
    for (let at = 0; at < line.length; at++) {
        const char = line[at];
        const count = waiting.get(char);
        if (char === '{' || char === '[') {
            const closer = char === '{' ? '}' : ']';
            open.push({ closer, at });
            waiting.set(closer, waiting.get(closer)! + 1);
        } else if (count === 0) {
            lone.push(at);
        } else if (count !== undefined) {
            // The brackets opened since its partner have none.
            let last = open.pop()!;
            for (; last.closer !== char; last = open.pop()!) {
                lone.push(last.at);
                waiting.set(last.closer, waiting.get(last.closer)! - 1);
            }
            waiting.set(char, count - 1);
        }
    }
    if (lone.length === 0) {
        return line;
    }
    const chars = line.split('');
    lone.forEach((at) => (chars[at] = 'x'));
    return chars.join('');
}

/** A key, where its row starts, and where it ends in its row. */
interface KeyOfRow {
    name: string;
    at: number;
    end: number;
}

/** A row: where it starts, and the key it starts with, if it does. */
interface Row {
    start: number;
    key: ReturnType<typeof keyOfLine>;
}

function rowOf(text: string, start: number): Row {
    return { start, key: keyOfLine(text.substring(start, rowEnd(text, start))) };
}

/** Where the list of lines that holds an offset starts, and its key. */
interface ListStart {
    from: number;
    key?: string;
    /** Where the row of the key starts. */
    keyRow?: number;
    /** The key is on the row of the offset, which holds the list after it. */
    onRow: boolean;
}

/**
 * Where the list of lines that holds the offset of the row starts: after the key of the row, or
 * else below the key above the row. Undefined on the key of the row. {@link fileTextOf} reads the
 * same lists, each once.
 */
function listStart(text: string, offset: number, row: Row): ListStart | undefined {
    if (row.key) {
        return offset - row.start <= row.key.end
            ? undefined
            : { from: row.start + row.key.end + 1, key: row.key.name, onRow: true };
    }
    const key = keyAbove(text, row.start);
    return {
        from: key ? rowEnd(text, key.at) : 0,
        key: key?.name,
        keyRow: key?.at,
        onRow: false,
    };
}

/** A list of lines, read up to the word at an offset, and what `readMechanicLine` says of all of it. */
interface OpenList {
    reader: Reader;
    about: Pick<MechanicLineHere, 'key' | 'lines'>;
}

function openList(
    text: string,
    start: ListStart,
    offset: number,
    linesOf: LinesOfKey,
    nodes: NodesInUse
): OpenList {
    // Its rows as `fileTextOf` reads them: the partner of a quote may be on a row after the offset.
    const from = start.keyRow ?? start.from;
    const end = start.onRow ? rowEnd(text, offset) : keyRowBelow(text, offset);
    const rows = blankQuotesOfEntries(blankComments(text.substring(from, end)));
    const read = text.substring(0, from) + rows + text.substring(end);
    const readerOf = (lines?: ObjectTypeId) => {
        const reader = new Reader(read, start.from, end, nodes, lines, {}, false, text);
        reader.readTo(reader.endOfWord(offset));
        return reader;
    };
    // The value of a key on its own row, such as `Disguise: x{a=1}`, holds no lines.
    if (start.onRow) {
        return { reader: readerOf(), about: { key: start.key } };
    }
    const spellings = () => {
        const before = text.substring(0, start.keyRow);
        return spellingsIn(text)(rowsOf(before).length - 1);
    };
    const lines = start.key === undefined ? undefined : linesOf(start.key, spellings);
    return {
        reader: readerOf(lines),
        about: { key: start.key, lines },
    };
}

/** What a file type gives the reading of its text: its Schema, and its keys of Mechanic lines. */
type LinesFileType = Pick<FileTypeInfo, 'schema' | 'lineKeys'>;

/**
 * A word of the value of an attribute, as `readMechanicLine` says it (`valueWordStart`), up to the
 * first blank, where a blank, a `,` or the end of the value ends it.
 */
interface ValueWord extends Word {
    /** Whether it starts an entry of the value: past the blanks, a `=` or a `,` is before it. */
    startsEntry: boolean;
    /** What the dataset says about its attribute, if it knows the object and the name. */
    attribute?: MythicAttribute;
}

/** The word after a condition action, as `Foo` in `day 5 cast Foo`. */
interface ActionArgument extends Word {
    /** The Enum that it is a value of, if the Datasets say one of the action. */
    argumentEnum?: string;
}

/**
 * A file's text, read once: what the readings of a whole file ask of it, from one pass of the
 * reader. {@link fileTextOf} makes one for a read, which hands it on; none is kept across reads.
 */
export interface FileText<T extends LinesFileType = LinesFileType> {
    /** As written. */
    readonly text: string;
    readonly fileType: T;
    /** The Nodes in use that it is read with, whose Lambda Mechanics a Mechanic line can call. */
    readonly nodes: NodesInUse;
    /**
     * With each comment blanked (`blankComments`), which the rest is read from: an inline comment
     * before a value that goes on to another row hides that row's objects. So is each entry of an
     * inline skill that a `<#>` comments out.
     */
    readonly blanked: string;
    /** Each Node of the text (`nodePlaces`). */
    readonly nodePlaces: readonly NodePlace[];
    /** Each key of the text (`findKeys`), with its element in the Schema of the file type. */
    readonly keys: readonly SchemaKey[];
    /**
     * Every name that its Mechanic lines give an Object type, in the order of the text: the first
     * word of each entry, each word after a sign, such as `@targeter`, and the same in the lists of
     * a value. The conditions after a `&&` or `||` in no parentheses, which MythicMobs drops, are
     * none (`droppedText.ts`).
     */
    readonly objects: readonly LineObject[];
    /**
     * Each object of its Mechanic lines that has braces, with the attributes written in them, in
     * the order in which their braces close: an object in a list in a value, such as an inline
     * skill's mechanic, comes before the object whose value holds it. An object whose braces do
     * not close is left out.
     */
    readonly attributes: readonly ObjectAttributes[];
    /**
     * The argument of each condition action of its Mechanic lines, in the order of the text: `Foo`
     * of `day cast Foo`. An inline skill is none: what it holds is in the rest.
     */
    readonly actionArguments: readonly ActionArgument[];
    /**
     * Each word of the value of an attribute that a blank, a `,` or the end of the value ends, in
     * the order of the text: on the Mechanic lines, and wherever else `readMechanicLine` reads a
     * value, such as after a key on its row. A word that braces or a quote cut, as `Foo` of
     * `Foo{...}`, is none.
     */
    readonly valueWords: readonly ValueWord[];
    /**
     * What makes MythicMobs drop a part of a Mechanic line or of a line of conditions, those of the
     * lists of a value too, in the order of the text.
     */
    readonly droppedTexts: readonly DroppedText[];
    /**
     * What its keys, its Mechanic lines and its lines of conditions write in bad style, in the order
     * of the text.
     */
    readonly badStyles: readonly PlacedBadStyle[];
}

/**
 * The text of a file of the file type, read once with the Nodes in use. Each list of lines that
 * `readMechanicLine` reads is read once: the rows under each key, and the value after each key on
 * its row. Only the lists under a key that holds Mechanic lines give objects.
 */
export function fileTextOf<T extends LinesFileType>(
    text: string,
    fileType: T,
    nodes: NodesInUse
): FileText<T> {
    const blanked = blankComments(text);
    const file = {
        text,
        fileType,
        nodes,
        blanked,
        nodePlaces: nodePlaces(text),
        keys: findKeys(blanked, fileType.schema ?? {}, { nodes }),
        objects: [] as LineObject[],
        attributes: [] as ObjectAttributes[],
        actionArguments: [] as ActionArgument[],
        valueWords: [] as ValueWord[],
        droppedTexts: [] as DroppedText[],
        badStyles: [] as PlacedBadStyle[],
    };
    const linesOf = linesOfKeys(fileType);
    const starts = lineStarts(blanked);
    const spellings = spellingsIn(blanked);
    const keysByRow = new Map(file.keys.map((key) => [key.line, key]));
    const startOf = ({ line, start }: SchemaKey) => starts[line] + start;
    const keysAbove = ({ section }: SchemaKey): number[] => {
        const above = section === undefined ? undefined : keysByRow.get(section);
        return above ? [...keysAbove(above), startOf(above)] : [];
    };
    const commentedOut: TextPlace[] = [];
    const ofValues: Listeners = {
        valueWord: (word) => file.valueWords.push(word),
        commentedOut: (place) => commentedOut.push(place),
    };
    /** What the lines under a key tell. */
    const ofLines = (key?: SchemaKey): Listeners => ({
        ...ofValues,
        object: (object) => file.objects.push(object),
        braces: (object) => file.attributes.push(object),
        actionArgument: (argument) => file.actionArguments.push(argument),
        dropped: (dropped) => file.droppedTexts.push(dropped),
        badStyle: (badStyle) => {
            const under = key ? [...keysAbove(key), startOf(key)] : [];
            file.badStyles.push({ ...badStyle, under });
        },
    });
    const withoutQuotes = blankQuotesOfEntries(blanked);
    const read = (from: number, to: number, lines?: ObjectTypeId, key?: SchemaKey) => {
        const listeners = lines ? ofLines(key) : ofValues;
        const reader = new Reader(withoutQuotes, from, to, nodes, lines, listeners, false, text);
        reader.readTo(to);
        reader.finish();
    };
    const rowOfKey = (key: SchemaKey | undefined) => (key ? starts[key.line] : blanked.length);
    read(0, rowOfKey(file.keys[0]));
    file.keys.forEach((key, index) => {
        const row = rowOfKey(key);
        const endOfRow = rowEnd(blanked, row);
        if (key.right !== undefined) {
            const [start, end] = [startOf(key), row + key.end];
            const quote = blanked.substring(start, start + 1).replace(/[^"']/, '');
            const badStyle = keyInAnotherCase(start, end, key.right, quote);
            file.badStyles.push({ ...badStyle, under: keysAbove(key) });
        }
        read(row + key.end + 1, endOfRow);
        const lines = linesOf(key.name, () => spellings(key.line));
        read(endOfRow, rowOfKey(file.keys[index + 1]), lines, key);
    });
    file.blanked = blankPlaces(blanked, commentedOut);
    return file;
}

/** The nearest key in a row above the row that starts at `below`, read up from that row. */
function keyAbove(text: string, below: number): KeyOfRow | undefined {
    let end = below - 1;
    while (end > 0) {
        const start = rowStart(text, end);
        const key = keyOfLine(text.substring(start, end));
        if (key) {
            return { name: key.name, at: start, end: key.end };
        }
        end = start - 1;
    }
    return undefined;
}

/** Where the nearest key below the row of the offset has its row, or the end of the text. */
function keyRowBelow(text: string, offset: number): number {
    let start = rowEnd(text, offset) + 1;
    while (start < text.length) {
        const end = rowEnd(text, start);
        if (keyOfLine(text.substring(start, end))) {
            return start;
        }
        start = end + 1;
    }
    return text.length;
}

/**
 * Ends a word, a name or a value: all but the spaces are taken by the reader. So does a `'`, but only
 * one with a partner on its line.
 */
const STOPS = new Set('{}[]()|&;,="');
const isSpace = (char: string) => char === ' ' || char === '\t' || char === '\r' || char === '\n';
/** Any blank, as a space or a no-break space, which a word of a value ends at as well. */
const isBlank = (char: string) => char.trim() === '';

/** What opens a skipped part, and the character that closes it. */
const CLOSERS: ReadonlyMap<string, string> = new Map([
    ['{', '}'],
    ['[', ']'],
    ['"', '"'],
]);

/** What comments out an entry of an inline skill, before its dash. */
export const COMMENTS_OUT = '<#>';

/** Whether a metaskill of any name is a value of the Enum: an inline skill goes there too. */
export function takesAnyMetaskill(enumName: string | undefined): boolean {
    return (
        enumName !== undefined && drawsFromEveryNodeOf(datasetsInUse().enums, enumName, 'metaskill')
    );
}

/** Whether an object can have an action after it: a condition in a list of them or in a group. */
function canHaveAction({ type, sign }: LineObject): boolean {
    return type === 'condition' && !sign;
}

/** Whether a word is the priority of an entry of AI goals or AI targets: a number before its name. */
function isPriority(word: string, list: ListFrame): boolean {
    return (
        (list.type === 'aigoal' || list.type === 'aitarget') &&
        list.expectName &&
        list.objects.length === 0 &&
        /^\d+$/.test(word)
    );
}

/** What is read after a condition and its braces, or after a group, up to the next condition. */
interface AfterCondition {
    /** How many words have started, as MythicMobs splits them: each space starts one. */
    words: number;
    /** The action, the first word or the second one, and the Enum that its argument is a value of. */
    action?: { word: number; argumentEnum?: string };
}

/** Whether an action is just before the word that is read, which is then its argument. */
function isAfterAction(
    after: AfterCondition | undefined
): after is AfterCondition & Required<Pick<AfterCondition, 'action'>> {
    return after?.action !== undefined && after.action.word === after.words - 1;
}

/** A list of entries: the lines under a key, a list in a value, or the skill that a condition casts. */
interface ListFrame {
    kind: 'list';
    /** What the first word of an entry is. */
    type?: ObjectTypeId;
    /** Whether the next word is the name of an object of the type. */
    expectName: boolean;
    /** Ends at a `]`; the lines under a key end with the text. */
    nested: boolean;
    /** The attribute in whose value it is, if the dataset knows it. */
    attribute?: MythicAttribute;
    word?: Word;
    /** The objects of the entry that is read, up to its word. */
    objects: LineObject[];
    /** The group that the word is in, up to its last `)`. */
    group?: Group;
    /** How many `(` of the entry are not closed yet, outside braces. */
    open?: number;
    /** What is read after the last condition. */
    after?: AfterCondition;
    /** Whether it is the inline skill that a condition casts, as in `day cast [ - heal ]`. */
    isCast?: true;
    /**
     * The words of the entry that is read, for `Listeners.dropped`: with no such listener there are
     * none, and what follows a `&&` that MythicMobs drops is read as any other word.
     */
    words?: WordsOfLine;
}

/**
 * A group of conditions after a sign, such as `?(day && (night || raining))`. Its names are of the
 * sign's Object type, and start with no sign: MythicMobs reads one before the group alone.
 */
interface Group {
    sign: Sign;
    /** How many of its `(` are not closed yet. */
    open: number;
}

/** The braces of an object. */
interface ArgsFrame {
    kind: 'args';
    object?: LineObject;
    attribute?: LineAttribute;
    /** Where the value of `attribute` starts: just after its `=`. */
    valueStart?: number;
    /** The attributes whose values are read, for `Listeners.braces`. */
    written: WrittenAttribute[];
}

/** The value of an attribute, up to the next `;` or `}`. */
interface ValueFrame {
    kind: 'value';
    /** The attribute whose value it is, if the dataset knows it. */
    attribute?: MythicAttribute;
    word?: Word & { startsEntry: boolean };
    /** Whether it has more than spaces. */
    started: boolean;
    /** Whether a word starts an entry here: past the blanks, what is before is a `=` or a `,`. */
    entryNext: boolean;
}

/**
 * Text that is skipped up to its end: one in quotes, or braces that are not of an object. A text in
 * `'` in a word of a list is a part of the word, as in `skill:'My Skill'`.
 */
interface SkipFrame {
    kind: 'skip';
    /** The character that closes it, or, of a text whose quotes are known, where that is. */
    closer?: string;
    closesAt?: number;
    /** Where the word that is being skipped starts: after what opens it, a blank or a `,`. */
    wordStart: number;
    /** Where the braces start, if they are in no word of a list, as in `damage {a=1}`. */
    looseBraces?: number;
}

type Frame = ListFrame | ArgsFrame | ValueFrame | SkipFrame;

/** What a `Reader` tells as it reads. */
interface Listeners {
    /** Each object of a list, once its word ends, such as the mechanic and the targeter of an entry. */
    object?: (object: LineObject) => void;
    /** Each object with braces, once they close, with the attributes written in them. */
    braces?: (object: ObjectAttributes) => void;
    /** Each word of the value of an attribute that a blank, a `,` or the end of the value ends. */
    valueWord?: (word: ValueWord) => void;
    /** The argument of each condition action that has one, but an inline skill. */
    actionArgument?: (argument: ActionArgument) => void;
    /** Each part of the line. The dash of an entry commented out is at the `<#>` before it. */
    part?: (part: LinePart) => void;
    /** What makes MythicMobs drop a part of an entry, once the entry under the key ends. */
    dropped?: (dropped: DroppedText) => void;
    /** Each spelling of an entry that MythicMobs reads, but that is bad practice. */
    badStyle?: (badStyle: BadStyle) => void;
    /** Each entry of an inline skill that a `<#>` comments out, from there: of it, only parts are told. */
    commentedOut?: (place: TextPlace) => void;
}

/** Reads a mechanic line from its start, and keeps what it is in as a stack of frames. */
class Reader {
    private stack: Frame[];
    private at: number;
    /** Where the dash of the entry that is read stands. */
    private entryIndent = Infinity;
    /** The parentheses of the entry under the key that is read, for `Listeners.dropped`. */
    private parentheses: Parenthesis[] = [];
    /** What else MythicMobs drops of the entry, for the same. */
    private dropped: DroppedText[] = [];
    /** What the quotes of the lines not read to their end yet make it drop, for the same. */
    private droppedForQuotes: DroppedText[] = [];
    /** The entry that a `<#>` comments out, while it is read: where it ends, and its list. */
    private commentedOut?: { end: number; list: ListFrame };
    /** The texts in quotes of its lines, found before they are read. */
    private readonly texts: TextsByQuote;
    /** The characters of its lines that YAML takes away: see {@link escapesIn}. */
    private readonly escapes: ReadonlySet<number>;

    constructor(
        private readonly text: string,
        start: number,
        /** Where the last of its lines ends, also where it is read to a place before. */
        end: number,
        /** The Nodes in use, whose Lambda Mechanics a line can name. */
        private readonly nodes: NodesInUse,
        private readonly lines?: ObjectTypeId,
        private readonly listeners: Listeners = {},
        /**
         * Reads the line for its shape: in a value, the braces after any word are those of an
         * object, whether or not the word names one, and a `[` after a later `=` opens a list. The
         * line has no dash, so its first word is the name.
         */
        private readonly forShape = false,
        /** The text as written, where `text` has its comments and the quotes of entries blanked. */
        private readonly written = text
    ) {
        this.stack = [this.rootFrame()];
        this.at = start;
        this.texts = textsByQuote(text, written, start, end);
        this.escapes = escapesIn(text, written, start, end);
        if (listeners.dropped && pairsQuotes(lines)) {
            this.droppedForQuotes = droppedForQuotes(written, text, start, end);
        }
    }

    /** Where the word at the offset ends. */
    endOfWord(offset: number): number {
        const { text, texts, escapes } = this;
        let end = offset;
        while (
            end < text.length &&
            !isSpace(text[end]) &&
            !STOPS.has(text[end]) &&
            !texts.has(end) &&
            !escapes.has(end)
        ) {
            end++;
        }
        return end;
    }

    private rootFrame(): ListFrame {
        const { lines: type, forShape: expectName } = this;
        return { kind: 'list', type, expectName, nested: false, objects: [] };
    }

    private get top(): Frame {
        return this.stack[this.stack.length - 1];
    }

    /** What to tell of the objects that are read: nothing of those in an entry commented out. */
    private get ofObjects(): Omit<Listeners, 'part'> {
        return this.commentedOut ? {} : this.listeners;
    }

    readTo(end: number) {
        for (; this.at < end; this.at++) {
            if (this.commentedOut && this.at >= this.commentedOut.end) {
                this.stack.length = this.stack.indexOf(this.commentedOut.list) + 1;
                this.commentedOut = undefined;
            }
            const char = this.text[this.at];
            if (char === '\n') {
                this.newRow(end);
            } else if (!this.escapes.has(this.at)) {
                this.read(char, end);
            }
        }
    }

    /** Starts over if the next row is a new entry. */
    private newRow(end: number) {
        this.endWord();
        const next = this.at + 1;
        if (next >= end) {
            return;
        }
        const nextEnd = rowEnd(this.text, next);
        if (this.isNewEntry(this.text.substring(next, Math.min(nextEnd, end)))) {
            this.endEntry();
            this.stack = [this.rootFrame()];
        }
    }

    /** Whether a row starts an entry under the key, and not one of a list in a value. */
    private isNewEntry(row: string): boolean {
        return startsEntryWithin(row, this.entryIndent);
    }

    /**
     * Reads the start of an entry that a `<#>` comments out, up to its dash, if one is here. Its own
     * frame holds what is in it, for its shape, and goes with it: the entry before it may go on.
     */
    private startCommentedOut(list: ListFrame): boolean {
        const { text, at: start } = this;
        if (!text.startsWith(COMMENTS_OUT, start)) {
            return false;
        }
        const dash = endOfSpaces(text, start + COMMENTS_OUT.length);
        const end = text[dash] === '-' ? this.endOfCommentedOut(start, dash) : undefined;
        if (end === undefined) {
            return false;
        }
        this.endWord();
        this.tellPart('-', 'list');
        this.listeners.commentedOut?.({ start, end });
        this.stack.push({
            kind: 'list',
            type: list.type,
            expectName: true,
            nested: true,
            objects: [],
        });
        this.commentedOut = { end, list };
        this.at = dash;
        return true;
    }

    /**
     * Where the entry of an inline skill that is commented out ends: at the next `-` or `<#>` outside
     * braces and quotes, at the `]` of the list, or with a line that is not finished. Undefined where
     * MythicMobs does not comment it out: YAML keeps the break of a blank row, which stops it, unless
     * that row is the last of the list.
     */
    private endOfCommentedOut(start: number, dash: number): number | undefined {
        const { text } = this;
        const rowBreak = text.substring(start, dash).indexOf('\n');
        if (rowBreak !== -1 && this.isNewEntry(text.substring(start + rowBreak + 1, dash + 2))) {
            return undefined;
        }
        let braces = 0;
        /** Where the last text in quotes ends: nowhere, after a `"` with no partner. */
        let quotedTo = 0;
        for (let at = dash + 1; at < text.length; at++) {
            const char = text[at];
            const isQuoted = at < quotedTo;
            if (char === '\n') {
                const rest = endOfSpaces(text, at);
                if (text[rest] === '\r' || text[rest] === '\n') {
                    const isLast = text[endOfSpaces(text, rest)] === ']';
                    return isLast && braces === 0 && !isQuoted ? at : undefined;
                }
                const row = text.substring(at + 1, rowEnd(text, at + 1));
                if (this.isNewEntry(row) || keyOfLine(row)) {
                    return at;
                }
            } else if (isQuoted) {
                continue;
            } else if (char === '"' || this.texts.has(at)) {
                const closing = this.texts.get(at)?.inner.end ?? text.indexOf('"', at + 1);
                quotedTo = closing === -1 ? Infinity : closing + 1;
            } else if (char === '{') {
                braces++;
            } else if (char === '}') {
                braces = Math.max(0, braces - 1);
            } else if (braces === 0) {
                if (char === '-' || char === ']' || text.startsWith(COMMENTS_OUT, at)) {
                    return at;
                }
            }
        }
        return text.length;
    }

    private read(char: string, end: number) {
        const frame = this.top;
        if (this.listeners.dropped && (char === '(' || char === ')')) {
            this.keepParenthesis(char);
        }
        switch (frame.kind) {
            case 'skip':
                if (char === frame.closer || this.at === frame.closesAt) {
                    this.stack.pop();
                    this.tellPart(char, 'text');
                    this.endSkippedInList(frame);
                    return;
                }
                if (isSpace(char) || char === ',') {
                    frame.wordStart = this.at + 1;
                }
                if (frame.closer === '}' || frame.closer === ']') {
                    this.skipOpened(char);
                }
                return;
            case 'list':
                return this.readList(frame, char, end);
            case 'args':
                return this.readArgs(frame, char);
            case 'value':
                return this.readValue(frame, char);
        }
    }

    /** After what was skipped, if it is in a list: loose braces, or a text in `'` in a word. */
    private endSkippedInList({ looseBraces }: SkipFrame) {
        const list = this.top;
        if (list.kind !== 'list') {
            return;
        }
        if (looseBraces !== undefined) {
            list.words?.addLooseBraces(looseBraces, this.at + 1);
        }
        if (list.word) {
            list.word.text = this.text.substring(list.word.start, this.at + 1);
        }
    }

    /** Keeps the parenthesis that is read, for each entry that it is in. */
    private keepParenthesis(char: Parenthesis['char']) {
        const parenthesis: Parenthesis = { char, at: this.at, lost: [] };
        this.parentheses.push(parenthesis);
        for (const frame of this.stack) {
            // One of an entry commented out counts for the lines around its list alone.
            if (frame.kind === 'list' && frame !== this.commentedOut?.list) {
                frame.words?.addParenthesis(parenthesis, frame !== this.top);
            }
        }
    }

    /** Opens a skipped part, if the character opens one: a `'` with no partner is a letter. */
    private skipOpened(char: string, looseBraces?: number): boolean {
        const quoted = char === '"' || char === "'" ? this.texts.get(this.at) : undefined;
        if (quoted) {
            const { end, inner } = quoted;
            this.stack.push({ kind: 'skip', closesAt: end - 1, wordStart: inner.start });
            return true;
        }
        const closer = CLOSERS.get(char);
        if (closer) {
            this.stack.push({ kind: 'skip', closer, wordStart: this.at + 1, looseBraces });
            this.tellPart(char, 'text');
        }
        return closer !== undefined;
    }

    /** Tells the character that is read, unless it is no part, as a quote. */
    private tellPart(char: string, of: LinePart['of']) {
        if (isPartChar(char)) {
            this.listeners.part?.({ char, at: this.at, of });
        }
    }

    private readList(frame: ListFrame, char: string, end: number) {
        if (isSpace(char)) {
            this.endWord();
        } else if (char === '<' && this.canCommentOut(frame) && this.startCommentedOut(frame)) {
            return;
        } else if (frame.word) {
            this.readListWord(frame, frame.word, char, end);
        } else {
            this.readListStart(frame, char, end);
        }
    }

    /** Whether a `<#>` can comment out an entry of the list: of an inline skill alone. */
    private canCommentOut(frame: ListFrame): boolean {
        return frame.nested && frame.type === 'mechanic' && !this.commentedOut;
    }

    /** Goes on with the word that is being read in a list. */
    private readListWord(frame: ListFrame, word: Word, char: string, end: number) {
        if (char === '{' && !frame.words?.isCut) {
            const object = this.objectOf(word, frame);
            this.endWord();
            this.stack.push({ kind: 'args', object, written: [] });
            this.tellPart(char, 'attributes');
        } else if (STOPS.has(char)) {
            const sign = this.groupSignOf(word, frame);
            this.endWord();
            if (sign) {
                frame.group = { sign, open: 0 };
            }
            this.readList(frame, char, end);
        } else if (char !== "'" || !this.skipOpened(char)) {
            word.text += char;
        }
    }

    /** Reads the character of a list that is outside of any word. */
    private readListStart(frame: ListFrame, char: string, end: number) {
        const next = this.text[this.at + 1];
        if (char === '-' && (this.at + 1 >= end || isSpace(next))) {
            this.startEntry(frame);
            return;
        }
        if (char === '-' && this.isBeforeKnownName(frame)) {
            this.startEntry(frame);
            this.ofObjects.badStyle?.(dashWithNoBlank(this.at));
            return;
        }
        const spaced = char === '{' ? this.conditionBefore(frame) : undefined;
        if (spaced) {
            this.ofObjects.badStyle?.(blanksBeforeBraces(spaced.end, this.at));
            this.stack.push({ kind: 'args', object: spaced, written: [] });
            this.tellPart(char, 'attributes');
            return;
        }
        const start = this.escapes.has(this.at - 1) ? this.at - 1 : this.at;
        const blanks = blanksReadBefore(this.written, start);
        frame.words?.addWord(this.at, blanks);
        if (frame.after) {
            frame.after.words += blanks.split(' ').length - 1;
        }
        if (char === '(' || char === '|' || char === '&') {
            // On a Mechanic line, a word after one of these names something in a group alone.
            frame.expectName ||= frame.group !== undefined || frame.type !== 'mechanic';
            frame.after = undefined;
            if (char === '(') {
                frame.open = (frame.open ?? 0) + 1;
                if (frame.group) {
                    frame.group.open++;
                }
            }
        } else if (char === ')') {
            this.closeInList(frame);
        } else if (char === ']' && frame.nested) {
            frame.words?.end(this.at);
            this.stack.pop();
            this.tellPart(char, frame.isCast ? 'cast' : 'list');
        } else if (char === '{') {
            this.skipOpened(char, this.at);
        } else if (char === '[' && blanks.endsWith(' ') && this.isCastBefore(frame)) {
            this.stack.push({
                kind: 'list',
                type: 'mechanic',
                expectName: false,
                nested: true,
                objects: [],
                isCast: true,
            });
            this.tellPart(char, 'cast');
        } else {
            if (!STOPS.has(char)) {
                frame.word = { text: char, start: this.at };
            }
            this.skipOpened(char);
        }
    }

    /**
     * Whether the dash that is read starts an entry of an inline list with no blank after it, as in
     * `[ -message{m=a} ]`. To MythicMobs any dash there does: here only one that starts a word, before
     * a name that the Datasets or a Lambda Mechanic know, or a metaskill. Else it is part of the word,
     * as in `-5`.
     */
    private isBeforeKnownName({ nested, type }: ListFrame): boolean {
        const { text, at } = this;
        // After an entry that a `<#>` comments out, a dash can be in the middle of a word.
        if (!nested || type === undefined || !(isSpace(text[at - 1]) || STOPS.has(text[at - 1]))) {
            return false;
        }
        const name = text.substring(at + 1, this.endOfWord(at + 1));
        return (
            this.mechanicOf(name, type).mechanic !== undefined ||
            (type === 'mechanic' && metaskillOf(name) !== undefined) ||
            (datasetsInUse().registries.of(type)?.disabledPluginsOf(name) ?? []).length > 0
        );
    }

    /**
     * The condition whose attributes are in the braces that are read, with blanks alone before them,
     * as in `distance {d=5}`: in a list of conditions or in a group, not after a sign. The blanks are
     * spaces to MythicMobs: a tab, or the break of a blank row, is a part of the name.
     */
    private conditionBefore({ objects }: ListFrame): LineObject | undefined {
        const last = objects.at(-1);
        return last && canHaveAction(last) && endOfSpaces(this.text, last.end) === this.at
            ? last
            : undefined;
    }

    /**
     * Whether an action that casts any metaskill is just before the word that starts here, where a
     * `[` then opens an inline skill. Not in a list in a value: MythicMobs cuts that one at the
     * dashes of the skill.
     */
    private isCastBefore({ nested, after }: ListFrame): boolean {
        return !nested && isAfterAction(after) && takesAnyMetaskill(after.action.argumentEnum);
    }

    /**
     * Reads a word after a condition that names none: the value of the condition, its action, or the
     * argument of that. What is joined to an argument, as the braces of `cast Foo{a=1}`, is part of
     * it to MythicMobs, but for what ends the condition in a group or a list.
     */
    private readAfterCondition(after: AfterCondition, { text, start }: Word) {
        const next = this.text.charAt(start + text.length);
        const endsHere = next === '' || isSpace(next);
        if (!blanksReadBefore(this.written, start).endsWith(' ')) {
            return;
        }
        const { conditionActions } = datasetsInUse();
        if (isAfterAction(after)) {
            if (endsHere || ')]&|'.includes(next)) {
                const { argumentEnum } = after.action;
                this.ofObjects.actionArgument?.({ text, start, argumentEnum });
            }
        } else if (
            !after.action &&
            (after.words === 1 || after.words === 2) &&
            endsHere &&
            conditionActions.has(text)
        ) {
            const argumentEnum = conditionActions.argumentEnum(text);
            after.action = { word: after.words, argumentEnum };
        }
    }

    /** Closes a `(`: a group after a sign ends once none is open. An action can follow any other. */
    private closeInList(frame: ListFrame) {
        const { group } = frame;
        frame.open = Math.max(0, (frame.open ?? 0) - 1);
        if (group) {
            frame.expectName = false;
            group.open--;
            if (group.open === 0) {
                frame.group = undefined;
            }
        }
        frame.after = frame.group || frame.type === 'condition' ? { words: 0 } : undefined;
    }

    /** Starts a new entry of the list, at a `-`. */
    private startEntry(frame: ListFrame) {
        if (frame.nested) {
            this.tellPart('-', 'list');
            frame.words?.end(this.at);
        } else {
            this.endEntry();
            this.entryIndent = this.at - rowStart(this.text, this.at);
        }
        frame.objects = [];
        frame.group = undefined;
        frame.open = undefined;
        frame.after = undefined;
        frame.expectName = true;
        if (this.ofObjects.dropped && countsParentheses(frame.type)) {
            const signs = datasetsInUse().objectTypes.signsInEntry(frame.type);
            frame.words = new WordsOfLine(this.text, frame.type, signs, (dropped) =>
                this.dropped.push(dropped)
            );
        }
    }

    /** Ends the entry under the key, with those of the lists in it, and tells what it drops. */
    private endEntry() {
        for (const frame of [...this.stack].reverse()) {
            if (frame.kind === 'list') {
                frame.words?.end(this.at);
                frame.words = undefined;
            }
        }
        const next = this.droppedForQuotes.findIndex(({ start }) => start >= this.at);
        const ofQuotes = this.droppedForQuotes.splice(0, next === -1 ? Infinity : next);
        [...this.dropped, ...droppedFor(this.parentheses), ...ofQuotes]
            .sort((a, b) => a.start - b.start)
            .forEach((dropped) => this.listeners.dropped?.(dropped));
        this.dropped = [];
        this.parentheses = [];
    }

    private readArgs(frame: ArgsFrame, char: string) {
        if (char === '}') {
            this.stack.pop();
            this.tellPart(char, 'attributes');
            if (frame.object) {
                this.ofObjects.braces?.({ object: frame.object, attributes: frame.written });
            }
        } else if (char === ';') {
            frame.attribute = undefined;
            this.tellPart(char, 'attributes');
        } else if (char === '=') {
            frame.attribute ??= this.attributeOf(frame, '', this.at);
            frame.valueStart = this.at + 1;
            this.tellPart(char, 'attributes');
            this.stack.push({
                kind: 'value',
                attribute: frame.attribute.attribute,
                started: false,
                entryNext: true,
            });
        } else if (isSpace(char)) {
            return;
        } else if (!this.skipOpened(char)) {
            if (frame.attribute && frame.attribute.end === this.at) {
                frame.attribute = this.attributeOf(
                    frame,
                    frame.attribute.name + char,
                    frame.attribute.start
                );
            } else {
                frame.attribute = this.attributeOf(frame, char, this.at);
            }
        }
    }

    private attributeOf(frame: ArgsFrame, name: string, start: number): LineAttribute {
        return {
            name,
            attribute: name ? frame.object?.mechanic?.getAttributeByName(name) : undefined,
            start,
            end: start + name.length,
        };
    }

    private readValue(frame: ValueFrame, char: string) {
        if (char === ';' || char === '}') {
            this.closeValue(frame, char);
        } else if (isSpace(char) || char === ',') {
            this.endValueWord(frame);
            frame.entryNext ||= char === ',';
        } else {
            this.readValueChar(frame, char);
        }
    }

    /** Ends the value at a `;` or a `}`, which the attributes around it then read. */
    private closeValue(frame: ValueFrame, char: string) {
        this.endValueWord(frame);
        this.stack.pop();
        const args = this.top as ArgsFrame;
        if (this.listeners.braces) {
            this.keepValue(args);
        }
        this.readArgs(args, char);
    }

    /** Reads a character of the value that neither ends it nor is a space or a `,`. */
    private readValueChar(frame: ValueFrame, char: string) {
        if (this.openInValue(frame, char) || this.skipOpened(char)) {
            this.endValueWord(frame);
        } else if (frame.word) {
            frame.word.text += char;
        } else {
            frame.word = { text: char, start: this.at, startsEntry: frame.entryNext };
        }
        frame.started = true;
        if (!isBlank(char)) {
            frame.entryNext = char === '=';
        }
    }

    /**
     * Opens a list at a `[` that starts the value, or the attributes of an object at a `{` after
     * its name; says whether it opened one.
     */
    private openInValue(frame: ValueFrame, char: string): boolean {
        if (char === '[' && (!frame.started || this.startsLaterList())) {
            const args = this.stack[this.stack.length - 2] as ArgsFrame;
            const attribute = args.attribute?.attribute;
            this.stack.push({
                kind: 'list',
                type: this.listType(attribute),
                expectName: false,
                nested: true,
                attribute,
                objects: [],
            });
            this.tellPart(char, 'list');
            return true;
        }
        if (char === '{' && frame.word) {
            const object = this.objectOf(frame.word);
            const hasAttributes = object !== undefined || this.forShape;
            this.stack.push(
                hasAttributes
                    ? { kind: 'args', object, written: [] }
                    : { kind: 'skip', closer: '}', wordStart: this.at + 1 }
            );
            this.tellPart(char, hasAttributes ? 'attributes' : 'text');
            return true;
        }
        return false;
    }

    /** Whether the line is read for its shape, and a `=` later in a value is before a `[`. */
    private startsLaterList(): boolean {
        if (!this.forShape) {
            return false;
        }
        let before = this.at - 1;
        while (isSpace(this.text[before])) {
            before--;
        }
        return this.text[before] === '=';
    }

    /**
     * Ends the word of the value at the character that is read, and tells it up to its first blank
     * if a blank, a `,`, a `;` or a `}` ends it there: the character that is read, or one in the
     * word, which the reading parts at spaces, tabs and line breaks alone. At the end of the
     * reading, the character that is read is the one after it, and none at the end of the text.
     */
    private endValueWord(frame: ValueFrame) {
        const { word } = frame;
        frame.word = undefined;
        if (!word) {
            return;
        }
        const blank = word.text.search(/\s/);
        const after = this.text.charAt(this.at);
        if (blank !== -1) {
            this.ofObjects.valueWord?.({
                ...word,
                text: word.text.substring(0, blank),
                attribute: frame.attribute,
            });
        } else if (isSpace(after) || (after !== '' && ',;}'.includes(after))) {
            this.ofObjects.valueWord?.({ ...word, attribute: frame.attribute });
        }
    }

    /** Keeps the value of the attribute of the braces, which ends here. */
    private keepValue(args: ArgsFrame) {
        const { attribute, valueStart } = args;
        if (!attribute?.name || valueStart === undefined) {
            return;
        }
        const { text: written, start } = trimmedWord(
            this.text.substring(valueStart, this.at),
            valueStart
        );
        const value = withoutQuotes(saidInEntry(this.written, start, written));
        args.written.push({
            name: attribute.name,
            nameStart: attribute.start,
            attribute: attribute.attribute,
            value,
            start,
            end: start + written.length,
        });
    }

    /**
     * What the entries of a list in the value of an attribute are: of the Object type that the
     * attribute says, or mechanics. The list of a known attribute that holds none of them, such
     * as a list of blocks, has no type. An attribute that no Dataset knows, or one of an object that
     * none knows, holds mechanics.
     */
    private listType(attribute: MythicAttribute | undefined): ObjectTypeId | undefined {
        if (!attribute) {
            return 'mechanic';
        }
        if (attribute.lines) {
            return attribute.lines;
        }
        // An inline skill is an anonymous metaskill: it goes where any metaskill does, not where
        // only some do, such as a spell.
        return takesAnyMetaskill(attribute.enumName) ? 'mechanic' : undefined;
    }

    /** Ends the word at the end of the reading, which no space or line break ends. */
    finish() {
        this.endWord();
        this.endEntry();
    }

    private endWord() {
        const frame = this.top;
        if (frame.kind === 'list' && frame.word) {
            if (frame.nested) {
                frame.words?.addWordOfList(frame.word);
            }
            const object = this.objectOf(frame.word, frame);
            if (object) {
                frame.objects.push(object);
                frame.expectName = false;
                frame.after = canHaveAction(object) ? { words: 0 } : undefined;
                this.ofObjects.object?.(object);
            } else if (frame.after) {
                this.readAfterCondition(frame.after, frame.word);
            }
            frame.word = undefined;
        } else if (frame.kind === 'value') {
            this.endValueWord(frame);
        }
    }

    /**
     * The object that a word names, by the sign it starts with: in a list, one of those that count
     * in its entries, in a value one of those that count there. In a list, a word without one names
     * an object of the list's type where a name is expected, or before braces. The number that
     * starts an entry of AI goals or AI targets, such as `- 1 meleeattack`, is its priority. The
     * sign of a group names none, nor does a word that MythicMobs drops after a `&&` or a `||`.
     */
    private objectOf(word: Word, list?: ListFrame): LineObject | undefined {
        if (list?.words?.isCut) {
            return undefined;
        }
        if (list?.group) {
            const { sign } = list.group;
            return this.startsEntry(word, list)
                ? { ...this.objectNamed(word.text, word.start, sign.type), groupSign: sign }
                : undefined;
        }
        if (list && this.groupSignOf(word, list)) {
            return undefined;
        }
        const { objectTypes } = datasetsInUse();
        const sign = signOf(
            word.text,
            list ? objectTypes.signsInEntry(list.type) : objectTypes.signsInValues()
        );
        if (!sign) {
            return list && this.startsEntry(word, list)
                ? this.objectNamed(word.text, word.start, list.type)
                : undefined;
        }
        const name = word.text.substring(sign.sign.length);
        return { ...this.objectNamed(name, word.start + sign.sign.length, sign.type), sign };
    }

    /**
     * The sign that a word is, if a group follows it, as the `?` of `?(day && night)`: one of a
     * condition, as MythicMobs has no group of another Object type.
     */
    private groupSignOf(word: Word, list: ListFrame): Sign | undefined {
        if (list.group || this.text[word.start + word.text.length] !== '(') {
            return undefined;
        }
        return datasetsInUse()
            .objectTypes.signsInEntry(list.type)
            .find(({ sign, type }) => type === 'condition' && sign === word.text);
    }

    /** Whether a word without a sign is the name of an object in its list. */
    private startsEntry(word: Word, list: ListFrame): boolean {
        return (
            !isPriority(word.text, list) &&
            (list.expectName || this.text[word.start + word.text.length] === '{')
        );
    }

    /** The object of a type by its name, which starts at `start`, and what the Datasets know of it. */
    private objectNamed(written: string, start: number, type?: ObjectTypeId): LineObject {
        // What a trigger has after a `:`, as in `~onTimer:20`, is its argument.
        const name = type === 'trigger' ? written.split(':')[0] : written;
        return { name, type, ...this.mechanicOf(name, type), start, end: start + name.length };
    }

    private mechanicOf(name: string, type?: ObjectTypeId) {
        const registry = type === undefined ? undefined : datasetsInUse().registries.of(type);
        const metaskill = type === 'mechanic' ? metaskillOf(name) : undefined;
        if (metaskill === undefined) {
            return { mechanic: registry?.mechanicNamed(name, this.nodes) };
        }
        // A metaskill that is a Lambda Mechanic is named `skill:Name`.
        const lambda = registry?.mechanicNamed(`skill:${metaskill}`, this.nodes);
        if (lambda) {
            return { mechanic: lambda, metaskill, lambda: true as const };
        }
        return { mechanic: registry?.mechanicNamed('skill', this.nodes), metaskill };
    }

    /** Whether the reading stopped in the inline skill that a condition casts. */
    get isInCastSkill(): boolean {
        return this.stack.some((frame) => frame.kind === 'list' && frame.isCast);
    }

    /** What the cursor is on, once the line is read up to the end of the word at it. */
    here(offset: number): Omit<MechanicLineHere, 'key' | 'lines'> {
        const frame = this.top;
        if (this.commentedOut) {
            return { on: 'line' };
        }
        if (frame.kind === 'list') {
            const object = frame.word
                ? frame.word.start <= offset && this.objectOf(frame.word, frame)
                : frame.expectName &&
                  this.objectNamed('', offset, frame.group?.sign.type ?? frame.type);
            const about = {
                objects: [...frame.objects],
                ...(frame.group && { groupSign: frame.group.sign }),
                ...(frame.open && { isInParentheses: true as const }),
                ...(frame.nested && {
                    list: {
                        type: frame.type,
                        attribute: frame.attribute,
                        ...(frame.isCast && { isCast: frame.isCast }),
                    },
                }),
            };
            return object ? { on: 'object', object, ...about } : { on: 'line', ...about };
        }
        if (frame.kind === 'value' && frame.word && frame.word.start <= offset) {
            const object = this.objectOf(frame.word);
            if (object) {
                return { on: 'object', object };
            }
        }
        const valueWordStart =
            frame.kind === 'skip'
                ? frame.wordStart
                : frame.kind === 'value'
                  ? frame.word?.start
                  : undefined;
        for (let i = this.stack.length - 1; i >= 0; i--) {
            const below = this.stack[i];
            if (below.kind === 'args') {
                const attribute = below.attribute ?? this.attributeOf(below, '', offset);
                return {
                    on: i === this.stack.length - 1 ? 'attribute' : 'value',
                    object: below.object,
                    attribute,
                    ...(valueWordStart !== undefined && { valueWordStart }),
                };
            }
            if (below.kind === 'list') {
                return { on: 'line' };
            }
        }
        return { on: 'line' };
    }
}
