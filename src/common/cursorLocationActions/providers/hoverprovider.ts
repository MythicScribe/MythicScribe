import * as vscode from 'vscode';
import { hoverAt } from '@core/hover';
import { mythicLanguages } from '@common/providers/mythicLanguages';
import { nodeStore } from '@common/providers/nodeStoreProvider';
import { fileTypeOf, fromVsUri } from '@common/utils/vscodeValues';

/** The hovers of a document whose file type has a Schema, as `hoverAt` writes them. */
export function hoverProvider() {
    return mythicLanguages.registerHoverProvider({
        provideHover(
            document: vscode.TextDocument,
            position: vscode.Position
        ): vscode.ProviderResult<vscode.Hover> {
            const hover = hoverAt(
                document.getText(),
                document.offsetAt(position),
                fileTypeOf(document),
                nodeStore,
                fromVsUri(document.uri)
            );
            if (!hover) {
                return undefined;
            }
            // VS Code sanitizes HTML unless told to show it. No hover is trusted: its text may come
            // from a Custom dataset or a metaskill's `@mechanic` comment, and trust would let a
            // `command:` link in it run an editor command.
            const contents = hover.contents.map((markdown) => {
                const content = new vscode.MarkdownString(markdown);
                content.supportHtml = hover.html;
                return content;
            });
            const range =
                hover.range &&
                new vscode.Range(
                    document.positionAt(hover.range.start),
                    document.positionAt(hover.range.end)
                );
            return new vscode.Hover(contents, range);
        },
    });
}
