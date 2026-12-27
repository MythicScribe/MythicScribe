/**
 * What the YAML of a config file says to the server, whatever its layout: whether the server can
 * load the file, and whether another text says the same. "The server" is SnakeYAML, the YAML reader
 * of Minecraft servers. The `yaml` package reads the text here, and `yamlOf` makes it take what
 * SnakeYAML takes.
 */
import {
    Composer,
    CST,
    type Document,
    isAlias,
    isMap,
    isScalar,
    isSeq,
    Lexer,
    type Pair,
    type ParsedNode,
    Parser,
    Scalar,
} from 'yaml';

import type { PlacedBadStyle } from './badStyle';
import { getLogger } from './log';
import { quotedTexts } from './lineQuotes';
import { COMMENTS_OUT } from './mechanicLine';
import { KeyNames } from './schemas/keyNames';
import { lineStarts, rangesOf, rowsOf, rowStart, unquoted } from './textPlaces';

/** One thing that a file says: a key, a value, or where a section or a list starts or ends. */
interface Part {
    said: string;
    start: number;
    /** Set for a key or a value that is a text: what it is besides what it says. */
    text?: WrittenText;
}

/** Where a part of a file is in its sections. */
interface YamlPlace {
    /** Where each key that it is under starts, from the top of the file. */
    under: readonly number[];
    /** Of a key: the names of the keys of its section, itself included, in their order. */
    section?: readonly string[];
}

/** A key or a value that is a text, as written. */
interface WrittenText extends YamlPlace {
    /** Where it ends, its quotes included. */
    end: number;
    type: Scalar.Type;
}

/** A place of a text that keeps the server from loading it, or that says something else. */
interface Fault {
    start: number;
    reason: string;
}

/** What is wrong with a text as YAML, at its place. */
interface YamlFault extends Fault {
    /** Set when it is only that the `yaml` package drops what is there: the server may load it. */
    isDropped?: boolean;
}

/** A text read as YAML. */
export interface YamlReading {
    text: string;
    /** Its YAML tokens, with its blanks and comments, for a formatter to lay out. */
    tokens: CST.Token[];
    /** What it says, in its order. With a `fault`, what could still be read of it. */
    parts: Part[];
    /** The first thing that keeps the server from loading it, or `parts` from having all it says. */
    fault?: YamlFault;
}

export function readYaml(text: string): YamlReading {
    const { tokens, documents, faults } = yamlOf(text);
    const found: Found = { text, parts: [], faults, anchors: new Set() };
    if (documents.length > 0) {
        addParts(documents[0].contents, found, { under: [] });
    }
    const { parts } = found;
    if (faults.length === 0) {
        return { text, tokens, parts };
    }
    const first = faults.reduce((a, b) => (b.start < a.start ? b : a), faults[0]);
    return { text, tokens, parts, fault: first };
}

/**
 * The first place of `before` that says something else in `after`: another key, value or list, or
 * the same ones in another order. When the server cannot load `after`, it is the first place that
 * it does not get to read. Nothing if the two say the same. Each part of `after` can also be as in
 * `right`, which is `before` with its bad styles {@link repaired}.
 */
export function differenceOf(
    before: YamlReading,
    after: YamlReading,
    right = before
): Fault | undefined {
    const { fault } = after;
    const read = fault ? after.parts.filter(({ start }) => start < fault.start) : after.parts;
    const count = Math.max(before.parts.length, read.length);
    const isSaid = (index: number) =>
        [before, right].some(({ parts }) => parts[index]?.said === read[index]?.said);
    let index = 0;
    while (index < count && isSaid(index)) {
        index++;
    }
    if (index === count && !fault) {
        return undefined;
    }
    return {
        start: before.parts[index]?.start ?? before.text.length,
        reason: fault ? 'the server could not load it any more' : 'it would say something else',
    };
}

/**
 * The file with what is right in place of its bad styles, but of those that are not where YAML has
 * a key or a value for them. It is the file as it was when it has an alias, which says a part of it
 * again where another section may give it another meaning, or when YAML would read other letters, as
 * with `-#a`, where a blank after the dash starts a comment.
 */
export function repaired(reading: YamlReading, badStyles: readonly PlacedBadStyle[]): YamlReading {
    const { text, parts } = reading;
    if (badStyles.length === 0 || parts.some(({ said }) => said.startsWith(ALIAS))) {
        return reading;
    }
    let right = '';
    let from = 0;
    let index = 0;
    for (const badStyle of badStyles) {
        while (parts[index + 1]?.start <= badStyle.start) {
            index++;
        }
        if (isInPlace(badStyle, parts[index], text)) {
            right += text.substring(from, badStyle.start) + badStyle.right;
            from = badStyle.end;
        }
    }
    if (from === 0) {
        return reading;
    }
    const read = readYaml(right + text.substring(from));
    return lettersOf(read) === lettersOf(reading) ? read : reading;
}

/** What a file says without its blanks, in lower case: what no repair changes. */
function lettersOf({ parts }: YamlReading): string {
    const said = parts.map(({ said }) => said).join('\0');
    return said.replace(/\s/g, '').toLowerCase();
}

/**
 * Whether a bad style is in the part of the file, under the keys that its rows say: a whole key
 * that is read for its name and changes in case alone, or blanks outside the texts in quotes of a
 * value.
 */
function isInPlace(
    { start, end, right, under }: PlacedBadStyle,
    { start: partStart, text: part }: Part,
    fileText: string
): boolean {
    if (!part || under.join() !== part.under.join()) {
        return false;
    }
    const written = fileText.substring(start, end);
    const { section, type } = part;
    if (section) {
        const isWhole = start === partStart && end === part.end;
        return isWhole && isSameKey(unquoted(written), unquoted(right), section);
    }
    // A row break is a part of a text after a `|`, and can be one after a `>`.
    const isBlock = type === Scalar.BLOCK_LITERAL || type === Scalar.BLOCK_FOLDED;
    if (written.replace(/\s/g, '') !== right.trim() || (isBlock && written.includes('\n'))) {
        return false;
    }
    // The quotes around the value are not of a text in it, and `''` in single ones is a quote.
    const isSingle = type === Scalar.QUOTE_SINGLE;
    const from = isSingle || type === Scalar.QUOTE_DOUBLE ? partStart + 1 : partStart;
    const inside = fileText.substring(from, part.end);
    const value = isSingle ? inside.replace(/''/g, "' ") : inside;
    return !quotedTexts(value).some((text) => from + text.start < end && start < from + text.end);
}

/** Whether a key is read for the name, which it has in another case, as `KeyNames` says. */
function isSameKey(key: string, name: string, section: readonly string[]): boolean {
    const lower = key.toLowerCase();
    const spellings = () => section.filter((other) => other.toLowerCase() === lower);
    return new KeyNames([name]).find(key, spellings)?.read === key;
}

/**
 * What `format` makes of a config file, from its reading, unless that has a fault, or the result
 * does not say the same: then nothing, and the log says why. It shows no message, as many people
 * format on save. What `badStylesOf` finds in the result is made right in it, and that is formatted
 * again: only then is each key where the reader of the rows finds it.
 */
export function formattedSafely(
    text: string,
    uri: string,
    format: (reading: YamlReading) => string,
    badStylesOf: (formatted: string) => readonly PlacedBadStyle[] = () => []
): string | undefined {
    const before = readYaml(text);
    if (before.fault) {
        const { start, reason, isDropped } = before.fault;
        logNotFormatted(uri, text, {
            start,
            reason: isDropped ? reason : `the server cannot load it (${reason})`,
        });
        return undefined;
    }
    const saysTheSame = (after: YamlReading, right?: YamlReading) => {
        const difference = differenceOf(before, after, right);
        if (difference) {
            logNotFormatted(uri, text, difference);
        }
        return !difference;
    };
    const formatted = format(before);
    // Reading a text takes as long as formatting it: the same text needs no second reading.
    const after = formatted === text ? before : readYaml(formatted);
    if (!saysTheSame(after)) {
        return undefined;
    }
    const right = repaired(after, badStylesOf(formatted));
    if (right === after) {
        return formatted;
    }
    const rightAndFormatted = format(right);
    return saysTheSame(readYaml(rightAndFormatted), right) ? rightAndFormatted : undefined;
}

function logNotFormatted(uri: string, text: string, { start, reason }: Fault): void {
    const row = rangesOf(text)(start, start).start.line + 1;
    getLogger().warn(`Not formatted: ${uri}, row ${row}: ${reason}`, { silent: true });
}

// --- What SnakeYAML takes ---

/** A character that YAML does not allow in a file, such as a control character. */
const UNREADABLE = /[\0-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ud800-\udfff\ufffe\uffff]/u;

/** A tab after the spaces that a row starts with. */
const TAB_IN_INDENT = / *\t/y;

const TAB_REASON = 'A tab where only spaces can be';

const DROPPED_REASON = 'the formatter cannot read what is below a `? ` key with no `:`';

/** The YAML of a text, as tokens and as documents, and what keeps SnakeYAML from loading it. */
function yamlOf(text: string): {
    tokens: CST.Token[];
    documents: Document.Parsed[];
    faults: YamlFault[];
} {
    const faults: YamlFault[] = [];
    // SnakeYAML takes a key written twice. `droppedAt` reads the source tokens.
    const composer = new Composer({
        schema: 'failsafe',
        uniqueKeys: false,
        keepSourceTokens: true,
    });
    const tokens = [...tokensOf(text, faults)];
    const documents = [...composer.compose(tokens)] as Document.Parsed[];
    for (const { errors, warnings } of documents) {
        // SnakeYAML takes a comment with no blank before it, after a bracket or a closing quote.
        const kept = errors.filter(
            ({ code, pos }) => code !== 'MISSING_CHAR' || text[pos[0]] !== '#'
        );
        const unknownTags = warnings.filter(({ code }) => code === 'TAG_RESOLVE_FAILED');
        for (const { pos, message } of [...kept, ...unknownTags]) {
            faults.push({ start: pos[0], reason: message });
        }
    }
    if (documents.length > 1) {
        faults.push({ start: documents[1].range[0], reason: 'A second document in the file' });
    }
    const unreadable = text.search(UNREADABLE);
    if (unreadable !== -1) {
        faults.push({ start: unreadable, reason: 'A character that YAML does not allow' });
    }
    return { tokens, documents, faults };
}

/**
 * The tokens of a text, for the composer. SnakeYAML takes the rows inside `[ ]`, `{ }` and quotes
 * at any indent, where the lexer of the package ends the list or the text at a row that is not
 * deeper than its key. Nor does a comment on its own row say how deep the next row must be, where
 * the lexer takes the column of one such as `#c`. `indentNext` is the indent that it asks of the
 * next row: a field that the package keeps to itself, as is `continueScalar`, which finds where a
 * text over several rows goes on. The tests of this module fail if a new version of the package
 * reads them no more.
 */
function* tokensOf(text: string, faults: Fault[]): Generator<CST.Token> {
    const lexer = new Lexer();
    const continueScalar = lexer['continueScalar'].bind(lexer);
    lexer['continueScalar'] = (offset: number) => {
        const indent = lexer['indentNext'];
        if (`"'`.includes(lexer['charAt'](0))) {
            lexer['indentNext'] = 0;
        }
        const next = continueScalar(offset);
        lexer['indentNext'] = indent;
        return next;
    };
    const parser = new Parser();
    let last: CST.TokenType | null = 'newline';
    let isRowStart = true;
    /** The `indentNext` at the end of the row above. */
    let asked = 0;
    for (const source of lexer.lex(text)) {
        // The lexer says `scalar` before the text of a plain or a block scalar, which has no type.
        const type: CST.TokenType | null = last === 'scalar' ? null : CST.tokenType(source);
        if (type === 'flow-seq-start' || type === 'flow-map-start') {
            lexer['indentNext'] = 0;
        } else if (type === 'newline') {
            asked = lexer['indentNext'];
        } else if (type === 'comment' && isRowStart) {
            lexer['indentNext'] = asked;
        } else if (type === 'space' && last !== null && source.includes('\t')) {
            // SnakeYAML skips a tab only after a plain scalar.
            faults.push({ start: parser.offset + source.indexOf('\t'), reason: TAB_REASON });
        }
        isRowStart = type === 'newline' || (isRowStart && type === 'space');
        last = type;
        yield* parser.next(source);
    }
    yield* parser.end();
}

// --- What each node says ---

/** What the nodes read so far say. */
interface Found {
    text: string;
    parts: Part[];
    faults: YamlFault[];
    anchors: Set<string>;
}

/** Adds what a node says, and what SnakeYAML rejects in it that the package takes. */
function addParts(node: ParsedNode | null, found: Found, place: YamlPlace): void {
    if (!node) {
        return;
    }
    const { parts, faults, anchors } = found;
    const [start, end] = node.range;
    if (isAlias(node)) {
        parts.push({ said: ALIAS + node.source, start });
        if (!anchors.has(node.source)) {
            faults.push({ start, reason: `No anchor for the alias *${node.source}` });
        }
        return;
    }
    const { anchor, tag } = node;
    if (anchor) {
        anchors.add(anchor);
    }
    const properties = `${anchor ? `&${anchor} ` : ''}${tag ? `${tag} ` : ''}`;
    if (isMap(node)) {
        parts.push({ said: `${properties}{`, start });
        const { under } = place;
        const section = node.items.map(({ key }) => (isScalar(key) ? (key.source ?? '') : ''));
        for (const pair of node.items) {
            const { key, value } = pair;
            addParts(key, found, { under, section });
            if (value) {
                addParts(value, found, { under: [...under, key.range[0]] });
            } else {
                parts.push({ said: NOTHING, start: key.range[1] });
                const dropped = droppedAt(pair);
                if (dropped !== undefined) {
                    faults.push({ start: dropped, reason: DROPPED_REASON, isDropped: true });
                }
            }
        }
        parts.push({ said: '}', start: end });
    } else if (isSeq(node)) {
        parts.push({ said: `${properties}[`, start });
        for (const item of node.items) {
            addParts(item as ParsedNode, found, { under: place.under });
        }
        parts.push({ said: ']', start: end });
    } else if (isScalar(node)) {
        const { type } = node;
        const source = isCutOff(node, found.text) ? node.source!.slice(0, -1) : (node.source ?? '');
        // In a key, a blank is part of the name.
        const value = place.section || type !== Scalar.PLAIN ? source : withoutLayout(source);
        // A plain `20` is a number, and one in quotes a text.
        const style = type === Scalar.PLAIN ? PLAIN : 'text ';
        const written = { ...place, end, type: type as Scalar.Type };
        parts.push({ said: `${properties}${style}${value}`, start, text: written });
        const tab = type === Scalar.PLAIN ? tabInIndent(found.text.substring(start, end)) : -1;
        if (tab !== -1) {
            faults.push({ start: start + tab, reason: TAB_REASON });
        }
    }
}

/**
 * Where the `yaml` package drops what is below a `? ` key with no `:`, with no error: a value, or
 * the anchor or the tag of one. SnakeYAML takes a text there for the value of the key.
 */
function droppedAt({ srcToken }: Pair<ParsedNode, ParsedNode | null>): number | undefined {
    const { sep = [], value } = srcToken ?? {};
    const property = sep.find(({ type }) => type === 'anchor' || type === 'tag');
    return (property ?? value)?.offset;
}

/**
 * Whether the text is one after a `|` or a `>` that ends the file with no row break: the package
 * reads one at its end, and SnakeYAML none.
 */
function isCutOff({ source, type, range }: Scalar.Parsed, text: string): boolean {
    return (
        (type === Scalar.BLOCK_LITERAL || type === Scalar.BLOCK_FOLDED) &&
        range[1] === text.length &&
        source!.endsWith('\n') &&
        /[^ ]/.test(text.substring(rowStart(text, text.length)))
    );
}

/** How an alias starts in what a file says. */
const ALIAS = '*';

/** How a plain scalar starts in what a file says, and a value that is not written. */
const PLAIN = 'plain ';
const NOTHING = PLAIN;

/**
 * A plain value without what a layout may change in it, outside its texts in quotes: how many blanks
 * there are between two words, those beside a bracket or a `;` or before an entry of a list, and a
 * `;` before a closing bracket. What MythicMobs reads otherwise with a blank or without stays: one
 * between a word and a `{`, as a mechanic has no attributes in braces after it, and one after a `}`,
 * as what follows the braces with none is lost. So does a tab, at which it splits no line.
 */
function withoutLayout(value: string): string {
    let text = '';
    let at = 0;
    for (const { start, end } of quotedTexts(value)) {
        text += withoutBlanks(value.substring(at, start)) + value.substring(start, end);
        at = end;
    }
    return text + withoutBlanks(value.substring(at));
}

function withoutBlanks(text: string): string {
    return rowsOf(text)
        .join(' ')
        .replace(BLANKS, (blanks, sign = '', entry?: string) => {
            // Before an entry a tab is as a space, but after a `<#>`, which it parts from its entry.
            const isTab = blanks.includes('\t') && (sign !== '' || !entry);
            return sign + (isTab ? '\t' : ' ');
        })
        .replace(BESIDE_SIGNS, '$1$2$3')
        .replace(/(?<!;);+(?=[}\]])/g, '');
}

/** The blanks between two words, with the `<#>` before them, and how an entry after them starts. */
const BLANKS = new RegExp(`(${COMMENTS_OUT})?[ \\t]+(?=(-|${COMMENTS_OUT})?)`, 'g');

/** The blank beside a bracket or a `;` that is layout alone, with that sign. */
const BESIDE_SIGNS = new RegExp(
    `[ \\t]?(?:([[\\];])[ \\t]?|(\\})(?:[ \\t](?=-|${COMMENTS_OUT}))?)|(\\{)[ \\t]`,
    'g'
);

/** Where a row of a plain scalar, after its first one, has a tab in its indent, or -1. */
function tabInIndent(written: string): number {
    if (!written.includes('\t')) {
        return -1;
    }
    const start = lineStarts(written).find((at, row) => {
        TAB_IN_INDENT.lastIndex = at;
        return row > 0 && TAB_IN_INDENT.test(written);
    });
    return start ?? -1;
}
