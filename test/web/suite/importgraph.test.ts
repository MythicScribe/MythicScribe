import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { showNodeGraph } from '../../../src/common/mythicnodes/nodeView';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { setSettings } from '../../../src/core/settings';

interface GraphMessage {
    type: string;
    data?: { nodes: unknown[] };
}

// In the browser a file's bytes are a plain Uint8Array, where the desktop gives a Buffer.
suite('Import of a Node graph, in the browser', () => {
    teardown(() => sinon.restore());

    test('a graph file of the workspace is drawn', async function () {
        this.timeout(20000);
        setSettings(extensionSettings);
        const nothing = { dispose: () => undefined };
        let receive: ((message: unknown) => void) | undefined;
        const imported = new Promise<GraphMessage>((resolve) => {
            sinon.stub(vscode.window, 'createWebviewPanel').returns({
                webview: {
                    html: '',
                    cspSource: '',
                    asWebviewUri: (uri: vscode.Uri) => uri,
                    postMessage: (message: GraphMessage) => {
                        if (message.type === 'importedData') {
                            resolve(message);
                        }
                        return Promise.resolve(true);
                    },
                    onDidReceiveMessage: (listener: (message: unknown) => void) => {
                        receive = listener;
                        return nothing;
                    },
                },
                onDidDispose: () => nothing,
                dispose: () => undefined,
            } as unknown as vscode.WebviewPanel);
        });
        const folder = vscode.workspace.workspaceFolders![0].uri;
        const file = vscode.Uri.joinPath(folder, 'nodegraph', 'export-1.7.8.json');
        sinon.stub(vscode.window, 'showOpenDialog').resolves([file]);
        showNodeGraph({
            extensionUri: vscode.extensions.getExtension('Lxlp.mythicscribe')!.extensionUri,
            workspaceState: { get: () => undefined, update: () => Promise.resolve() },
        } as unknown as vscode.ExtensionContext);

        receive?.({ type: 'import' });

        assert.strictEqual((await imported).data?.nodes.length, 5);
    });
});
