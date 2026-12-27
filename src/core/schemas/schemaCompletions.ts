/**
 * What can be written under an Option: on a new row, the options, the dash of a list or the key
 * of a map that can go there; after a key or a dash, the values of its element. `schemaElement.ts`
 * says which element applies. By the type of an element, `afterKey` gives the item of an option,
 * and `valuesOf` the values, the parts of a tuple included. A map and a list open the rows under
 * their key the same way wherever their option is offered: {@link ROWS_UNDER}.
 */
import { type CompletionItem, CompletionItemKind, MarkupKind } from 'vscode-languageserver-types';

import { overWritten, snippet } from '../completionCommands';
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
import {
    endOfValue,
    endOfWholeValue,
    hasNoBlank,
    isAtFirstWord,
    rangesOf,
    rowAt,
    rowStart,
    spaceToAdd,
} from '../textPlaces';
import { findElement, findOptions, offeredOptions } from './schemaElement';
import { datasetsInUse } from '../datasets/datasetsInUse';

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
    const valuePlace = { text, offset, row, before, written: '', nodes };
    return valueCompletions(line, valuePlace, schema, place);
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
    text: string;
    offset: number;
    /** The whole row. */
    row: string;
    /** The row up to the cursor. */
    before: string;
    /**
     * The value written up to the cursor, after the key or the dash of the row. For an item of a csv
     * or a part of a tuple, only what is written of that one.
     */
    written: string;
    /** A blank ends the value: another part, a weight or an amount can follow it. */
    endsAtBlank?: boolean;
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
    line: number,
    place: ValuePlace,
    schema: Schema,
    { uri }: { uri?: string }
): CompletionItem[] | undefined {
    const found = findElement(place.text, line, schema, { uri, nodes: place.nodes });
    if (!found?.element || !found.offered || isBeforeValue(place, found.valueStart)) {
        return undefined;
    }
    const value = place.before.substring(found.valueStart);
    // After a key, the spaces before the value are not part of it.
    const written = found.key ? value.trimStart() : value;
    return valuesOf(found.element, { ...place, written }, LAST);
}

/**
 * Whether the cursor is before the value that starts at a column: in or before its key, or before
 * its dash. In the blanks that end a row, after its dash, it is where a value can go.
 */
function isBeforeValue({ row, before }: ValuePlace, valueStart: number): boolean {
    return before.length < valueStart && row.substring(before.length).trim() !== '';
}

/** The values of an element at a place, by its type. */
function valuesOf(
    element: SchemaElement,
    place: ValuePlace,
    next: Next
): CompletionItem[] | undefined {
    switch (element.type) {
        case SchemaElementTypes.BOOLEAN:
            return listedValues(['true', 'false'], place, next);
        case SchemaElementTypes.ENUM:
            return element.dataset ? enumValues(element.dataset, place, next) : undefined;
        case SchemaElementTypes.CSV: {
            // The values before the last comma are written already.
            const otherValues = withoutOpening(place.written).split(',');
            const last = { ...place, written: otherValues.pop()! };
            const items = element.dataset
                ? enumValues(element.dataset, last, next)
                : listedValues(element.values, last, next);
            const others = otherValues.map((value) => value.trim().toLowerCase());
            return items?.filter(({ label }) => !others.includes(label.toLowerCase()));
        }
        case SchemaElementTypes.LIST:
            return listValues(element, place, next);
        case SchemaElementTypes.ENTRY_LIST:
            return partValues(element.entries, place);
        default:
            return listedValues(element.values, place, next);
    }
}

/** What is written of a value, without the blanks, the quote or the bracket that open it. */
function withoutOpening(written: string): string {
    return written.replace(/^[\s["']+/, '');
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
        // Whether something follows a value with no listed values, its Schema does not say.
        place = { ...place, endsAtBlank: element.values !== undefined };
        if (isAtFirstWord(place.row, place.before)) {
            // Asked right after the dash, each value puts a space before itself.
            const space = place.written === '' ? spaceToAdd(place.before) : '';
            return element.dataset
                ? enumValues(element.dataset, place, element.values ? ANOTHER : next, space)
                : listedValues(element.values, place, next, space);
        }
        const afterFirst = /\s$/.test(place.before) && wordsWritten(place.written) === 1;
        return element.dataset && afterFirst
            ? listedValues(element.values, { ...place, written: '' }, next)
            : undefined;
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
function wordsWritten(written: string): number {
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
 * The values of the part of a tuple that the cursor is in: the words written before the word at the
 * cursor count the parts before it. Each part but the last writes a space after its value and asks
 * for the next, unless a blank follows the value already.
 */
function partValues(
    parts: SchemaElement[] | undefined,
    place: ValuePlace
): CompletionItem[] | undefined {
    if (!parts?.length) {
        return undefined;
    }
    const written = place.written.split(/\s/).at(-1)!;
    const index = wordsWritten(place.written.slice(0, place.written.length - written.length));
    const part = parts[index];
    const blankFollows = /[ \t]/.test(place.text.charAt(endOfValue(place.text, place.offset)));
    const hasNext = parts.length > index + 1;
    const partPlace = { ...place, written, endsAtBlank: true };
    return part && valuesOf(part, partPlace, hasNext && !blankFollows ? ANOTHER : LAST);
}

/**
 * The values of an Enum, with the Nodes in use, each with its description, after the space that goes
 * before it, if any. Where a blank ends the value, one with a blank in it is left out.
 */
function enumValues(
    enumName: string,
    place: ValuePlace,
    next: Next,
    space = ''
): CompletionItem[] | undefined {
    const dataset = datasetsInUse().enums.getEnum(enumName);
    if (!dataset) {
        return undefined;
    }
    const values = [...dataset.getDataset(place.nodes)].filter(
        ([value]) => !place.endsAtBlank || hasNoBlank(value)
    );
    const items = values.map(([value, { description }]) => {
        const kind = next.again ? CompletionItemKind.EnumMember : CompletionItemKind.Enum;
        const item = valueItem(value, kind, space + value, next);
        item.detail = description;
        return item;
    });
    return overValue(items, place);
}

/** The values that an element lists, in their order, after the space that goes before each, if any. */
function listedValues(
    values: string[] | undefined,
    place: ValuePlace,
    next: Next,
    space = ''
): CompletionItem[] | undefined {
    const items = values?.map((value, index) => ({
        ...valueItem(value, CompletionItemKind.EnumMember, space + value, next),
        sortText: index.toString().padStart(4, '0'),
    }));
    return items && overValue(items, place);
}

/** The items of a value, over what is written of it. */
function overValue(items: CompletionItem[], { text, offset, written, endsAtBlank }: ValuePlace) {
    const end = endsAtBlank ? endOfValue(text, offset) : endOfWholeValue(text, offset);
    return overWritten(items, text, offset - withoutOpening(written).length, offset, end);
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
