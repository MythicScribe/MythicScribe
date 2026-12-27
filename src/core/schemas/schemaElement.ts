/**
 * The one search of the Schema. It reads plain text, and answers these questions with the same walk
 * down the text, from its top or, for one row, from the last key in the first column above it:
 * - what is here: the Schema element of a key, or of the list a line is an element of
 *   (hover, values, Links, the formatter);
 * - what can go here: the options of a new line (completion);
 * - which keys does a section repeat, whatever the Schema (the Check `duplicate-key`).
 * An Option is found by its key in any case, as `keyNames.ts` says.
 */
import { isScalar, isSeq, parseDocument } from 'yaml';

import { type NodesInUse, noNodesInUse } from '../mythicnodes/nodesInUse';
import {
    getKeySchema,
    Schema,
    SchemaContext,
    SchemaElement,
    SchemaElementSpecialKeys,
    SchemaElementTypes,
} from '../objectInfos';
import { getSettings } from '../settings';
import {
    blankComments,
    isCommentRow,
    lineStarts,
    nodeKeys,
    rowsOf,
    trimmedWord,
    unquoted,
    type Word,
} from '../textPlaces';
import { datasetsInUse } from '../datasets/datasetsInUse';
import { KeyNames } from './keyNames';

export interface SearchOptions {
    /**
     * Whether the top-level keys are options of the Schema too, not names that the user
     * chose. By default, whether the Schema is that of a whole file.
     */
    wholeFile?: boolean;
    /**
     * The document that the text is of. What a Schema takes from where it is asked, such as
     * the variables of a mob, is read from this text.
     */
    uri?: string;
    /**
     * The Nodes in use: a Schema takes the variables of a mob from them, and the names of the keys
     * of a Composed Enum.
     */
    nodes: NodesInUse;
}

/** One key of a text, and its Schema element. */
export interface SchemaKey {
    name: string;
    line: number;
    /** The line of the key that it is under. None for a top-level key. */
    section?: number;
    /** Where the text of its line starts: the key, or the dash of a list entry before it. */
    indent: number;
    /** Where the name starts and ends on its line. */
    start: number;
    end: number;
    element?: SchemaElement;
    /** The name of its Option, or of its Alias, where the key has it in another case. */
    right?: string;
    /** The key that its section has too, and that is read for the Option instead of this one. */
    readInstead?: string;
    /** False if completion hides it: it, or an option above it, is of a plugin that is off. */
    offered: boolean;
}

/** What is on a line. */
export interface SchemaHere {
    /** The key of the line. None on a line that is an element of a list. */
    key?: SchemaKey;
    /** The element of the key, or of the list that the line is an element of. */
    element?: SchemaElement;
    offered: boolean;
    /** Where the value starts on the line: after the colon of the key, or after the dash. */
    valueStart: number;
}

/** What can go on a new line, and where it starts: at the column of the line, or to its right. */
export type SchemaOptions = { column: number } & (
    | { kind: 'options'; options: Schema }
    | {
          kind: 'list';
          element: SchemaElement;
          /** The options that can go there too, where the dashes are in the column of their key. */
          siblings?: Schema;
      }
    | { kind: 'map'; element: SchemaElement }
);

// --- Line rules ---

interface YamlLine {
    indent: number;
    /** The column of the dash of a list entry. */
    dash?: number;
    /** Where the text after the dash starts. */
    content: number;
    key?: { name: string; start: number; end: number };
}

/**
 * A key as {@link readLine} reads it. The search for quotes in `textPlaces.ts` has a rule of its own,
 * with every key that YAML reads: here `m=Wave one: go}`, on a row of a Mechanic line, must be none.
 */
const KEY = /^(?:([^\s#:'"{}[\],]+)|"([^"]*)"|'([^']*)'):(?=\s|$)/;

/**
 * A key, also after the dash of a list entry, or nothing if the line holds no YAML. Of the keys
 * with a `:` or a blank in them, it reads only one that starts a Node, such as `Skeleton King`.
 */
function readLine(text: string): YamlLine | undefined {
    const indent = text.length - text.trimStart().length;
    const rest = text.substring(indent);
    if (rest === '' || isCommentRow(text)) {
        return undefined;
    }
    const dash = rest.match(/^-(?:\s+|$)/);
    const content = indent + (dash ? dash[0].length : 0);
    const match = text.substring(content).match(KEY);
    const name = match ? (match[1] ?? match[2] ?? match[3]) : undefined;
    return {
        indent,
        dash: dash ? indent : undefined,
        content,
        key:
            match && name !== undefined
                ? { name, start: content, end: content + match[0].length - 1 }
                : indent === 0 && nodeKeys(text).length > 0
                  ? keyOfAnyName(text, content)
                  : undefined,
    };
}

/** The key of a line, also after the dash of a list entry: where its name starts and ends. */
export function keyOfLine(line: string): { name: string; start: number; end: number } | undefined {
    return readLine(line)?.key;
}

/**
 * What `readLine` reads, and a key that it does not read: one with a `:`, a blank or a quote in it,
 * such as `minecraft:sharpness`. Text with a brace or a bracket is no key: it is a Mechanic line,
 * whose values can have a `: ` in them.
 */
function readLineOfAnyKey(text: string): YamlLine | undefined {
    const read = readLine(text);
    return !read || read.key ? read : { ...read, key: keyOfAnyName(text, read.content) };
}

/** The key that starts at a column of a row, as {@link readLineOfAnyKey} reads it. */
function keyOfAnyName(text: string, start: number): YamlLine['key'] {
    const content = blankComments(text).substring(start);
    const colon = content.search(/:(?:\s|$)/);
    const name = content.substring(0, colon).trimEnd();
    return name === '' || /^['"]/.test(name) || /[{}[\]]/.test(name)
        ? undefined
        : { name, start, end: start + colon };
}

// --- The plugin rule ---

/** Whether completion offers an option: not if it is of a plugin that is off. */
function isOffered(element: SchemaElement | undefined): boolean {
    return !element || getSettings().isPluginEnabled(element.plugin);
}

/** The options of a Schema that completion offers: of an option, not its Aliases. */
export function offeredOptions(schema: Schema): Schema {
    return Object.fromEntries(
        Object.entries(schema).filter(([, element]) => isOffered(element) && !element.aliasOf)
    ) as Schema;
}

// --- The walk ---

type Scope =
    /** The top-level keys of a file: names, whose options are those of the Schema. */
    | { kind: 'names'; schema: Schema }
    | { kind: 'options'; schema: () => Schema }
    | { kind: 'list'; element: SchemaElement }
    | { kind: 'map'; element: SchemaElement };

interface Frame {
    /** The name of its key. None for the root, and for the dash of a list entry. */
    name?: string;
    /** Where its text starts: the key, or the dash of a list entry. */
    column: number;
    entry: boolean;
    /** The line of its key or dash. The root, above the first line, has -1. */
    line: number;
    element?: SchemaElement;
    right?: string;
    readInstead?: string;
    /** What goes below it. */
    scope?: Scope;
    /** Where what goes below it starts while it has no rows, if not one indent to the right. */
    childColumn?: number;
    offered: boolean;
    context: SchemaContext;
}

const INDENT = 2;

function rootFrame(schema: Schema, options: SearchOptions, text: string): Frame {
    const wholeFile = options.wholeFile ?? datasetsInUse().schemas.isWholeFile(schema);
    return {
        column: -1,
        entry: false,
        line: -1,
        scope: wholeFile ? { kind: 'options', schema: () => schema } : { kind: 'names', schema },
        childColumn: 0,
        offered: true,
        context: options.uri
            ? { document: { uri: options.uri, text }, nodes: options.nodes }
            : { nodes: options.nodes },
    };
}

/** What a Schema says of a key: see {@link SchemaKey}. */
type KeyFound = Pick<SchemaKey, 'element' | 'right' | 'readInstead'>;

/**
 * What a Schema says of a key, with the Nodes in use, which the names of its keys can come from. A
 * name that an Enum lists is found as it is written alone. `spellings` gives the keys of its section
 * that differ from it only in case, and itself. Asking never changes the Schema.
 */
function lookup(
    schema: Schema,
    key: string,
    nodes: NodesInUse,
    spellings: () => readonly string[]
): KeyFound {
    if (Object.hasOwn(schema, key)) {
        return { element: schema[key] };
    }
    const arrayKey = schema[SchemaElementSpecialKeys.ARRAYKEY];
    const value = arrayKey?.possibleKeyValues(nodes).get(key);
    if (arrayKey && value) {
        return { element: { ...arrayKey, description: value.description || '' } };
    }
    const found = optionNamesOf(schema).find(key, spellings);
    if (found?.read === key) {
        return { element: schema[found.name], right: found.name };
    }
    const wildKey = schema[SchemaElementSpecialKeys.WILDKEY];
    return wildKey ? { element: wildKey } : { readInstead: found?.read };
}

/** The names of the options of the Schemas asked about: see {@link optionNamesOf}. */
const optionNames = new WeakMap<Schema, KeyNames>();

/**
 * The names of the options that a Schema spells out, with their Aliases, and none that the user
 * chose, as the variables of a mob.
 */
function optionNamesOf(schema: Schema): KeyNames {
    let names = optionNames.get(schema);
    if (!names) {
        names = new KeyNames(
            Object.entries(schema).flatMap(([name, { ofUser }]) =>
                ofUser ||
                name === SchemaElementSpecialKeys.WILDKEY ||
                name === SchemaElementSpecialKeys.ARRAYKEY
                    ? []
                    : [name]
            )
        );
        optionNames.set(schema, names);
    }
    return names;
}

/**
 * The spellings that the section of a key has of it, itself included, in their order, by the row of
 * the key: the keys that differ only in case. The text, or its rows, is read at the first question.
 */
export function spellingsIn(text: string | string[]): (row: number) => readonly string[] {
    let byRow: Map<number, string[]> | undefined;
    return (row) => {
        byRow ??= spellingsByRow(typeof text === 'string' ? rowsOf(text) : text);
        return byRow.get(row) ?? [];
    };
}

function spellingsByRow(rows: string[]): Map<number, string[]> {
    const byRow = new Map<number, string[]>();
    const bySection = new Map<Frame, Map<string, string[]>>();
    const visit = (row: number, { key }: YamlLine, stack: Frame[]) => {
        if (!key) {
            return;
        }
        const section = stack[stack.length - 2];
        const keys = bySection.get(section) ?? new Map<string, string[]>();
        bySection.set(section, keys);
        const lower = key.name.toLowerCase();
        const spellings = keys.get(lower) ?? [];
        keys.set(lower, spellings);
        if (!spellings.includes(key.name)) {
            spellings.push(key.name);
        }
        byRow.set(row, spellings);
    };
    walk(rows, rootFrame({}, { wholeFile: true, nodes: noNodesInUse }, ''), {}, visit);
    return byRow;
}

function scopeBelow(element: SchemaElement | undefined, context: SchemaContext): Scope | undefined {
    switch (element?.type) {
        case SchemaElementTypes.KEY: {
            const keys = element.keys;
            let schema: Schema | undefined;
            return { kind: 'options', schema: () => (schema ??= getKeySchema(keys, context)) };
        }
        case SchemaElementTypes.LIST:
            return { kind: 'list', element };
        case SchemaElementTypes.KEY_LIST:
            return { kind: 'map', element };
        default:
            return undefined;
    }
}

function keyFrame(
    parent: Frame,
    name: string,
    line: number,
    column: number,
    spellings: () => readonly string[]
): Frame {
    const scope = parent.scope;
    if (scope?.kind === 'names') {
        const context = { ...parent.context, node: name };
        return {
            name,
            column,
            entry: false,
            line,
            scope: { kind: 'options', schema: () => scope.schema },
            offered: parent.offered,
            context,
        };
    }
    const { element, right, readInstead }: KeyFound =
        scope?.kind === 'options'
            ? lookup(scope.schema(), name, parent.context.nodes, spellings)
            : {};
    return {
        name,
        column,
        entry: false,
        line,
        element,
        right,
        readInstead,
        scope: scopeBelow(element, parent.context),
        offered: parent.offered && isOffered(element),
        context: parent.context,
    };
}

function entryFrame(parent: Frame, line: number, column: number, content: number): Frame {
    const list = parent.scope?.kind === 'list' ? parent.scope.element : undefined;
    const keys = list?.type === SchemaElementTypes.LIST ? list.keys : undefined;
    let schema: Schema | undefined;
    return {
        column,
        entry: true,
        line,
        element: list,
        scope: keys
            ? { kind: 'options', schema: () => (schema ??= getKeySchema(keys, parent.context)) }
            : undefined,
        childColumn: content,
        offered: parent.offered,
        context: parent.context,
    };
}

/**
 * Walks the lines from `from` on, before `until`, and calls `visit` on each line with the frames it
 * ends with. `readOf` says which keys it reads.
 */
function walk(
    lines: string[],
    root: Frame,
    { from = 0, until = lines.length }: { from?: number; until?: number },
    visit?: (line: number, read: YamlLine, stack: Frame[]) => void,
    readOf = readLine
): Frame[] {
    const stack = [root];
    const spellings = spellingsIn(lines);
    const top = () => stack[stack.length - 1];
    for (let i = from; i < until && i < lines.length; i++) {
        const read = readOf(lines[i]);
        if (!read) {
            continue;
        }
        if (read.dash !== undefined) {
            // A dash in the column of a key is an element of the list of that key.
            while (top().column > read.dash || (top().column === read.dash && top().entry)) {
                stack.pop();
            }
            stack.push(entryFrame(top(), i, read.dash, read.content));
        } else if (read.key) {
            while (top().column >= read.indent) {
                stack.pop();
            }
        } else {
            continue;
        }
        if (read.key) {
            const { name, start } = read.key;
            stack.push(keyFrame(top(), name, i, start, () => spellings(i)));
        }
        visit?.(i, read, stack);
    }
    return stack;
}

/**
 * The last line before `until` with a key in the first column, or the first line: only the root is
 * above such a key, so the frames of a walk from there are those of a walk from the top. What a walk
 * to one row leaves out can be dear: the variables of another mob take a read of the whole document.
 */
function lastTopLevelKey(lines: string[], until: number): number {
    for (let i = Math.min(until, lines.length) - 1; i > 0; i--) {
        const read = readLine(lines[i]);
        if (read?.key && read.indent === 0 && read.dash === undefined) {
            return i;
        }
    }
    return 0;
}

/** The key of a line, from the frames that the line ends with. */
function toSchemaKey(line: number, read: YamlLine, stack: Frame[]): SchemaKey {
    const frame = stack[stack.length - 1];
    const keysAbove = stack.slice(0, -1).filter(({ name }) => name !== undefined);
    return {
        name: read.key!.name,
        line,
        section: keysAbove.at(-1)?.line,
        indent: read.indent,
        start: read.key!.start,
        end: read.key!.end,
        element: frame.element,
        right: frame.right,
        readInstead: frame.readInstead,
        offered: frame.offered,
    };
}

// --- The questions ---

/** What is on a line: its key, or the list that it is an element of. */
export function findElement(
    text: string,
    line: number,
    schema: Schema,
    options: SearchOptions
): SchemaHere | undefined {
    let found: SchemaHere | undefined;
    const lines = rowsOf(text);
    const rows = { from: lastTopLevelKey(lines, line + 1), until: line + 1 };
    walk(lines, rootFrame(schema, options, text), rows, (at, read, stack) => {
        if (at !== line) {
            return;
        }
        const frame = stack[stack.length - 1];
        found = read.key
            ? {
                  key: toSchemaKey(at, read, stack),
                  element: frame.element,
                  offered: frame.offered,
                  valueStart: read.key.end + 1,
              }
            : { element: frame.element, offered: frame.offered, valueStart: read.content };
    });
    return found;
}

/** Each key of a text, with its element. */
export function findKeys(text: string, schema: Schema, options: SearchOptions): SchemaKey[] {
    const keys: SchemaKey[] = [];
    walk(rowsOf(text), rootFrame(schema, options, text), {}, (at, read, stack) => {
        if (read.key) {
            keys.push(toSchemaKey(at, read, stack));
        }
    });
    return keys;
}

/** A scalar of a text: what YAML reads, and where it is written. */
interface WrittenScalar {
    /** Without the quotes around it. */
    value: string;
    /** Where it starts and ends in the text, quotes included. */
    start: number;
    end: number;
}

/** The values written under a key: the scalar on its row, or each element of its list. */
export interface OptionValues {
    key: SchemaKey;
    values: WrittenScalar[];
}

/**
 * Each key of a text that has values, with them, in the order of the text: the scalar after the
 * key, or each scalar element of its list, also of a flow list on the key's row (`[a, b]`). A
 * block scalar (`|`, `>`) and a section give none.
 */
export function findOptionValues(
    text: string,
    schema: Schema,
    options: SearchOptions
): OptionValues[] {
    const rows = rowsOf(text);
    const starts = lineStarts(text);
    const byLine = new Map<number, OptionValues>();
    walk(rows, rootFrame(schema, options, text), {}, (at, read, stack) => {
        const frame = stack[stack.length - 1];
        if (read.key) {
            const written = writtenFrom(rows[at], read.key.end + 1, starts[at]);
            const scalar = scalarOf(written);
            byLine.set(at, {
                key: toSchemaKey(at, read, stack),
                values: flowListOf(written) ?? (scalar ? [scalar] : []),
            });
            return;
        }
        const list = stack[stack.length - 2];
        const scalar = scalarOf(writtenFrom(rows[at], read.content, starts[at]));
        if (frame.entry && list?.scope?.kind === 'list' && scalar) {
            byLine.get(list.line)?.values.push(scalar);
        }
    });
    return [...byLine.values()].filter(({ values }) => values.length > 0);
}

/** What a row writes from a column on, at `rowStart` in the text: no comment, no blanks around. */
function writtenFrom(row: string, from: number, rowStart: number): Word {
    return trimmedWord(blankComments(row).substring(from), rowStart + from);
}

/** The scalar that is written: none for a flow or block one. */
function scalarOf({ text, start }: Word): WrittenScalar | undefined {
    if (text === '' || /^[[{|>]/.test(text)) {
        return undefined;
    }
    return { value: unquoted(text), start, end: start + text.length };
}

/**
 * The scalar elements of the flow list (`[a, b]`) that is written whole, as YAML reads them; none
 * if no such list is.
 */
function flowListOf({ text, start }: Word): WrittenScalar[] | undefined {
    if (!text.startsWith('[')) {
        return undefined;
    }
    const document = parseDocument(text);
    if (document.errors.length > 0 || !isSeq(document.contents)) {
        return undefined;
    }
    return document.contents.items.flatMap((item) => {
        if (!isScalar(item) || !item.range) {
            return [];
        }
        const [itemStart, itemEnd] = item.range;
        return [
            {
                value: unquoted(text.substring(itemStart, itemEnd)),
                start: start + itemStart,
                end: start + itemEnd,
            },
        ];
    });
}

/** A key that its section has already, on a line above. */
export interface RepeatedKey {
    name: string;
    line: number;
    /** Where the name starts and ends on its line. */
    start: number;
    end: number;
    /** The name of the key that it is under. None for a top-level key. */
    section?: string;
}

/**
 * Each key of a text that its section has already: the second of a name and each after it, the
 * top-level keys too, whatever the Schema. Each element of a list of sections is a section of its
 * own. Left out are the rows that only look like keys, in a value over several rows such as the
 * text of `|` or a Mechanic line, and those under a row that is no key.
 */
export function findRepeatedKeys(text: string): RepeatedKey[] {
    const lines = rowsOf(text);
    const parents = parentRows(lines);
    const namesIn = new Map<Frame, Set<string>>();
    const repeated: RepeatedKey[] = [];
    const visit = (line: number, { key }: YamlLine, stack: Frame[]) => {
        const holders = stack.slice(0, -1);
        const section = holders[holders.length - 1];
        if (
            !key ||
            (section.line !== line && section.line !== parents[line]) ||
            holders.some((holder) => hasValue(lines, holder, readLineOfAnyKey))
        ) {
            return;
        }
        const names = namesIn.get(section) ?? new Set();
        namesIn.set(section, names);
        if (names.has(key.name)) {
            repeated.push({
                ...key,
                line,
                section: holders.flatMap(({ name }) => name ?? []).at(-1),
            });
        }
        names.add(key.name);
    };
    walk(
        lines,
        rootFrame({}, { wholeFile: true, nodes: noNodesInUse }, text),
        {},
        visit,
        readLineOfAnyKey
    );
    return repeated;
}

/** The row that each row is under: the nearest one above it that starts to its left, or -1. */
function parentRows(lines: string[]): number[] {
    const above: { row: number; indent: number }[] = [];
    return lines.map((line, row) => {
        const read = readLine(line);
        if (!read) {
            return -1;
        }
        while (above.length > 0 && above[above.length - 1].indent >= read.indent) {
            above.pop();
        }
        const parent = above.length > 0 ? above[above.length - 1].row : -1;
        above.push({ row, indent: read.indent });
        return parent;
    });
}

/**
 * What can go on a new line that starts at `column`, between the lines before and after it. It
 * goes in the column of the rows that it is beside, so nothing can go on a line deeper than them.
 * The options of a plugin that is off are left out.
 */
export function findOptions(
    text: string,
    line: number,
    column: number,
    schema: Schema,
    options: SearchOptions & { indent?: number }
): SchemaOptions | undefined {
    const lines = rowsOf(text);
    // Left of the row after it, a new line would take that row from what holds it: it goes in the
    // column of that row. The editor takes the blanks of an empty line away.
    const next = nextRow(lines, line + 1);
    column = Math.max(column, next?.indent ?? 0);
    const above = { from: lastTopLevelKey(lines, line), until: line };
    const holders = holdersAt(walk(lines, rootFrame(schema, options, text), above), column);
    const frame = holders[holders.length - 1];
    const inside = () => {
        const start = rowsColumn(lines, frame);
        if (start !== undefined && start < column) {
            return undefined;
        }
        const first = firstRowColumn(frame, options.indent ?? INDENT);
        return whatGoesIn(frame, start ?? Math.max(first, column));
    };
    const beside = () =>
        frame.column === column ? whatGoesIn(holders[holders.length - 2], column) : undefined;
    // Below a key with no options, or with its value on its own line, its siblings can go.
    if (!frame.scope || hasValue(lines, frame)) {
        return beside();
    }
    if (frame.column !== column) {
        return inside();
    }
    // A key in the column of the new line takes it only while it has no rows: what goes in it
    // is written deeper, as its rows are. Of a plugin that is off, it takes nothing.
    const firstRow = nextRow(lines, frame.line + 1, line);
    if (!firstRow) {
        return inside() ?? beside();
    }
    if (frame.scope.kind !== 'list' || firstRow.dash !== column) {
        return beside();
    }
    // The dashes of a list can be in the column of its key: both can go there, but between two
    // dashes an option would end the list.
    return next?.dash === column ? inside() : withSiblings(inside(), beside());
}

/**
 * Where the rows below a frame start, also those after the new line: the first one says it. None
 * while it has no rows.
 */
function rowsColumn(lines: string[], frame: Frame): number | undefined {
    if (frame.entry && blankComments(lines[frame.line]).trimEnd().length > frame.childColumn!) {
        // The first one is on the line of the dash.
        return frame.childColumn;
    }
    const row = nextRow(lines, frame.line + 1);
    if (frame.scope?.kind === 'list') {
        return row?.dash !== undefined && row.dash >= frame.column ? row.dash : undefined;
    }
    return row && row.indent > frame.column ? row.indent : undefined;
}

/** Where the first row below a frame starts at the least. The dash of a list can be below its key. */
function firstRowColumn({ scope, childColumn, column }: Frame, indent: number): number {
    return scope?.kind === 'list' ? column : (childColumn ?? column + indent);
}

/**
 * The frames that a new line at `column` is below, the one it belongs to last: the deepest key in a
 * column before or at it. An entry of a list holds the line only if it is to the right of the dash.
 */
function holdersAt(stack: Frame[], column: number): Frame[] {
    let top = stack.length - 1;
    while (stack[top].column > column || (stack[top].entry && stack[top].column >= column)) {
        top--;
    }
    // Below a section with maxDepth, only its own options can go.
    const limit = stack.findIndex(
        ({ element }) => element?.type === SchemaElementTypes.KEY && element.maxDepth
    );
    return stack.slice(0, (limit === -1 ? top : Math.min(limit, top)) + 1);
}

/** A dash, with the options that can go in its column too; or the one of the two that can go. */
function withSiblings(
    dash: SchemaOptions | undefined,
    siblings: SchemaOptions | undefined
): SchemaOptions | undefined {
    return dash?.kind === 'list' && siblings?.kind === 'options'
        ? { ...dash, siblings: siblings.options }
        : (dash ?? siblings);
}

/** The first line from `from` on, before `until`, that is not blank and no comment. */
function nextRow(lines: string[], from: number, until = lines.length): YamlLine | undefined {
    for (let i = from; i < until; i++) {
        const read = readLine(lines[i]);
        if (read) {
            return read;
        }
    }
    return undefined;
}

/**
 * Whether the key or the dash of a frame has its value on its own line, such as `Skills: []` or
 * `- a`, so that no rows can go below it. An anchor (`&name`) and a tag (`!name`) come before a
 * value, and are none; a key after a dash is the first row of its entry. `readOf` is what the walk
 * that made the frame reads the lines with.
 */
function hasValue(
    lines: string[],
    { line, entry, childColumn }: Frame,
    readOf = readLine
): boolean {
    if (line < 0) {
        return false;
    }
    const row = blankComments(lines[line]);
    const key = readOf(row)?.key;
    if (entry && key) {
        return false;
    }
    return row
        .substring(key ? key.end + 1 : childColumn!)
        .split(/\s+/)
        .some((word) => word !== '' && !/^[&!]/.test(word));
}

/** What can go at a column in the scope of `holder`. */
function whatGoesIn(holder: Frame, column: number): SchemaOptions | undefined {
    const scope = holder.offered ? holder.scope : undefined;
    switch (scope?.kind) {
        case 'options':
            return { kind: 'options', options: offeredOptions(scope.schema()), column };
        case 'list':
        case 'map':
            return { kind: scope.kind, element: scope.element, column };
        default:
            return undefined;
    }
}
