/**
 * What can be written here: the completions at an offset of a text, from the families of the place.
 * The rules of each family are in its own module; this one routes to them, and sends the links
 * of every item's documentation out through `outgoingMarkdown`.
 */
import { type CompletionItem, MarkupKind } from 'vscode-languageserver-types';

import {
    commentTagCompletionsAt,
    commentTagValuesAt,
    lineCommentCompletionsAt,
} from './commentCompletions';
import { overWritten } from './completionCommands';
import type { FileTypeInfo } from './fileType';
import type { NodesInUse } from './mythicnodes/nodesInUse';
import {
    mechanicLineCompletionsAt,
    mechanicLineTriggerCharacters,
} from './mechanicLineCompletions';
import { outgoingMarkdown } from './outgoingUrls';
import { schemaCompletionsAt } from './schemas/schemaCompletions';
import { isInComment, rowAt, rowStart, symbolBefore } from './textPlaces';
import { datasetsInUse } from './datasets/datasetsInUse';
import { segmentBeingWritten } from './datasets/ScribePlaceholder';

/** What the editor knows of a request besides its text. */
export interface CompletionPlace {
    /** The document of the text: what a Schema takes from where it is asked is read from it. */
    uri?: string;
    /** The columns of one indent in the editor: 2 if not given. */
    indent?: number;
}

/** A request for completions, as `completionsAt` takes it. */
interface Request {
    text: string;
    offset: number;
    fileType: FileTypeInfo | undefined;
    trigger: string | undefined;
    nodes: NodesInUse;
    place: CompletionPlace;
}

/** A family of completions: the characters whose typing asks it, and what it offers. */
interface Family {
    triggers: readonly string[];
    offer(request: Request): CompletionItem[] | undefined;
}

/**
 * A placeholder's segments, after its `<` or a `.` in it, outside comments: just typed, or the
 * last symbol before the cursor when the user asks. A case's values can be Nodes in use. Each goes
 * over what is written of its segment.
 */
const placeholders: Family = {
    triggers: ['<', '.'],
    offer({ text, offset, trigger, nodes }) {
        const row = rowAt(text, offset);
        const column = offset - rowStart(text, offset);
        if (isInComment(text, offset)) {
            return undefined;
        }
        const symbol = symbolBefore(text, offset, trigger);
        if (!['<', '.'].includes(symbol)) {
            return undefined;
        }
        const items = datasetsInUse().placeholders.completionsAt(row, column, nodes);
        const segment = segmentBeingWritten(row, column);
        if (!items || !segment) {
            return undefined;
        }
        const start = rowStart(text, offset);
        return overWritten(items, text, start + segment.start, offset, start + segment.end);
    },
};

/**
 * The rows of a Node: a place on a Mechanic line answers with its family; any other place with
 * the Schema's, after a line break or when the user asks.
 */
const rows: Family = {
    triggers: [...mechanicLineTriggerCharacters, '\n'],
    offer({ text, offset, fileType, trigger, nodes, place }) {
        const onLine = mechanicLineCompletionsAt(text, offset, fileType, trigger, nodes, place);
        if (onLine) {
            return onLine;
        }
        const schema = fileType?.schema;
        return schema && (trigger === undefined || trigger === '\n')
            ? schemaCompletionsAt(text, offset, schema, trigger, nodes, place)
            : undefined;
    },
};

/** The families, in the order their items come. */
const families: Family[] = [
    rows,
    placeholders,
    {
        triggers: ['@'],
        offer: ({ text, offset, fileType, trigger }) =>
            commentTagCompletionsAt(text, offset, fileType, trigger),
    },
    {
        triggers: [' ', '{'],
        offer: ({ text, offset, fileType }) => commentTagValuesAt(text, offset, fileType),
    },
    {
        triggers: [' ', ','],
        offer: ({ text, offset, fileType }) => lineCommentCompletionsAt(text, offset, fileType),
    },
];

/** Every character whose typing asks for completions. */
export const completionTriggerCharacters = [
    ...new Set(families.flatMap((family) => family.triggers)),
];

/**
 * An item as it leaves the core: each link of its Markdown documentation goes out through
 * `outgoingMarkdown`, whatever family made it. Its `detail`, and documentation given as a plain
 * string, are plain text, with no link to click: they stay as written. An item with no link to
 * tag is the same item.
 */
function withOutgoingLinks(item: CompletionItem): CompletionItem {
    const { documentation } = item;
    if (typeof documentation !== 'object' || documentation.kind !== MarkupKind.Markdown) {
        return item;
    }
    const value = outgoingMarkdown(documentation.value, 'completion');
    return value === documentation.value
        ? item
        : { ...item, documentation: { ...documentation, value } };
}

/**
 * The completions at an offset of a text of a file type, on the character typed last (`trigger`),
 * or when the user asked for them (`undefined`): the items of each family that the character
 * asks, or of all of them when the user asked, with their links tagged (`withOutgoingLinks`).
 * `nodes` are the Nodes in use: the metaskills and the Lambda Mechanics that a Mechanic line can
 * name, the values of a Composed Enum, the variables of a mob. `undefined` where no family answers.
 */
export function completionsAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    trigger: string | undefined,
    nodes: NodesInUse,
    place: CompletionPlace = {}
): CompletionItem[] | undefined {
    const request: Request = { text, offset, fileType, trigger, nodes, place };
    let items: CompletionItem[] | undefined;
    for (const family of families) {
        if (trigger !== undefined && !family.triggers.includes(trigger)) {
            continue;
        }
        const offered = family.offer(request);
        if (offered) {
            items = [...(items ?? []), ...offered.map(withOutgoingLinks)];
        }
    }
    return items;
}
