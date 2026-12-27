import * as vscode from 'vscode';
import { retriggerCompletionsCommand } from '@common/constants';
import { ConfigProvider } from '@common/providers/configProvider';
import { fromVsUri } from '@common/utils/vscodeValues';

import { datasetsInUse } from '../../core/datasets/datasetsInUse';

let lastexecutiontime = 0;

export function removeBracketsTextListener() {
    return vscode.window.onDidChangeTextEditorSelection((event) => {
        if (event.kind !== vscode.TextEditorSelectionChangeKind.Keyboard) {
            return;
        }

        const editor = event.textEditor;
        if (
            !ConfigProvider.registry.generic.get('enableEmptyBracketsAutomaticRemoval') ||
            !datasetsInUse().fileTypes.isMythicFile(fromVsUri(editor.document.uri))
        ) {
            return;
        }

        if (!editor.selection.isEmpty) {
            return;
        }

        const now = Date.now();
        if (now - lastexecutiontime < 500) {
            return;
        }
        lastexecutiontime = now;

        const document = editor.document;
        const position = editor.selection.active;
        // No room for `{}` before the cursor, and VS Code refuses a negative column.
        if (position.character < 2) {
            return;
        }

        const rangeBeforeCursor = new vscode.Range(position.translate(0, -2), position);
        const textBeforeCursor = document.getText(rangeBeforeCursor);

        if (textBeforeCursor === '{}') {
            const workspaceEdit = new vscode.WorkspaceEdit();

            workspaceEdit.delete(document.uri, rangeBeforeCursor);
            workspaceEdit.insert(document.uri, position.translate(0, -2), ' ');

            vscode.workspace.applyEdit(workspaceEdit).then((success) => {
                if (success) {
                    vscode.commands.executeCommand(retriggerCompletionsCommand.command);
                }
                return success;
            });
        }
    });
}
