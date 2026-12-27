/**
 * Reads the plain text of a file into its Nodes, their Links, the findings and the marks. It
 * draws nothing and warns of nothing: the document store keeps what it gives, and asks each mark's
 * kind which edits make it wrong and whether the settings show it (`markKindOf`).
 * Every range is counted from the start of the file.
 */
import type { Command, Range } from 'vscode-languageserver-types';
import { type Finding, silencedRows, type SilencedRows } from '@core/checks';
import type { ObjectTypeId } from '@core/datasets/objectTypes';
import type { Mechanic } from '@core/datasets/types/Mechanic';
import { findLinks, kindsInWords, Link, LinkFileType } from '@core/links';
import {
    type FileText,
    fileTextOf,
    type LineObject,
    type ObjectAttributes,
    repeatedAttributes,
} from '@core/mechanicLine';
import type { NodeKind } from '@core/fileType';
import type { DecorationKind } from '@core/packageData';
import { findRepeatedKeys, type SchemaKey } from '@core/schemas/schemaElement';
import { getSettings } from '@core/settings';
import { isToolHookShown, type ToolHookMark, toolHookMarks } from '@core/toolHooks';
import {
    indentPattern,
    keyRows,
    lineStarts,
    nodePlaces,
    rangesOf,
    rowAt,
    uncommentRows,
    unquoted,
} from '@core/textPlaces';
import { disabledPluginMessage, unknownNameMessage } from '@core/unknownNames';
import { datasetsInUse } from '@core/datasets/datasetsInUse';
import { optionsAskedOf } from '@core/datasets/composedEnums';

import { getMechanicFromComment } from './comment-parser/comment-parser';
import { MobMythicNode, MythicNode } from './MythicNode';
import type { NodesInUse } from './nodesInUse';

/** What a file type needs for its Nodes to be read: its kind of Node, and its Links. */
export type NodeFileType = LinkFileType & { kind: NodeKind };

/** Something drawn on a range: a text after it, a CodeLens, or both. */
interface DrawnMark {
    range: Range;
    /** The text drawn after the range. */
    after?: string;
    /** The command of the CodeLens on the range. */
    command?: Command;
}

/** A mark that a setting of `decorationOptions` turns on. */
interface DecorationMark extends DrawnMark {
    kind: DecorationKind;
}

/**
 * The Mark of a Tool hook of form `mark`: a CodeLens, and its tool's icon in the gutter. Its kind
 * comes from the data, and `MythicScribe.toolHooks` turns it on.
 */
interface ToolHookNodeMark extends DrawnMark {
    kind: 'toolHook';
    command: Command;
    toolHook: Pick<ToolHookMark, 'key' | 'shown' | 'icon'>;
    /** Where the values that it opens its tool with are: an edit there makes it wrong. */
    reads: Range;
}

/** A mark: of a kind of `decorationOptions`, or a Tool hook's. */
export type NodeMark = DecorationMark | ToolHookNodeMark;

/**
 * The edits of a document since it was read, as the rows they touch: a change that adds or takes
 * away a line break moves every row from its own down, and one within a row types in that row.
 */
export interface RowEdit {
    /** Whether the edits moved a row of the range. */
    moved(range: Range): boolean;
    /** Whether the edits typed in a row of the range. */
    typedIn(range: Range): boolean;
}

/** The rules of a kind of mark. */
interface MarkKind<M extends NodeMark> {
    /** Whether the edits made the mark wrong, until the document is read again. */
    wrongAfter(mark: M, edit: RowEdit): boolean;
    /** Whether the settings show the mark. */
    shown(mark: M): boolean;
}

/** The rules of each kind of mark, by its `kind`. */
const markKinds: { [K in NodeMark['kind']]: MarkKind<Extract<NodeMark, { kind: K }>> } = {
    /** A delay goes when its row moves, or is typed in. */
    delayTracking: {
        wrongAfter: ({ range }, edit) => edit.moved(range) || edit.typedIn(range),
        shown: ({ kind }) => getSettings().decorationShown(kind),
    },
    /** The CodeLens on a metaskill's name goes when its row moves. */
    createMetaskillDocumentation: {
        wrongAfter: ({ range }, edit) => edit.moved(range),
        shown: ({ kind }) => getSettings().decorationShown(kind),
    },
    /**
     * A Tool hook's Mark goes when its row moves, and when a row of the values that it opens its
     * tool with moves or is typed in: as one of scope `node` on the Node's name, or one of scope
     * `line` on the first row of a list, its values can be below it.
     */
    toolHook: {
        wrongAfter: ({ range, reads }, edit) =>
            edit.moved(range) || edit.moved(reads) || edit.typedIn(reads),
        shown: ({ toolHook }) => isToolHookShown(toolHook.key, toolHook.shown),
    },
};

/** The rules of the kind of a mark: the store asks them of each mark, of any kind. */
export function markKindOf(mark: NodeMark): MarkKind<NodeMark> {
    // Each kind's rules take the marks of that kind alone, which `mark.kind` picks.
    return markKinds[mark.kind] as MarkKind<NodeMark>;
}

export interface FileReading {
    nodes: MythicNode[];
    findings: Finding[];
    marks: NodeMark[];
    /** The rows that line comments cover, and the Checks they silence there. */
    silenced: SilencedRows;
}

/** A first line that turns the reading of the file off. */
const DISABLE_PARSING = '# mythicscribe-disable file-parsing';

/** What reads a Node: its body without comments, and where that body starts in the file. */
interface NodeReader {
    node: MythicNode;
    body: string;
    bodyStart: number;
    range: (start: number, end: number) => Range;
    reading: FileReading;
    /** Its top-level options, in their order. */
    options: TopLevelOption[];
    /** The top-level options that the Composed Enums ask of a Node of its kind. */
    askedOptions: string[];
}

/** A top-level option of a Node. */
interface TopLevelOption {
    key: SchemaKey;
    /** Where its row starts in the file. */
    row: number;
}

/** The top-level options of each Node of the file, in the order of its `nodePlaces`. */
function topLevelOptions({ blanked, keys, nodePlaces }: FileText): TopLevelOption[][] {
    const starts = lineStarts(blanked);
    let next = 0;
    return nodePlaces.map(({ keyRow, end }) => {
        const options: TopLevelOption[] = [];
        for (; next < keys.length && starts[keys[next].line] < end; next++) {
            const key = keys[next];
            const row = starts[key.line];
            // The first key below the name says how deep the options are.
            if (row > keyRow && key.indent === (options[0]?.key ?? key).indent) {
                options.push({ key, row });
            }
        }
        return options;
    });
}

/**
 * Reads a file of a file type into its Nodes, Links, findings and marks, with the Nodes in use: a
 * Mechanic line can call one of their Lambda Mechanics.
 */
export function readNodes(
    text: string,
    fileType: NodeFileType,
    uri: string,
    nodes: NodesInUse
): FileReading {
    if (rowAt(text, 0) === DISABLE_PARSING) {
        return { nodes: [], findings: [], marks: [], silenced: new Map() };
    }
    const reading: FileReading = {
        nodes: [],
        findings: [],
        marks: [],
        silenced: silencedRows(text),
    };
    const range = rangesOf(text);
    const file = fileTextOf(text, fileType, nodes);
    readUnknownNames(file.objects, range, reading, nodes);
    readRepeatedAttributes(file.attributes, range, reading);
    for (const { start, end, message } of file.droppedTexts) {
        reading.findings.push({ check: 'dropped-text', range: range(start, end), message });
    }
    for (const { start, end, message } of file.badStyles) {
        reading.findings.push({ check: 'style', range: range(start, end), message });
    }
    readRepeatedKeys(file, range, reading);
    const links = findLinks(file);
    const options = topLevelOptions(file);
    const askedOptions = optionsAskedOf(datasetsInUse().enums, fileType.kind);
    readToolHookMarks(file, uri, range, reading);
    for (const [index, { start, keyRow, key, end }] of file.nodePlaces.entries()) {
        const keyEnd = key.start + key.text.length;
        const bodyStart = text.indexOf(':', keyEnd) + 1;
        const node = new (fileType.kind === 'mob' ? MobMythicNode : MythicNode)(
            fileType.kind,
            uri,
            range(start, end),
            {
                text: uncommentRows(text.substring(start, keyRow)),
                range: range(start, keyRow),
            },
            { text: key.text, range: range(key.start, keyEnd) }
        );
        const reader: NodeReader = {
            node,
            body: file.blanked.substring(bodyStart, end),
            bodyStart,
            range,
            reading,
            options: options[index],
            askedOptions,
        };
        readLinks(
            reader,
            links.filter((link) => link.start >= start && link.start < end)
        );
        readBody(reader);
        reading.nodes.push(node);
    }
    return reading;
}

/** The Marks of the Tool hooks of form `mark`, shown or not: the settings choose when drawn. */
function readToolHookMarks(
    file: FileText<NodeFileType>,
    uri: string,
    range: NodeReader['range'],
    reading: FileReading
): void {
    const nodes = file.nodePlaces.map(({ start, key, end }) => ({
        start,
        end,
        name: { start: key.start, end: key.start + key.text.length },
    }));
    for (const mark of toolHookMarks(file, nodes, uri)) {
        reading.marks.push({
            kind: 'toolHook',
            range: range(mark.start, mark.end),
            command: mark.command,
            toolHook: { key: mark.key, shown: mark.shown, icon: mark.icon },
            reads: range(mark.reads.start, mark.reads.end),
        });
    }
}

/**
 * Puts each Link in its Node: a template in its templates, any other in its Links. A template
 * named twice, and a name that an option whose Schema says `unique` names twice, are Findings.
 * A Link holds one name, so a line such as `- Stat FormulaKey` counts by its stat alone.
 */
function readLinks({ node, range, reading }: NodeReader, links: Link[]): void {
    const seen = new Set<string>();
    for (const link of links) {
        const { kind, name, option, unique, start, end } = link;
        const place = range(start, end);
        if (kind === 'template') {
            const places = node.templates.get(name) ?? [];
            if (places.length > 0) {
                reading.findings.push({
                    check: 'duplicate-template',
                    range: place,
                    message: `Duplicate template ${name} found in ${node.type} ${node.name.text}`,
                });
            }
            node.templates.set(name, [...places, place]);
            continue;
        }
        const id = `${option}:${name}`;
        if (unique && seen.has(id)) {
            reading.findings.push({
                check: 'duplicate-entry',
                range: place,
                message: `Duplicate ${kindsInWords(link)} ${name} found in ${option} of ${node.type} ${node.name.text}`,
            });
        }
        seen.add(id);
        node.links.push({ link, range: place });
    }
}

// --- Names that no Dataset knows ---

/**
 * Each name on the Mechanic lines of the text (their `objects`) that no Dataset knows is a
 * Finding: of `disabled-plugin-name` when only disabled plugins know it, else of `unknown-name`.
 * An empty name, and a name with a placeholder (`<...>`) in it, are not checked.
 */
function readUnknownNames(
    objects: readonly LineObject[],
    range: (start: number, end: number) => Range,
    reading: FileReading,
    nodes: NodesInUse
): void {
    const known = new Map<ObjectTypeId, string[]>();
    const namesOf = (type: ObjectTypeId) => {
        const names =
            known.get(type) ?? datasetsInUse().registries.of(type)?.namesWith(nodes) ?? [];
        known.set(type, names);
        return names;
    };
    for (const { name, type, mechanic, start, end } of objects) {
        if (!type || mechanic || name === '' || name.includes('<')) {
            continue;
        }
        const plugins = datasetsInUse().registries.of(type)?.disabledPluginsOf(name) ?? [];
        if (plugins.length > 0) {
            reading.findings.push({
                check: 'disabled-plugin-name',
                range: range(start, end),
                message: disabledPluginMessage(type, name, plugins),
            });
            continue;
        }
        reading.findings.push({
            check: 'unknown-name',
            range: range(start, end),
            message: unknownNameMessage(type, name, namesOf(type)),
        });
    }
}

// --- Attributes that an object repeats ---

/** Each attribute that its object has more than once is a Finding, but the one that counts. */
function readRepeatedAttributes(
    objects: readonly ObjectAttributes[],
    range: (start: number, end: number) => Range,
    reading: FileReading
): void {
    for (const object of objects) {
        for (const { name, nameStart, aliasBefore } of repeatedAttributes(object)) {
            reading.findings.push({
                check: 'duplicate-attribute',
                range: range(nameStart, nameStart + name.length),
                message:
                    aliasBefore === undefined
                        ? `\`${name}\` is written again after this: MythicMobs uses the last one only`
                        : `\`${name}\` is the same attribute as \`${aliasBefore}\`: MythicMobs uses only one of them`,
            });
        }
    }
}

// --- Keys that a section repeats ---

/**
 * Each key that its section has already is a Finding, a top-level key that names a Node too. So is
 * one of an Option that its section has in another case too, where that one is read.
 */
function readRepeatedKeys(
    { text, fileType: { kind }, keys }: FileText<NodeFileType>,
    range: (start: number, end: number) => Range,
    reading: FileReading
): void {
    const starts = lineStarts(text);
    const notRead = new Set<number>();
    for (const { name, line, start, end, readInstead } of keys) {
        if (readInstead !== undefined) {
            notRead.add(line);
            reading.findings.push({
                check: 'duplicate-key',
                range: range(starts[line] + start, starts[line] + end),
                message: `\`${name}\` is not read: MythicMobs reads the \`${readInstead}\` of the same section`,
            });
        }
    }
    for (const { name, line, start, end, section } of findRepeatedKeys(text)) {
        if (notRead.has(line)) {
            continue;
        }
        reading.findings.push({
            check: 'duplicate-key',
            range: range(starts[line] + start, starts[line] + end),
            message:
                section === undefined
                    ? `Duplicate ${kind} ${name} found in this file`
                    : `Duplicate key ${name} found in ${section}`,
        });
    }
}

/** What the body says besides its Links: delays, variables and the like. */
function readBody(reader: NodeReader): void {
    const { node, body } = reader;
    if (node.type === 'metaskill') {
        readLambdaMechanic(node);
    }
    if (body.trim() === '') {
        return;
    }
    for (const option of reader.askedOptions) {
        const value = valueOf(reader, option);
        if (value !== undefined) {
            node.options.set(option, value);
        }
    }
    switch (node.type) {
        case 'metaskill':
            readDelays(reader);
            readSkillParameters(reader);
            break;
        case 'mob': {
            const variables = readVariables(reader);
            if (variables) {
                node.metadata.set('variables', variables);
            }
            break;
        }
    }
}

/** The first top-level option of the name, by its key in any case, or by that of an Alias. */
function optionOf({ options }: NodeReader, name: string): TopLevelOption | undefined {
    return options.find(({ key }) => (key.element?.aliasOf ?? key.right ?? key.name) === name);
}

/** What is written after the colon of a key. */
const VALUE = /\s*(.*)/y;

/**
 * The value of the first top-level option of the name, without the quotes around it (see
 * `unquoted`): `"FURNITURE"`, `'FURNITURE'` and `FURNITURE` all give `FURNITURE`.
 */
function valueOf(reader: NodeReader, name: string): string | undefined {
    const option = optionOf(reader, name);
    if (!option) {
        return undefined;
    }
    VALUE.lastIndex = option.row - reader.bodyStart + option.key.end + 1;
    return unquoted(VALUE.exec(reader.body)?.[1].trim() ?? '');
}

/**
 * The metadata key of the definition of a metaskill's Lambda Mechanic: read through
 * `lambdaMechanicOf`, written through `setLambdaMechanic`.
 */
const LAMBDA_MECHANIC = 'lambdaMechanic';

function setLambdaMechanic(node: MythicNode, mechanic: Mechanic): void {
    node.metadata.set(LAMBDA_MECHANIC, mechanic);
}

/** The definition of the Lambda Mechanic of a Node, if it is a metaskill that defines one. */
export function lambdaMechanicOf(node: MythicNode): Mechanic | undefined {
    return node.metadata.get(LAMBDA_MECHANIC) as Mechanic | undefined;
}

/**
 * A metaskill whose description says `@mechanic` is a Lambda Mechanic too. The Node keeps its
 * definition, which the store gives the readings as one of the Nodes in use: see
 * `lambdaMechanicOf`.
 */
function readLambdaMechanic(node: MythicNode): void {
    const mechanic = lambdaMechanicFrom(node.description.text, node.name.text, node.uri);
    if (mechanic) {
        setLambdaMechanic(node, mechanic);
    }
}

/** The definition of the Lambda Mechanic that the description of a metaskill says, if it says one. */
function lambdaMechanicFrom(
    description: string,
    name: string,
    documentUri: string
): Mechanic | undefined {
    if (!description.includes('@mechanic')) {
        return undefined;
    }
    return getMechanicFromComment(description.split('@mechanic', 2)[1], { name, documentUri });
}

/**
 * The definitions of the Lambda Mechanics that the metaskills of a file say, read as
 * {@link readNodes} reads them, without its Links: what lets the store know every Lambda Mechanic
 * of a scan before it reads any Link. A file with no `@mechanic` costs one search of its text.
 */
export function lambdaMechanicsIn(text: string, fileType: NodeFileType, uri: string): Mechanic[] {
    if (
        fileType.kind !== 'metaskill' ||
        !text.includes('@mechanic') ||
        rowAt(text, 0) === DISABLE_PARSING
    ) {
        return [];
    }
    return nodePlaces(text).flatMap(
        ({ start, keyRow, key }) =>
            lambdaMechanicFrom(uncommentRows(text.substring(start, keyRow)), key.text, uri) ?? []
    );
}

// --- Metaskills ---

const SkillParameterRegex = /<skill\.(?<parameter>[\w_\-]+)>/gms;

/** A metaskill with parameters, and no comment to say what they are, offers to write one. */
function readSkillParameters({ node, body, reading }: NodeReader): void {
    if (lambdaMechanicOf(node)) {
        return;
    }
    const params = new Set<string>();
    for (const match of body.matchAll(SkillParameterRegex)) {
        params.add(match.groups!.parameter);
    }
    if (params.size === 0) {
        return;
    }
    reading.marks.push({
        kind: 'createMetaskillDocumentation',
        range: node.name.range,
        command: {
            title: `🛈 Create Metaskill Documentation`,
            command: 'MythicScribe.createMetaskillDocumentation',
            arguments: [params, node.description.range.start],
        },
    });
}

/** Marks each delay with the time since the start of its list. */
function readDelays({ body, bodyStart, range, reading }: NodeReader): void {
    type Delay = { integer: number; string: string; intra: number };
    const delays: Delay[] = [{ integer: 0, string: '', intra: 0 }];
    // A key ends the list.
    const regex = new RegExp(
        String.raw`(- delay ([^\s]*))|\[|\]|(^${indentPattern}[^#:\s]+:)`,
        'gm'
    );

    function findDelays(match: RegExpExecArray): boolean {
        const last = delays[delays.length - 1];
        if (match[0] === '[') {
            delays.push({ ...last });
            return false;
        } else if (match[0] === ']') {
            if (delays.length > 1) {
                delays.pop();
            }
            return false;
        } else if (match[3]) {
            delays.length = 0;
            delays.push({ integer: 0, string: '', intra: 0 });
            return false;
        } else if (!match[2]) {
            return false;
        }
        const delayString = match[2].trim();
        const delayInteger = Number.parseInt(delayString);
        if (Number.isNaN(delayInteger)) {
            last.string += (last.string.length > 0 ? '+' : '') + delayString;
        } else if (delayInteger === 0) {
            last.intra += 1;
        } else {
            last.integer += delayInteger;
            last.intra = 0;
        }
        return true;
    }

    for (const match of body.matchAll(regex)) {
        if (!findDelays(match)) {
            continue;
        }
        const lastDelay = delays[delays.length - 1];
        let text = '⟶ ';
        const status = [0, 0, 0];
        if (lastDelay.integer > 0) {
            text += lastDelay.integer;
            status[0] = 1;
        }
        if (lastDelay.string.length > 0) {
            if (status[0] === 1) {
                text += '+';
            }
            text += lastDelay.string;
            status[1] = 1;
        }
        if (lastDelay.intra > 0) {
            if (status[0] === 1 || status[1] === 1) {
                text += ' ticks and ';
            }
            text += `${lastDelay.intra} intraticks`;
            status[2] = 1;
        } else {
            text += ' ticks';
        }
        if (status.every((s) => s === 0)) {
            continue;
        }
        const start = bodyStart + match.index;
        reading.marks.push({
            kind: 'delayTracking',
            range: range(start, start + match[0].length),
            after: text,
        });
    }
}

// --- Mobs ---

const variableEntryRegex = new RegExp(String.raw`^${indentPattern}(?<variable>[\w-]+)\s*:`, 'gm');

/** The names under the first `Variables` key. */
function readVariables(reader: NodeReader): Set<string> | undefined {
    const option = optionOf(reader, 'Variables');
    const variables =
        option &&
        keyRows(reader.body.substring(option.row - reader.bodyStart), option.key.name)[0]?.text;
    if (variables === undefined) {
        return undefined;
    }
    return new Set(
        [...variables.matchAll(variableEntryRegex)].map((match) => match.groups!.variable)
    );
}
