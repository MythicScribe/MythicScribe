import * as vscode from 'vscode';
import {
    attributeHoverText,
    mechanicHoverText,
    nodeHoverText,
    optionHoverText,
} from '@core/hoverText';
import { linesOfKeys } from '@core/mechanicLine';
import { toolHookHoverText, toolHookLinksAt } from '@core/toolHooks';
import { mythicLanguages } from '@common/providers/mythicLanguages';
import { nodeStore } from '@common/providers/nodeStoreProvider';
import { fileTypeOf, fromVsUri } from '@common/utils/vscodeValues';

import { SchemaElement } from '../../../core/objectInfos';
import { MythicAttribute, MythicMechanic } from '../../../core/datasets/ScribeMechanic';
import { CursorLocationAction } from '../cursorLocationAction';
import { MythicNode } from '../../../core/mythicnodes/MythicNode';

/** The hovers of a document whose file type has a Schema. */
export function hoverProvider() {
    return mythicLanguages.registerHoverProvider({
        provideHover(
            document: vscode.TextDocument,
            position: vscode.Position
        ): vscode.ProviderResult<vscode.Hover> {
            const type = fileTypeOf(document);
            if (!type?.schema) {
                return undefined;
            }
            const locationAction = CursorLocationAction.forSchema(
                document,
                position,
                type.schema,
                {
                    fileElementFunction: getHoverForFileElement,
                    attributeFunction: getHoverForAttribute,
                    mechanicFunction: getHover,
                },
                linesOfKeys(type)
            );
            if (locationAction) {
                return locationAction;
            }
            const linkHover = CursorLocationAction.forNode(document, position, getHoverForNode);
            const toolHooks = toolHookLinksAt(
                document.getText(),
                document.offsetAt(position),
                type,
                nodeStore,
                fromVsUri(document.uri)
            );
            if (!toolHooks) {
                return linkHover;
            }
            // The links of the Tool hooks, after what a Link's hover says. None is trusted.
            const links = new vscode.MarkdownString(toolHookHoverText(toolHooks.links));
            if (linkHover instanceof vscode.Hover) {
                return new vscode.Hover([...linkHover.contents, links], linkHover.range);
            }
            const range = new vscode.Range(
                document.positionAt(toolHooks.start),
                document.positionAt(toolHooks.end)
            );
            return new vscode.Hover(links, range);
        },
    });
}

function getHoverForNode([node]: MythicNode[]): vscode.ProviderResult<vscode.Hover> {
    return new vscode.Hover(nodeHoverText(node));
}

/** The hover of a Mechanic: of each Mechanic of a Shared name, one after the other. */
async function getHover(mechanic: MythicMechanic): Promise<vscode.Hover> {
    const hoverContent = new vscode.MarkdownString(mechanicHoverText(mechanic));

    // The Datasets' descriptions hold `<br>` and `<img>`, which VS Code sanitizes. None of these
    // hovers is trusted: their text may come from a Custom dataset or a metaskill's `@mechanic`
    // comment, and trust would let a `command:` link in it run an editor command.
    hoverContent.supportHtml = true;

    return new vscode.Hover(hoverContent);
}

/** The hover of an attribute of a Mechanic. */
async function getHoverForAttribute(attribute: MythicAttribute): Promise<vscode.Hover> {
    return new vscode.Hover(new vscode.MarkdownString(attributeHoverText(attribute)));
}

/** The hover of a Schema option, or of an Alias, with the name written. */
export function getHoverForFileElement(title: string, schemaElement: SchemaElement): vscode.Hover {
    return new vscode.Hover(new vscode.MarkdownString(optionHoverText(title, schemaElement)));
}
