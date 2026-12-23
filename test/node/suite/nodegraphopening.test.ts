import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { loadDatasetsAndScan } from '../../../src/common/datasets/datasets';
import { showNodeGraph } from '../../../src/common/mythicnodes/nodeView';
import { ConfigProvider, extensionSettings } from '../../../src/common/providers/configProvider';
import { setSettings } from '../../../src/core/settings';
import { removeTestFolder } from '../removeTestFolder';

interface GraphMessage {
    type: string;
    data?: { nodes: { data: { id: string } }[] };
    /** Whether the files of the workspace are being read. */
    reading?: boolean;
}

// Each test file has its own copy of the extension's code: here, no file has been read yet.
suite('The Node graph opened before the files are read', () => {
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');
    const global = vscode.ConfigurationTarget.Global;
    let folder: string;
    let context: vscode.ExtensionContext;
    let posted: GraphMessage[];

    suiteSetup(() => {
        setSettings(extensionSettings);
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        context = {
            extensionUri: vscode.extensions.getExtension('Lxlp.mythicscribe')!.extensionUri,
            globalStorageUri: vscode.Uri.file(path.join(folder, 'storage')),
            subscriptions: [],
            workspaceState: { get: () => undefined, update: () => Promise.resolve() },
        } as unknown as vscode.ExtensionContext;
        // This copy hears of the settings that the tests change.
        ConfigProvider.addContextSubscriptions(context);
    });
    suiteTeardown(async () => {
        context.subscriptions.forEach((subscription) => subscription.dispose());
        await removeTestFolder(folder);
    });

    setup(() => {
        posted = [];
        const nothing = { dispose: () => undefined };
        sinon.stub(vscode.window, 'createWebviewPanel').returns({
            webview: {
                html: '',
                cspSource: 'vscode-resource:',
                asWebviewUri: (uri: vscode.Uri) => uri,
                postMessage: (message: GraphMessage) => {
                    posted.push(message);
                    return Promise.resolve(true);
                },
                onDidReceiveMessage: () => nothing,
            },
            onDidDispose: () => nothing,
            dispose: () => undefined,
        } as unknown as vscode.WebviewPanel);
    });
    teardown(async () => {
        sinon.restore();
        await settings().update('fileParsingPolicy', undefined, global);
    });

    const graphs = () =>
        posted
            .filter(({ data }) => data !== undefined)
            .map(({ type, reading, data }) => ({ type, reading, isEmpty: !data!.nodes.length }));

    test('with parseOnStartup off, it waits for no file', async function () {
        this.timeout(20000);
        await settings().update('fileParsingPolicy', { parseOnStartup: false }, global);
        showNodeGraph(context);
        assert.deepStrictEqual(graphs(), [{ type: 'graphData', reading: false, isEmpty: true }]);
    });

    test('says that they are being read, then draws their Nodes', async function () {
        this.timeout(60000);
        // The test run has no workspace folder: this file stands in for what the scan finds.
        const mob = path.join(folder, 'MythicMobs', 'Mobs', 'mob.yml');
        fs.mkdirSync(path.dirname(mob), { recursive: true });
        fs.writeFileSync(mob, 'GraphScanned:\n  Type: ZOMBIE\n');
        sinon.stub(vscode.workspace, 'findFiles').resolves([vscode.Uri.file(mob)]);

        showNodeGraph(context);
        assert.deepStrictEqual(graphs(), [{ type: 'graphData', reading: true, isEmpty: true }]);

        await loadDatasetsAndScan(context);

        assert.deepStrictEqual(graphs().slice(1), [
            { type: 'filesRead', reading: false, isEmpty: false },
        ]);
        posted = [];
        showNodeGraph(context);
        assert.deepStrictEqual(graphs(), [{ type: 'graphData', reading: false, isEmpty: false }]);
    });
});
