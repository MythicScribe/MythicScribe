import * as vscode from 'vscode';
import { fileTypeOf, fromVsUri } from '@common/utils/vscodeValues';
import { nodeStore } from '@common/providers/nodeStoreProvider';

import { getLogger } from '../providers/loggerProvider';
import { formattedText } from '../../core/formatter';

/** Hands each document to the formatter of the core, with the indent that VS Code has for it. */
export function getFormatter() {
    return vscode.languages.registerDocumentFormattingEditProvider('mythicscript', {
        provideDocumentFormattingEdits(
            document: vscode.TextDocument,
            { tabSize }: vscode.FormattingOptions
        ): vscode.TextEdit[] {
            const text = document.getText();
            const uri = fromVsUri(document.uri);
            try {
                const formatted = formattedText(text, {
                    uri,
                    indent: tabSize,
                    fileType: fileTypeOf(document),
                    nodes: nodeStore,
                });
                if (formatted === text) {
                    return [];
                }
                const wholeDocument = document.validateRange(
                    new vscode.Range(0, 0, document.lineCount, 0)
                );
                return [vscode.TextEdit.replace(wholeDocument, formatted)];
            } catch (error) {
                getLogger().error(error, `Error formatting document: ${uri}`, { silent: true });
                return [];
            }
        },
    });
}
