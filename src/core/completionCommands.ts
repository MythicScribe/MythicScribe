import {
    type Command,
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
} from 'vscode-languageserver-types';

import { rangesOf } from './textPlaces';

/** Asks the editor for completions again: a completion runs it when more is written after it. */
export const retriggerCompletionsCommand: Command = {
    command: 'editor.action.triggerSuggest',
    title: 'Re-trigger completions...',
};

/**
 * An item that writes a snippet, of the kind, and asks for completions again once inserted unless
 * `again` is false.
 */
export function snippet(
    label: string,
    insertText: string,
    kind: CompletionItemKind = CompletionItemKind.Function,
    again = true
): CompletionItem {
    return {
        label,
        kind,
        insertText,
        insertTextFormat: InsertTextFormat.Snippet,
        ...(again ? { command: retriggerCompletionsCommand } : {}),
    };
}

/** The rest of a value after the cursor: up to a blank, or a character that ends a value. */
const REST_OF_VALUE = /^[^\s,;"'=<>()[\]{}|&]*/;

/**
 * The items of a value, each over the `written` part of it before the offset. With no range of its
 * own, an item goes over the word at the cursor, and in an editor a `.` or a `:` ends a word: after
 * `stat.he`, `stat.HEALTH` would write its prefix again. What is written of the value after the
 * offset (`rest`) stays, or goes too where the editor replaces it (`editor.suggest.insertMode`).
 */
export function overWritten(
    items: CompletionItem[],
    text: string,
    offset: number,
    written: string,
    rest = REST_OF_VALUE
): CompletionItem[] {
    const start = offset - written.length;
    const after = rest.exec(text.substring(offset))?.[0] ?? '';
    const rangeOf = rangesOf(text);
    const insert = rangeOf(start, offset);
    const replace = rangeOf(start, offset + after.length);
    return items.map((item) => ({
        ...item,
        textEdit: { newText: item.insertText ?? item.label, insert, replace },
    }));
}
