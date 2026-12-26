import * as sinon from 'sinon';
import * as vscode from 'vscode';

/**
 * Makes VS Code say that the files under `folder` are in a workspace folder, to the extension that
 * runs too: the test run has none. `sinon.restore()`, or the stub's own, takes it back.
 */
export function asWorkspaceFolder(folder: string): sinon.SinonStub {
    const root = { uri: vscode.Uri.file(folder), name: 'test', index: 0 };
    return sinon
        .stub(vscode.workspace, 'getWorkspaceFolder')
        .callsFake((uri) =>
            uri.toString().startsWith(`${root.uri.toString()}/`) ? root : undefined
        );
}
