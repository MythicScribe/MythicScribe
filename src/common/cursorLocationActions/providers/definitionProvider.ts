import * as vscode from 'vscode';
import { whatIsAt } from '@core/whatIsAt';
import { mythicLanguages } from '@common/providers/mythicLanguages';
import { nodeStore } from '@common/providers/nodeStoreProvider';
import { fileTypeOf, fromVsUri, toVsRange, toVsUri } from '@common/utils/vscodeValues';

/**
 * Go to Definition from a Link: each Node that it names, as two files can define the same name.
 * The Link is found in the text on screen, the Nodes in the document store.
 */
export function definitionProvider() {
    return mythicLanguages.registerDefinitionProvider({
        provideDefinition(document, position): vscode.ProviderResult<vscode.LocationLink[]> {
            const found = whatIsAt(
                document.getText(),
                document.offsetAt(position),
                fileTypeOf(document),
                nodeStore,
                fromVsUri(document.uri)
            ).link;
            if (!found) {
                return undefined;
            }
            const origin = new vscode.Range(
                document.positionAt(found.link.start),
                document.positionAt(found.link.end)
            );
            return found.nodes.map((node) => ({
                originSelectionRange: origin,
                targetUri: toVsUri(node.uri),
                targetRange: toVsRange(node.name.range),
                targetSelectionRange: toVsRange(node.name.range),
            }));
        },
    });
}
