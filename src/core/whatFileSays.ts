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
    type ParsedNode,
    Parser,
    Scalar,
} from 'yaml';

import { getLogger } from './log';
import { quotedTexts } from './mechanicLine';
import { lineStarts, rangesOf, rowsOf, rowStart } from './textPlaces';

/** One thing that a file says: a key, a value, or where a section or a list starts or ends. */
interface Part {
    said: string;
    start: number;
}

/** A place of a text that keeps the server from loading it, or that says something else. */
interface Fault {
    start: number;
    reason: string;
}

/** A text read as YAML. */
export interface YamlReading {
    text: string;
    /** Its YAML tokens, with its blanks and comments, for a formatter to lay out. */
    tokens: CST.Token[];
    /** What it says, in its order. With a `fault`, what could still be read of it. */
    parts: Part[];
    /** The first thing that keeps the server from loading it. */
    fault?: Fault;
}

export function readYaml(text: string): YamlReading {
    const { tokens, documents, faults } = yamlOf(text);
    const found: Found = { text, parts: [], faults, anchors: new Set() };
    if (documents.length > 0) {
        addParts(documents[0].contents, found);
    }
    const { parts } = found;
    if (faults.length === 0) {
        return { text, tokens, parts };
    }
    const first = faults.reduce((a, b) => (b.start < a.start ? b : a));
    return { text, tokens, parts, fault: first };
}

/**
 * The first place of `before` that says something else in `after`: another key, value or list, or
 * the same ones in another order. When the server cannot load `after`, it is the first place that
 * it does not get to read. Nothing if the two say the same.
 */
export function differenceOf(before: YamlReading, after: YamlReading): Fault | undefined {
    const { fault } = after;
    const read = fault ? after.parts.filter(({ start }) => start < fault.start) : after.parts;
    const count = Math.max(before.parts.length, read.length);
    let index = 0;
    while (index < count && before.parts[index]?.said === read[index]?.said) {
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
 * What `format` makes of a config file, from its reading, unless the server cannot load the file, or
 * the result does not say the same: then nothing, and the log says why. It shows no message, as
 * many people format on save.
 */
export function formattedSafely(
    text: string,
    uri: string,
    format: (reading: YamlReading) => string
): string | undefined {
    const before = readYaml(text);
    if (before.fault) {
        const { start, reason } = before.fault;
        logNotFormatted(uri, text, { start, reason: `the server cannot load it (${reason})` });
        return undefined;
    }
    const formatted = format(before);
    // Reading a text takes as long as formatting it: the same rows need no second reading.
    if (rowsOf(formatted).join('\n') === rowsOf(text).join('\n')) {
        return formatted;
    }
    const difference = differenceOf(before, readYaml(formatted));
    if (difference) {
        logNotFormatted(uri, text, difference);
        return undefined;
    }
    return formatted;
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

/** The YAML of a text, as tokens and as documents, and what keeps SnakeYAML from loading it. */
function yamlOf(text: string): {
    tokens: CST.Token[];
    documents: Document.Parsed[];
    faults: Fault[];
} {
    const faults: Fault[] = [];
    // SnakeYAML takes a key written twice.
    const composer = new Composer({ schema: 'failsafe', uniqueKeys: false });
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
 * deeper than its key. `indentNext` is the indent that it asks of the next row: a field that the
 * package keeps to itself, as is `continueScalar`, which finds where a text over several rows goes
 * on. The tests of this module fail if a new version of the package reads them no more.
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
    for (const source of lexer.lex(text)) {
        // The lexer says `scalar` before the text of a plain or a block scalar, which has no type.
        const type: CST.TokenType | null = last === 'scalar' ? null : CST.tokenType(source);
        if (type === 'flow-seq-start' || type === 'flow-map-start') {
            lexer['indentNext'] = 0;
        } else if (type === 'space' && last !== null && source.includes('\t')) {
            // SnakeYAML skips a tab only after a plain scalar.
            faults.push({ start: parser.offset + source.indexOf('\t'), reason: TAB_REASON });
        }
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
    faults: Fault[];
    anchors: Set<string>;
}

/** Adds what a node says, and what SnakeYAML rejects in it that the package takes. */
function addParts(node: ParsedNode | null, found: Found, isKey = false): void {
    if (!node) {
        return;
    }
    const { parts, faults, anchors } = found;
    const [start, end] = node.range;
    if (isAlias(node)) {
        parts.push({ said: `*${node.source}`, start });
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
        for (const { key, value } of node.items) {
            addParts(key, found, true);
            if (value) {
                addParts(value, found);
            } else {
                parts.push({ said: NOTHING, start: key.range[1] });
            }
        }
        parts.push({ said: '}', start: end });
    } else if (isSeq(node)) {
        parts.push({ said: `${properties}[`, start });
        for (const item of node.items) {
            addParts(item as ParsedNode, found);
        }
        parts.push({ said: ']', start: end });
    } else if (isScalar(node)) {
        const { type } = node;
        const source = isCutOff(node, found.text) ? node.source!.slice(0, -1) : (node.source ?? '');
        // In a key, a blank is part of the name.
        const value = isKey || type !== Scalar.PLAIN ? source : withoutLayout(source);
        // A plain `20` is a number, and one in quotes a text.
        const style = type === Scalar.PLAIN ? PLAIN : 'text ';
        parts.push({ said: `${properties}${style}${value}`, start });
        const tab = type === Scalar.PLAIN ? tabInIndent(found.text.substring(start, end)) : -1;
        if (tab !== -1) {
            faults.push({ start: start + tab, reason: TAB_REASON });
        }
    }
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

/** How a plain scalar starts in what a file says, and a value that is not written. */
const PLAIN = 'plain ';
const NOTHING = PLAIN;

/**
 * A plain value without what a layout may change in it, outside its texts in quotes: how many blanks
 * there are between two words, those beside a bracket or a `;`, and a `;` before a closing bracket.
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
        .replace(/[ \t]+/g, ' ')
        .replace(/ ?([{}[\];]) ?/g, '$1')
        .replace(/(?<!;);+(?=[}\]])/g, '');
}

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
