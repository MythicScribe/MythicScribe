/**
 * What can be written in a comment: the tags of the comment that describes a metaskill, and the
 * names of the Checks in a line comment.
 */
import {
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
    MarkupKind,
} from 'vscode-languageserver-types';
import { retriggerCompletionsCommand } from '@core/completionCommands';
import { getScribeEnumHandler } from '@core/datasets/ScribeEnum';
import { ScribeMechanicHandler } from '@core/datasets/ScribeMechanic';
import type { FileTypeInfo } from '@core/fileType';
import type { CommentTags } from '@core/mythicnodes/comment-parser/comment-parser';
import { Check, checkDescriptions } from '@core/packageData';
import {
    lineCommentNameAt,
    rangesOf,
    rowAt,
    rowStart,
    startsComment,
    symbolBefore,
} from '@core/textPlaces';

/** What the completions say of a tag, and write for it. */
interface CommentTag {
    description: string;
    documentation?: string;
    hidden?: boolean;
    /** The snippet that writes it, if not the tag alone. */
    snippet?: string;
    /**
     * What can be written as its first value. The item of the tag asks for it once inserted, never
     * as a choice snippet, as `afterKey` in `schemas/schemaCompletions.ts` says.
     */
    values?: {
        /** The tag and the value, up to the cursor, after the `#` and the blanks of the row. */
        before: RegExp;
        kind: CompletionItemKind;
        names: () => string[];
    };
}

const commentTags: Record<CommentTags, CommentTag> = {
    plugin: {
        description: 'The plugin this mechanic belongs to',
    },
    param: {
        description: 'A skill parameter of the MetaSkill',
        documentation:
            'paramType can be any single enum identifier or a comma-separated list of values.',
        snippet: 'param {$1} ${2:paramName} - ${3:description}',
        values: {
            before: /^@param\s+\{([^\s{},]*)$/,
            kind: CompletionItemKind.Enum,
            // A name with a comma is that of the values that an Attribute lists itself.
            names: () =>
                getScribeEnumHandler()
                    .getEnumList()
                    .filter((name) => !name.includes(',')),
        },
    },
    link: {
        description: 'The reference link for the source of this MetaSkill',
    },
    id: {
        description: 'The internal name of the MetaSkill',
        hidden: true,
    },
    extend: {
        description: 'The MetaSkill/Mechanic this one extends, inheriting all of its parameters',
        values: {
            before: /^@extend\s+([^\s{},]*)$/,
            kind: CompletionItemKind.Class,
            names: () => ScribeMechanicHandler.registry.mechanic.mechanicClasses,
        },
    },
    author: {
        description: 'The author(s) of this MetaSkill',
    },
    mechanic: {
        description:
            'The flag to identify the comment block following it as a MetaSkill definition',
    },
};

/**
 * The tags of a metaskill's comment, after `# @` at the start of a row of a metaskill file: just
 * typed, or before the cursor when the user asks.
 */
export function commentTagCompletionsAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    trigger: string | undefined
): CompletionItem[] | undefined {
    const before = text.substring(rowStart(text, offset), offset);
    if (fileType?.key !== 'metaskill' || !startsComment(before, 0) || before.length !== 3) {
        return undefined;
    }
    if (symbolBefore(text, offset, trigger) !== '@') {
        return undefined;
    }
    return Object.entries(commentTags)
        .filter(([, tag]) => !tag.hidden)
        .map(([name, tag]) => ({
            label: name,
            kind: CompletionItemKind.Field,
            detail: tag.description,
            ...(tag.documentation && {
                documentation: { kind: MarkupKind.Markdown, value: tag.documentation },
            }),
            insertText: tag.snippet ?? `${name} $0`,
            insertTextFormat: InsertTextFormat.Snippet,
            ...(tag.values && { command: retriggerCompletionsCommand }),
        }));
}

/**
 * The values of a tag of a metaskill's comment, on a comment row in the first column of a metaskill
 * file: the classes of the mechanics after `# @extend `, and the Enums after `# @param {`. Each
 * replaces the value at the cursor.
 */
export function commentTagValuesAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined
): CompletionItem[] | undefined {
    const start = rowStart(text, offset);
    if (fileType?.key !== 'metaskill' || start === offset || !startsComment(text, start)) {
        return undefined;
    }
    const before = text.substring(start + 1, offset).trimStart();
    for (const { values } of Object.values(commentTags)) {
        const written = values?.before.exec(before)?.[1];
        if (!values || written === undefined) {
            continue;
        }
        const rest = /^[^\s{},]*/.exec(text.substring(offset))![0];
        const range = rangesOf(text)(offset - written.length, offset + rest.length);
        return values.names().map((name) => ({
            label: name,
            kind: values.kind,
            textEdit: { range, newText: name },
        }));
    }
    return undefined;
}

/**
 * The names of the Checks after `# mythicscribe-disable-next-line ` and after each comma or blank
 * that follows a name, in a file whose file type has Nodes. A name the comment gives already is
 * not offered again. Each replaces the name at the cursor, up to the next comma or blank.
 */
export function lineCommentCompletionsAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined
): CompletionItem[] | undefined {
    if (!fileType?.kind) {
        return undefined;
    }
    const start = rowStart(text, offset);
    const name = lineCommentNameAt(rowAt(text, offset), offset - start);
    if (!name) {
        return undefined;
    }
    const range = rangesOf(text)(start + name.start, start + name.end);
    return Check.filter((check) => !name.others.includes(check)).map((check) => ({
        label: check,
        kind: CompletionItemKind.Value,
        documentation: { kind: MarkupKind.Markdown, value: checkDescriptions[check] },
        textEdit: { range, newText: check },
    }));
}
