/**
 * What can be written under an Option: on a new row, the options, the dash of a list or the key
 * of a map that can go there; after a key or a dash, the values of its element. `schemaElement.ts`
 * says which element applies. By the type of an element, `afterKey` gives the item of an option,
 * and `valuesOf` the values, the parts of a tuple included. A map and a list open the rows under
 * their key the same way wherever their option is offered: {@link ROWS_UNDER}.
 */
import { type CompletionItem, CompletionItemKind, MarkupKind } from 'vscode-languageserver-types';

import { snippet } from '../completionCommands';
import type { NodesInUse } from '../mythicnodes/nodesInUse';
import {
    getKeySchema,
    type ListSchemaElement,
    type Schema,
    type SchemaElement,
    SchemaElementSpecialKeys,
    SchemaElementTypes,
    type SchemaKeys,
} from '../objectInfos';
import { rangesOf, rowAt, rowStart, spaceAfterDash } from '../textPlaces';
import { findElement, findOptions, offeredOptions } from './schemaElement';
import { getScribeEnumHandler } from '../datasets/datasetsInUse';

/**
 * The completions at an offset of a text, by its Schema, with the Nodes in use, which the values
 * of a Composed Enum and the variables of a mob come from: on a blank row, when asked or on a new
 * row (`\n`), what can go there; elsewhere, when asked, the values after the key or dash of the row.
 */
export function schemaCompletionsAt(
    text: string,
    offset: number,
    schema: Schema,
    trigger: string | undefined,
    nodes: NodesInUse,
    place: { uri?: string; indent?: number } = {}
): CompletionItem[] | undefined {
    const row = rowAt(text, offset);
    const { line } = rangesOf(text)(offset, offset).start;
    if (row.trim() === '') {
        return trigger === undefined || trigger === '\n'
            ? newRowCompletions(text, line, row, schema, { ...place, nodes })
            : undefined;
    }
    if (trigger !== undefined) {
        return undefined;
    }
    const before = row.substring(0, offset - rowStart(text, offset));
    return valueCompletions(text, line, { row, before, written: '', nodes }, schema, place);
}

// --- A new row ---

function newRowCompletions(
    text: string,
    line: number,
    row: string,
    schema: Schema,
    { uri, indent = 2, nodes }: { uri?: string; indent?: number; nodes: NodesInUse }
): CompletionItem[] | undefined {
    const column = row.length - row.trimStart().length;
    const found = findOptions(text, line, column, schema, { indent, uri, nodes });
    if (!found) {
        return undefined;
    }
    const indentation = ' '.repeat(found.column - column);
    switch (found.kind) {
        case 'list':
            return [
                snippet('-', `${indentation}- $0`, CompletionItemKind.Snippet, true),
                ...optionCompletions(found.siblings ?? {}, indentation, nodes),
            ];
        case 'map':
            return [snippet('New Key', `${indentation}$1: $2`, CompletionItemKind.Snippet, true)];
        case 'options':
            return optionCompletions(found.options, indentation, nodes);
    }
}

/**
 * An item of each option of a Schema: those of an `*ARRAY` key are the names of its Enum, with the
 * Nodes in use.
 */
function optionCompletions(
    schema: Schema,
    indentation: string,
    nodes: NodesInUse
): CompletionItem[] {
    const items: CompletionItem[] = [];
    for (const [key, element] of Object.entries(schema)) {
        if (key === SchemaElementSpecialKeys.WILDKEY) {
            const display = schema[SchemaElementSpecialKeys.WILDKEY]!.display;
            items.push(snippet(display, `${indentation}$1:`, CompletionItemKind.File, false));
            continue;
        }
        const options =
            key === SchemaElementSpecialKeys.ARRAYKEY
                ? [...element.possibleKeyValues!(nodes)].map(([name, value]) => ({
                      key: name,
                      element: { ...element, description: value.description || '' },
                  }))
                : [{ key, element }];
        for (const option of options) {
            const item = optionCompletion(option.key, option.element, indentation);
            if (option.element.default !== undefined) {
                // Markdown already, as in the hover.
                item.documentation = {
                    kind: MarkupKind.Markdown,
                    value: `Default ${option.element.default}`,
                };
            }
            items.push(item);
        }
    }
    return items;
}

/** The item of an option: its key, and what its type writes after it. */
function optionCompletion(
    key: string,
    element: SchemaElement,
    indentation: string
): CompletionItem {
    const [kind, after] = afterKey(element, indentation);
    const item = snippet(key, `${indentation}${key}:${after}`, kind, true);
    item.detail = element.description;
    return item;
}

/** What the key of a map or a list writes after its colon: the first row under it, at the indent. */
const ROWS_UNDER: Partial<Record<SchemaElementTypes, (indentation: string) => string>> = {
    [SchemaElementTypes.LIST]: (indentation) => `\n${indentation}- $0`,
    [SchemaElementTypes.KEY]: (indentation) => `\n${indentation}  $0`,
};

/**
 * The kind of the item of an option, and what it writes after the colon of its key. The values come
 * with the request that the item makes, never as a choice snippet (`${1|true,false|}`): VS Code
 * keeps offering the choices, and nothing else, once such an item is undone.
 */
function afterKey(element: SchemaElement, indentation: string): [CompletionItemKind, string] {
    const rowsUnder = ROWS_UNDER[element.type];
    if (rowsUnder) {
        return [CompletionItemKind.Property, rowsUnder(indentation)];
    }
    switch (element.type) {
        case SchemaElementTypes.BOOLEAN:
            return [CompletionItemKind.Property, ' $0'];
        case SchemaElementTypes.ENUM:
            return [CompletionItemKind.Enum, ' $0'];
        case SchemaElementTypes.ENTRY_LIST:
            return [CompletionItemKind.Snippet, ' $0'];
        case SchemaElementTypes.KEY_LIST:
            return [CompletionItemKind.Property, `\n${indentation}  $1: $2$0`];
        default:
            return [CompletionItemKind.File, ' $0'];
    }
}

// --- Values ---

/** Where values are asked for: the row up to the cursor, and its written value. */
interface ValuePlace {
    /** The whole row. */
    row: string;
    /** The row up to the cursor. */
    before: string;
    /** The value written up to the cursor, after the key or the dash of the row. */
    written: string;
    /** The Nodes in use, which the values of a Composed Enum come from. */
    nodes: NodesInUse;
}

/** What an item of a value writes after it: the next part of a tuple asks for completions. */
interface Next {
    suffix: string;
    again: boolean;
}

const LAST: Next = { suffix: '', again: false };
const ANOTHER: Next = { suffix: ' ', again: true };

function valueCompletions(
    text: string,
    line: number,
    place: ValuePlace,
    schema: Schema,
    { uri }: { uri?: string }
): CompletionItem[] | undefined {
    const found = findElement(text, line, schema, { uri, nodes: place.nodes });
    if (!found?.element || !found.offered) {
        return undefined;
    }
    const value = place.before.substring(found.valueStart);
    // After a key, the spaces before the value are not part of it.
    const written = found.key ? value.trim() : value;
    return valuesOf(found.element, { ...place, written }, LAST);
}

/** The values of an element at a place, by its type. */
function valuesOf(
    element: SchemaElement,
    place: ValuePlace,
    next: Next
): CompletionItem[] | undefined {
    switch (element.type) {
        case SchemaElementTypes.BOOLEAN:
            return listedValues(['true', 'false'], '', next);
        case SchemaElementTypes.ENUM:
            return element.dataset ? enumValues(element.dataset, '', next, place.nodes) : undefined;
        case SchemaElementTypes.CSV: {
            const items = element.dataset
                ? enumValues(element.dataset, '', next, place.nodes)
                : listedValues(element.values, '', next);
            // The values before the last comma are written already.
            const written = place.written
                .split(',')
                .slice(0, -1)
                .map((value) => value.trim().toLowerCase());
            return items?.filter(({ label }) => !written.includes(label.toLowerCase()));
        }
        case SchemaElementTypes.LIST:
            return listValues(element, place, next);
        case SchemaElementTypes.ENTRY_LIST:
            return partValues(element.entries, place);
        default:
            return listedValues(element.values, '', next);
    }
}

/**
 * The values of the element of a list: the options of a section, or its values after the dash. An
 * element with an Enum and listed values holds one of each, such as `- SHARPNESS 5`.
 */
function listValues(
    element: ListSchemaElement,
    place: ValuePlace,
    next: Next
): CompletionItem[] | undefined {
    if (element.keys) {
        return sectionOptions(element.keys);
    }
    if (element.dataset || element.values) {
        const space = spaceAfterDash(place.row, place.before);
        if (space !== undefined) {
            return element.dataset
                ? enumValues(element.dataset, space, element.values ? ANOTHER : next, place.nodes)
                : listedValues(element.values, space, next);
        }
        const afterFirst = /\s$/.test(place.before) && wordsWritten(place) === 1;
        return element.dataset && afterFirst ? listedValues(element.values, '', next) : undefined;
    }
    return partValues(element.entries, place);
}

/** The options of the section that an element of a list is: each one's key and what follows. */
function sectionOptions(keys: SchemaKeys): CompletionItem[] {
    return Object.entries(offeredOptions(getKeySchema(keys)))
        .filter(([key]) => !key.startsWith('*'))
        .map(([key, child]) => {
            const after = ROWS_UNDER[child.type]?.('') ?? ' $0';
            const item = snippet(key, `${key}:${after}`, CompletionItemKind.Property, true);
            item.detail = child.description;
            return item;
        });
}

/** How many words, separated by spaces, are written. A group in braces is part of its word. */
function wordsWritten({ written }: ValuePlace): number {
    return (
        written
            // Each `{` up to its next `}` goes. A `{` with no `}` after it keeps the rest of the
            // row, so the match never fails and the row is read once.
            .replace(/\{[^}]*\}?/g, (braces) => (braces.endsWith('}') ? '' : braces))
            .trimStart()
            .split(' ')
            .filter((word) => word !== '').length
    );
}

/**
 * The values of the part of a tuple that the cursor is in: the words written count the parts
 * before it. Each part but the last writes a space after its value and asks for the next.
 */
function partValues(
    parts: SchemaElement[] | undefined,
    place: ValuePlace
): CompletionItem[] | undefined {
    if (!parts?.length) {
        return undefined;
    }
    const index = wordsWritten(place);
    const part = parts[index];
    const hasNext = parts.length > index + 1;
    return part && valuesOf(part, place, hasNext ? ANOTHER : LAST);
}

/** The values of an Enum, with the Nodes in use, each with its description. */
function enumValues(
    enumName: string,
    prefix: string,
    next: Next,
    nodes: NodesInUse
): CompletionItem[] | undefined {
    const dataset = getScribeEnumHandler().getEnum(enumName);
    if (!dataset) {
        return undefined;
    }
    return [...dataset.getDataset(nodes)].map(([value, { description }]) => {
        const kind = next.again ? CompletionItemKind.EnumMember : CompletionItemKind.Enum;
        const item = valueItem(value, kind, prefix + value, next);
        item.detail = description;
        return item;
    });
}

/** The values that an element lists, in their order. */
function listedValues(
    values: string[] | undefined,
    prefix: string,
    next: Next
): CompletionItem[] | undefined {
    return values?.map((value, index) => ({
        ...valueItem(value, CompletionItemKind.EnumMember, prefix + value, next),
        sortText: index.toString().padStart(4, '0'),
    }));
}

function valueItem(
    label: string,
    kind: CompletionItemKind,
    text: string,
    next: Next
): CompletionItem {
    return snippet(label, text + next.suffix, kind, next.again);
}

// --- Items ---
