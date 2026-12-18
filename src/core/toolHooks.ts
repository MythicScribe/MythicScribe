/**
 * The Tool hooks of the External tools (ADR 0006): which values of a config file each one
 * matches, by what they are, whether it is shown, and which URL it opens with a value.
 */
import { getExternalTools } from './datasets/externalTools';
import { withSpecialCharactersTurnedBack } from './datasets/specialCharacters';
import type { ExternalTool, ToolHook, ToolParameters } from './datasets/types/generated';
import type { FileTypeInfo } from './fileType';
import { attributesOfMechanicLines, linesOfKeys, type ObjectAttributes } from './mechanicLine';
import { type AddedParameters, asLinkTarget, outgoingUrl } from './outgoingUrls';
import { findOptionValues } from './schemas/schemaElement';
import { getSettings } from './settings';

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
    /** The object of the Mechanic line whose attribute it is: none for an Option's. */
    object?: ObjectAttributes;
}

/** A Tool hook, and the External tool that has it. */
interface ToolHookOfTool {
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
function toolHookValues(text: string, type: ValuesFileType, uri?: string): ToolHookValue[] {
    const values: ToolHookValue[] = [];
    if (type.schema) {
        for (const { key, values: written } of findOptionValues(text, type.schema, { uri })) {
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
            });
        }
    }
    for (const object of attributesOfMechanicLines(text, linesOfKeys(type))) {
        for (const { attribute, value, start, end } of object.attributes) {
            if (attribute?.enumName || attribute?.text) {
                values.push({
                    value,
                    places: [{ start, end }],
                    enum: attribute.enumName,
                    text: attribute.text,
                    object,
                });
            }
        }
    }
    return values.sort((a, b) => a.places[0].start - b.places[0].start);
}

/**
 * Whether the Tool hook is shown: as `MythicScribe.toolHooks` says, by its key `<tool>.<hook>`, or
 * else as its Dataset's `shown` says.
 */
function isToolHookShown(tool: ExternalTool, toolHook: ToolHook): boolean {
    return getSettings().toolHookShown(`${tool.name}.${toolHook.name}`) ?? toolHook.shown;
}

/** Whether a Tool hook matches a value: by its Enum, in any case, or as a Text. */
function matches(toolHook: ToolHook, value: ToolHookValue): boolean {
    const match = toolHook.match;
    return 'enum' in match ? match.enum.toLowerCase() === value.enum : value.text;
}

/**
 * The Tool hooks of the External tools in use that have the form, match the value and are shown,
 * in the order of the tools and of their Tool hooks.
 */
function matchingToolHooks(value: ToolHookValue, form: ToolHook['form']): ToolHookOfTool[] {
    return getExternalTools().flatMap((tool) =>
        (tool.hooks ?? [])
            .filter(
                (toolHook) =>
                    toolHook.form === form &&
                    matches(toolHook, value) &&
                    isToolHookShown(tool, toolHook)
            )
            .map((toolHook) => ({ tool, toolHook }))
    );
}

/**
 * The value of another attribute of the value's object, by any of its names: as written, or else
 * its default value in the Datasets. None for a value of an Option.
 */
function attributeOf(value: ToolHookValue, name: string): string | undefined {
    const object = value.object;
    if (!object) {
        return undefined;
    }
    const known = object.object.mechanic?.getAttributeByName(name);
    const written = object.attributes.find((attribute) =>
        known ? attribute.attribute === known : attribute.name.toLowerCase() === name.toLowerCase()
    );
    return written?.value ?? known?.default_value ?? undefined;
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
            written = attributeOf(value, parameter.attribute);
        } else {
            written = parameter.constant;
        }
        if (written !== undefined) {
            found[name] = written;
        }
    }
    return found;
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
    return outgoingUrl(
        tool.url,
        { campaign: 'tools', content: toolHook.form },
        toolHookParameters(toolHook, value)
    );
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
    uri?: string
): ToolHookLinks | undefined {
    for (const value of toolHookValues(text, type, uri)) {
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

/**
 * The Markdown of a hover with these links, one on each row. The titles are the data's, shown as
 * written: each punctuation character that Markdown reads is escaped.
 */
export function toolHookHoverText(links: readonly ToolHookLink[]): string {
    return links
        .map(
            ({ title, url }) =>
                `[${title.replace(/[!-/:-@[-`{-~]/g, '\\$&')}](${asLinkTarget(url)})`
        )
        .join('\n\n');
}
