import {
    type Command,
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
} from 'vscode-languageserver-types';

import { endOfValue, rangesOf } from './textPlaces';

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

/**
 * Whether what is written up to the cursor is one word to an editor, or nothing: an item with no
 * range goes over all of it. A `.`, a `:` or a `!`, among others, ends a word.
 */
export function isOneWord(written: string): boolean {
    return /^[\p{L}\p{N}_]*$/u.test(written);
}

/**
 * The items of a value, or of the name of an object, each over what is written of it from `start` to
 * the offset. With no range of its own, an item goes over the word at the cursor
 * ({@link isOneWord}): after `stat.he`, `stat.HEALTH` would write its prefix again. A prefix that no
 * item has stays, as `minecraft:` before a material. What is written after the offset, up to `end`,
 * stays too, or goes where the editor replaces it (`editor.suggest.insertMode`).
 */
export function overWritten(
    items: CompletionItem[],
    text: string,
    start: number,
    offset: number,
    end = endOfValue(text, offset)
): CompletionItem[] {
    const from = start + lengthOfForeignPrefix(text.substring(start, offset), items);
    const rangeOf = rangesOf(text);
    const insert = rangeOf(from, offset);
    const replace = rangeOf(from, end);
    return items.map((item) => ({
        ...item,
        textEdit: { newText: item.insertText ?? item.label, insert, replace },
    }));
}

/**
 * How long the prefix is that is written before a value and that none of the items has. A prefix
 * ends with a `:` or a `.`, and can hold others: of `minecraft:ambient.ca`, before
 * `ambient.cave`, only `minecraft:` is foreign.
 */
function lengthOfForeignPrefix(written: string, items: CompletionItem[]): number {
    const lower = written.toLowerCase();
    const end = Math.max(lower.lastIndexOf(':'), lower.lastIndexOf('.')) + 1;
    const labels = end > 0 ? items.map(({ label }) => label.toLowerCase()) : [];
    let from = 0;
    while (from < end && !labels.some((label) => label.startsWith(lower.slice(from, end)))) {
        from += lower.slice(from).search(/[:.]/) + 1;
    }
    return from;
}
