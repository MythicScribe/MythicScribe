import * as vscode from 'vscode';
import type { Position } from 'vscode-languageserver-types';
import { toVsPosition, toVsUri } from '@common/utils/vscodeValues';

/**
 * Writes a comment that documents the parameters of a metaskill at the position, in the
 * metaskill's document. The CodeLens of a `createMetaskillDocumentation` mark runs it.
 */
export async function createDocumentationFromSkillParameters(
    documentUri: string,
    parameters: ReadonlySet<string>,
    position: Position
): Promise<void> {
    let doc = '@mechanic  ';
    doc += '\nDescribe the metaskill here.  \n';
    doc += '\n';
    for (const param of parameters) {
        doc += `@param {ParameterType} ${param} - Description of what ${param} does  \n`;
    }
    doc += '\n';
    doc += '@author YourName  \n';
    doc += '@plugin YourPluginName  \n';
    doc += '@link http://example.com  ';

    doc = doc
        .split('\n')
        .map((line) => '# ' + line)
        .join('\n');
    doc += '\n';

    const edit = new vscode.WorkspaceEdit();
    edit.insert(toVsUri(documentUri), toVsPosition(position), doc);
    await vscode.workspace.applyEdit(edit);
}
