/**
 * The Tool hooks of the External tools (ADR 0006): which values of a config file each one
 * matches, by what they are, whether it is shown, and which URL it opens with a value.
 */
import type { Command } from 'vscode-languageserver-types';

import { getExternalTools } from './datasets/externalTools';
import { withSpecialCharactersTurnedBack } from './datasets/specialCharacters';
import type {
    ExternalTool,
    TextKindValue,
    ToolHook,
    ToolParameters,
} from './datasets/types/generated';
import type { FileTypeInfo } from './fileType';
import type { NodesInUse } from './mythicnodes/nodesInUse';
import {
    attributesOfMechanicLines,
    attributeValueOf,
    linesOfKeys,
    type ObjectAttributes,
} from './mechanicLine';
import { type AddedParameters, markdownLink, outgoingUrl, type ShownAt } from './outgoingUrls';
import { findOptionValues } from './schemas/schemaElement';
import { getSettings } from './settings';
import { blankComments, rowStart } from './textPlaces';

/** Where something starts and ends in a text. */
interface TextPlace {
    start: number;
    end: number;
}

/**
 * A value of a config file that a Tool hook can match: of an attribute on a Mechanic line, or of
 * an Option, whose Enum or Text marker says what it is.
 */
interface ToolHookValue {
    /** As MythicMobs reads it: the elements of a list, such as a `Lore`, one on each row. */
    value: string;
    /** Where it is written: the value, or each element of its list. */
    places: TextPlace[];
    /** The Enum of its attribute or Option, in lower case. */
    enum?: string;
    /** Whether its attribute or Option is a Text. */
    text: boolean;
    /**
     * The Text kind of its attribute or Option, as the Dataset writes it: none for a Text of no
     * known place, or a value that is no Text.
     */
    textKind?: string;
    /** The object of the Mechanic line whose attribute it is: none for an Option's. */
    object?: ObjectAttributes;
}

/** A Tool hook, and the External tool that has it. */
interface ToolHookOfExternalTool {
    tool: ExternalTool;
    toolHook: ToolHook;
}

/** What a file type gives the reading of its values: its Schema, and its keys of Mechanic lines. */
type ValuesFileType = Pick<FileTypeInfo, 'schema' | 'lineKeys'>;

/**
 * Each value of the text that a Tool hook can match, in the order of the text: those of the
 * attributes on its Mechanic lines and of its Options that have an Enum or are a Text. A list
 * Option is one value, of all its elements.
 */
function toolHookValues(
    text: string,
    type: ValuesFileType,
    nodes: NodesInUse,
    uri?: string
): ToolHookValue[] {
    const values: ToolHookValue[] = [];
    if (type.schema) {
        for (const { key, values: written } of findOptionValues(text, type.schema, {
            uri,
            nodes,
        })) {
            const element = key.element;
            const enumName = element && 'dataset' in element ? element.dataset : undefined;
            if (!enumName && !element?.text) {
                continue;
            }
            values.push({
                value: written.map(({ value }) => value).join('\n'),
                places: written.map(({ start, end }) => ({ start, end })),
                enum: enumName?.toLowerCase(),
                text: element?.text === true,
                textKind: element?.textKind,
            });
        }
    }
    // Blanked of comments: one before a value that goes on to another row hides that row's objects.
    for (const object of attributesOfMechanicLines(blankComments(text), linesOfKeys(type), nodes)) {
        for (const { attribute, value, start, end } of object.attributes) {
            if (attribute?.enumName || attribute?.text) {
                values.push({
                    value,
                    places: [{ start, end }],
                    enum: attribute.enumName,
                    text: attribute.text,
                    textKind: attribute.textKind,
                    object,
                });
            }
        }
    }
    return values.sort((a, b) => a.places[0].start - b.places[0].start);
}

/** The key of a Tool hook in `MythicScribe.toolHooks`: `<tool>.<hook>`. */
function toolHookKey(tool: ExternalTool, toolHook: ToolHook): string {
    return `${tool.name}.${toolHook.name}`;
}

/**
 * Whether the Tool hook of the key `<tool>.<hook>` is shown: as `MythicScribe.toolHooks` says, or
 * else as its Dataset's `shown` says.
 */
export function isToolHookShown(key: string, shownByData: boolean): boolean {
    return getSettings().toolHookShown(key) ?? shownByData;
}

/** Whether a Tool hook matches a value: by its Enum, in any case, or as a Text. */
function matches(toolHook: ToolHook, value: ToolHookValue): boolean {
    const match = toolHook.match;
    return 'enum' in match ? match.enum.toLowerCase() === value.enum : value.text;
}

/**
 * The Tool hooks of the form of the External tools in use, in the order of the External tools and
 * of their Tool hooks.
 */
function toolHooksOfForm(form: ToolHook['form']): ToolHookOfExternalTool[] {
    return getExternalTools().flatMap((tool) =>
        (tool.hooks ?? [])
            .filter((toolHook) => toolHook.form === form)
            .map((toolHook) => ({ tool, toolHook }))
    );
}

/** The Tool hooks of the form that match the value and are shown, in their order. */
function matchingToolHooks(value: ToolHookValue, form: ToolHook['form']): ToolHookOfExternalTool[] {
    return toolHooksOfForm(form).filter(
        ({ tool, toolHook }) =>
            matches(toolHook, value) && isToolHookShown(toolHookKey(tool, toolHook), toolHook.shown)
    );
}

/** The parameters, by name, with their values: one with no value is left out. */
function parametersOf(
    parameters: ToolParameters | undefined,
    value: ToolHookValue
): Record<string, string> {
    const found: Record<string, string> = {};
    for (const [name, parameter] of Object.entries(parameters ?? {})) {
        let written: string | undefined;
        if ('value' in parameter) {
            written = withSpecialCharactersTurnedBack(value.value);
        } else if ('attribute' in parameter) {
            // Another attribute of the value's object: none for a value of an Option.
            written = value.object && attributeValueOf(value.object, parameter.attribute);
        } else if ('constant' in parameter) {
            written = parameter.constant;
        } else {
            written = textOfKind(parameter, value.textKind);
        }
        if (written !== undefined) {
            found[name] = written;
        }
    }
    return found;
}

/**
 * The text that a parameter by Text kind gives a value of the kind: the map's for the kind, else
 * its `otherwise`, if it has one. A kind that the map does not name, known or not, is as none.
 */
function textOfKind(parameter: TextKindValue, textKind: string | undefined): string | undefined {
    const { byTextKind, otherwise } = parameter;
    return textKind !== undefined && Object.hasOwn(byTextKind, textKind)
        ? byTextKind[textKind]
        : otherwise;
}

/** Where a URL of the Tool hook is shown: in the campaign `tools`, with its form as content. */
function shownAtOf(toolHook: ToolHook): ShownAt {
    return { campaign: 'tools', content: toolHook.form };
}

/** The parameters of the Tool hook's URL with the value, in its query and its anchor. */
function toolHookParameters(toolHook: ToolHook, value: ToolHookValue): AddedParameters {
    return {
        query: parametersOf(toolHook.query, value),
        anchor: parametersOf(toolHook.anchor, value),
    };
}

/**
 * The URL that the Tool hook opens with the value: the tool's, with the parameters of the Tool
 * hook, tagged by `outgoingUrl` in the campaign `tools`, with the Tool hook's form as content.
 */
function toolHookUrl(tool: ExternalTool, toolHook: ToolHook, value: ToolHookValue): string {
    return outgoingUrl(tool.url, shownAtOf(toolHook), toolHookParameters(toolHook, value));
}

/** A link of a Tool hook: what it says, and the URL it opens. */
export interface ToolHookLink {
    title: string;
    url: string;
}

/** The links of the Tool hooks on a value, and where the part of the value hovered is. */
export interface ToolHookLinks extends TextPlace {
    links: ToolHookLink[];
}

/**
 * The links of the shown Tool hooks of form `hover` that match the value at the offset, and the
 * place of the value, or of the element of its list, that holds the offset. None where no value
 * is, or no Tool hook matches it.
 */
export function toolHookLinksAt(
    text: string,
    offset: number,
    type: ValuesFileType,
    nodes: NodesInUse,
    uri?: string
): ToolHookLinks | undefined {
    for (const value of toolHookValues(text, type, nodes, uri)) {
        const place = value.places.find(({ start, end }) => start <= offset && offset <= end);
        if (!place) {
            continue;
        }
        const links = matchingToolHooks(value, 'hover').map(({ tool, toolHook }) => ({
            title: toolHook.title,
            url: toolHookUrl(tool, toolHook, value),
        }));
        return links.length > 0 ? { ...place, links } : undefined;
    }
    return undefined;
}

/** The Markdown of a hover with these links, one on each row, their titles shown as written. */
export function toolHookHoverText(links: readonly ToolHookLink[]): string {
    return links.map(({ title, url }) => markdownLink(title, url)).join('\n\n');
}

/** The command that a Tool hook's Mark runs: it opens a URL as `openUrl` does, with its arguments. */
export const OPEN_TOOL_HOOK = 'MythicScribe.openToolHook';

/** A Node, for the Marks of scope `node`: where its name is, and where it starts and ends. */
interface NodeOfMarks extends TextPlace {
    name: TextPlace;
}

/**
 * A Mark of a Tool hook of form `mark`, on the place it is drawn: a CodeLens with the Tool hook's
 * title that opens its tool, and the tool's icon in the gutter.
 */
export interface ToolHookMark extends TextPlace {
    /** The Tool hook's key in `MythicScribe.toolHooks`, `<tool>.<hook>`. */
    key: string;
    /** Whether its Dataset shows it, while the user does not turn it on or off. */
    shown: boolean;
    /** The tool's icon, a `data:` URI, if it has one. */
    icon?: string;
    /** The CodeLens's: its title, and the command that opens the tool with the values. */
    command: Command;
    /** Where the values that it opens the tool with are: an edit there makes it wrong. */
    reads: TextPlace;
}

/**
 * The Marks of the Tool hooks of form `mark` in the text, shown or not, in the order of the text:
 * of scope `line`, one on each row with a value that the Tool hook matches, the first of the row;
 * of scope `node`, one on the name of each Node with a value that it matches, that opens the
 * tool with every such value of the Node. `nodes` are the places of the Nodes, `inUse` the Nodes
 * in use, whose Lambda Mechanics a line can call.
 */
export function toolHookMarks(
    text: string,
    type: ValuesFileType,
    nodes: readonly NodeOfMarks[],
    inUse: NodesInUse,
    uri?: string
): ToolHookMark[] {
    const toolHooks = toolHooksOfForm('mark');
    if (toolHooks.length === 0) {
        return [];
    }
    const values = toolHookValues(text, type, inUse, uri);
    const marks = toolHooks.flatMap(({ tool, toolHook }) => {
        const matched = values.filter((value) => matches(toolHook, value));
        if (toolHook.scope === 'line') {
            return lineMarks(text, tool, toolHook, matched);
        }
        return toolHook.scope === 'node' ? nodeMarks(tool, toolHook, matched, nodes) : [];
    });
    return marks.sort((a, b) => a.start - b.start);
}

/** The Marks of a Tool hook of scope `line`: one on the first value it matches on each row. */
function lineMarks(
    text: string,
    tool: ExternalTool,
    toolHook: ToolHook,
    matched: readonly ToolHookValue[]
): ToolHookMark[] {
    const rows = new Set<number>();
    const marks: ToolHookMark[] = [];
    for (const value of matched) {
        const [first] = value.places;
        const row = rowStart(text, first.start);
        if (rows.has(row)) {
            continue;
        }
        rows.add(row);
        const last = value.places[value.places.length - 1];
        marks.push(
            markOf(tool, toolHook, first, toolHookParameters(toolHook, value), {
                start: first.start,
                end: last.end,
            })
        );
    }
    return marks;
}

/** The Marks of a Tool hook of scope `node`: one on the name of each Node with a value it matches. */
function nodeMarks(
    tool: ExternalTool,
    toolHook: ToolHook,
    matched: readonly ToolHookValue[],
    nodes: readonly NodeOfMarks[]
): ToolHookMark[] {
    return nodes.flatMap((node) => {
        const inNode = matched.filter(
            ({ places }) => node.start <= places[0].start && places[0].start <= node.end
        );
        if (inNode.length === 0) {
            return [];
        }
        return [
            markOf(tool, toolHook, node.name, numberedParameters(toolHook, inNode), {
                start: inNode[0].places[0].start,
                end: Math.max(...inNode.flatMap(({ places }) => places.map(({ end }) => end))),
            }),
        ];
    });
}

/**
 * The parameters of a Tool hook's URL with several values, in their order: `{i}` in a
 * parameter's name is the number of the value, from 0. A name with no `{i}` takes the first.
 */
function numberedParameters(toolHook: ToolHook, values: readonly ToolHookValue[]): AddedParameters {
    const numbered = { query: {} as Record<string, string>, anchor: {} as Record<string, string> };
    values.forEach((value, index) => {
        const parameters = toolHookParameters(toolHook, value);
        for (const part of ['query', 'anchor'] as const) {
            for (const [name, written] of Object.entries(parameters[part] ?? {})) {
                numbered[part][name.replaceAll('{i}', String(index))] ??= written;
            }
        }
    });
    return numbered;
}

/** The Mark of a Tool hook at a place, that opens its tool with the parameters. */
function markOf(
    tool: ExternalTool,
    toolHook: ToolHook,
    place: TextPlace,
    parameters: AddedParameters,
    reads: TextPlace
): ToolHookMark {
    return {
        start: place.start,
        end: place.end,
        key: toolHookKey(tool, toolHook),
        shown: toolHook.shown,
        icon: tool.icon,
        command: {
            title: toolHook.title,
            command: OPEN_TOOL_HOOK,
            arguments: [tool.url, shownAtOf(toolHook), parameters],
        },
        reads,
    };
}
