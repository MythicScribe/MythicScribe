import * as assert from 'assert';

import type { CompletionItem } from 'vscode-languageserver-types';

import { splitCursor } from './cursorMarker';

/**
 * The row of the `|` in the text once an editor takes the item of the label: its edit, over what
 * the edit says for an editor that inserts, as VS Code does by default, or for one that replaces.
 */
export function rowAfter(
    textWithCursor: string,
    items: CompletionItem[] | undefined,
    label: string,
    mode: 'insert' | 'replace' = 'insert'
): string {
    const item = items?.find((item) => item.label === label);
    assert.ok(item, `${label} is offered at ${textWithCursor}`);
    const edit = item.textEdit;
    assert.ok(edit, `${label} says what it is written over, at ${textWithCursor}`);
    const { start, end } = 'range' in edit ? edit.range : edit[mode];
    const row = splitCursor(textWithCursor).text.split('\n')[start.line];
    return row.slice(0, start.character) + edit.newText + row.slice(end.character);
}
