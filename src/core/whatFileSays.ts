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

import { lineStarts, rangesOf } from './textPlaces';

/** One thing that a file says: a key, a value, or where a section or a list starts or ends. */
interface Part {
    said: string;
    start: number;
}

/** Why a file is not as it should be, and at which of its rows, counted from 0. */
export interface Problem {
    row: number;
    reason: string;
}

/** What a text says, in its order, and the first thing that keeps the server from loading it. */
export interface Saying {
    text: string;
    parts: Part[];
    problem?: Problem;
}

/** A problem by its place in the text. */
interface Fault {
    start: number;
    reason: string;
}

/** Reads what a text says. With a `problem`, the parts are those that could still be read. */
export function sayingOf(text: string): Saying {
    const { documents, faults } = yamlOf(text);
    const found: Found = { text, parts: [], faults, anchors: new Set() };
    if (documents.length > 0) {
        addParts(documents[0].contents, found);
    }
    const { parts } = found;
    if (faults.length === 0) {
        return { text, parts };
    }
    const first = faults.reduce((a, b) => (b.start < a.start ? b : a));
    return { text, parts, problem: { row: rowOf(text, first.start), reason: first.reason } };
}

/**
 * The first row of `before` that says something else in `after`: another key, value or list, or
 * the same ones in another order. Nothing if the two say the same.
 */
export function differenceOf(before: Saying, after: Saying): Problem | undefined {
    const count = Math.max(before.parts.length, after.parts.length);
    for (let index = 0; index < count; index++) {
        if (before.parts[index]?.said !== after.parts[index]?.said) {
            const start = before.parts[index]?.start ?? before.text.length;
            return { row: rowOf(before.text, start), reason: 'it would say something else' };
        }
    }
    return undefined;
}

/** The row that holds an offset, counted from 0. */
function rowOf(text: string, offset: number): number {
    return rangesOf(text)(offset, offset).start.line;
}

// --- What SnakeYAML takes ---

/** A character that YAML does not allow in a file, such as a control character. */
const UNREADABLE = /[\0-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ud800-\udfff\ufffe\uffff]/u;

/** A tab after the spaces that a row starts with. */
const TAB_IN_INDENT = / *\t/y;

const TAB_REASON = 'A tab where only spaces can be';

/** The YAML documents of a text, and what keeps SnakeYAML from loading it. */
function yamlOf(text: string): { documents: Document.Parsed[]; faults: Fault[] } {
    const faults: Fault[] = [];
    // SnakeYAML takes a key written twice.
    const composer = new Composer({ schema: 'failsafe', uniqueKeys: false });
    const documents = [...composer.compose(tokensOf(text, faults))] as Document.Parsed[];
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
    return { documents, faults };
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
        const { source = '', type } = node;
        // In a key, a blank is part of the name.
        const value = isKey ? source : withoutLayout(source);
        // A plain `20` is a number, and one in quotes a text.
        const style = type === Scalar.PLAIN ? PLAIN : 'text ';
        parts.push({ said: `${properties}${style}${value}`, start });
        const tab = type === Scalar.PLAIN ? tabInIndent(found.text.substring(start, end)) : -1;
        if (tab !== -1) {
            faults.push({ start: start + tab, reason: TAB_REASON });
        }
    }
}

/** How a plain scalar starts in what a file says, and a value that is not written. */
const PLAIN = 'plain ';
const NOTHING = PLAIN;

/**
 * A value without what a layout may change in it: its blanks, and a `;` before a closing bracket.
 */
function withoutLayout(value: string): string {
    return value.replace(/\s+/g, '').replace(/(?<!;);+(?=[}\]])/g, '');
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
