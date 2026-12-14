import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import type { MythicScribeApi } from '../../../src/MythicScribe';
import { waitFor, waitForMythicScript } from '..';
import { removeTestFolder } from '../removeTestFolder';

/** What the extension sends the webview of the graph. */
interface GraphData {
    nodes: {
        data: { id: string; color: string; unknown?: boolean; shape?: string; image?: string };
    }[];
    edges: { data: { id: string; source: string; target: string; type: string } }[];
}

// The extension runs the command; the webview is a stand-in that keeps what it is sent, and
// sends what the graph's page would.
suite('The graph view', () => {
    const root = path.resolve(__dirname, '../../../test/fixtures/mythicmobs');
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');
    let files: vscode.Uri[] = [];
    /** What the extension posted to the webview. */
    let posted: { type: string; data: GraphData }[];
    /** The listener of the messages of the webview. */
    let receive: (message: unknown) => void;

    async function createFile(file: string, text: string): Promise<vscode.Uri> {
        const uri = vscode.Uri.file(path.join(root, file));
        const edit = new vscode.WorkspaceEdit();
        edit.createFile(uri, { overwrite: true, contents: Buffer.from(text) });
        await vscode.workspace.applyEdit(edit);
        files.push(uri);
        return uri;
    }

    /** Shows the document, and waits until Go to Definition finds the Node named at `at`. */
    async function scanned(uri: vscode.Uri, at: vscode.Position): Promise<void> {
        const document = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(document);
        await waitForMythicScript(document);
        await waitFor(
            `the scan to find the Node at ${uri.path}:${at.line}`,
            () =>
                vscode.commands.executeCommand<unknown[]>(
                    'vscode.executeDefinitionProvider',
                    uri,
                    at
                ),
            (found) => found.length > 0
        );
    }

    /** A webview panel that keeps what the extension posts. */
    function fakePanel(): vscode.WebviewPanel {
        const nothing = { dispose: () => undefined };
        return {
            webview: {
                html: '',
                cspSource: '',
                asWebviewUri: (uri: vscode.Uri) => uri,
                postMessage: (message: { type: string; data: GraphData }) => {
                    posted.push(message);
                    return Promise.resolve(true);
                },
                onDidReceiveMessage: (listener: (message: unknown) => void) => {
                    receive = listener;
                    return nothing;
                },
            },
            onDidDispose: () => nothing,
            dispose: () => undefined,
        } as unknown as vscode.WebviewPanel;
    }

    /** Each Node as `id colour discoverable`, sorted. */
    function nodes({ data }: { data: GraphData }): string[] {
        return data.nodes
            .map(({ data: node }) => `${node.id} ${node.color} ${node.unknown === true}`)
            .sort();
    }

    /** Each edge as `source -type-> target`, sorted. */
    function edges({ data }: { data: GraphData }): string[] {
        return data.edges
            .map(({ data: edge }) => `${edge.source} -${edge.type}-> ${edge.target}`)
            .sort();
    }

    suiteSetup(async function () {
        this.timeout(60000);
        const api = await vscode.extensions
            .getExtension<MythicScribeApi>('Lxlp.mythicscribe')!
            .activate();
        // The Datasets load in the background: before, a file created has no file type, and is
        // not read.
        await api.whenDatasetsLoaded();
    });

    /** Runs the command on the selected document, with no filter, into a fake webview. */
    async function showGraph(): Promise<void> {
        const pick = sinon.stub(vscode.window, 'showQuickPick');
        pick.onFirstCall().resolves('Selected Document' as unknown as vscode.QuickPickItem);
        pick.onSecondCall().resolves([] as unknown as vscode.QuickPickItem);
        sinon.stub(vscode.window, 'createWebviewPanel').returns(fakePanel());

        await vscode.commands.executeCommand('MythicScribe.showNodeGraph');
    }

    setup(async () => {
        posted = [];
        await settings().update('fileParsingPolicy', { parseOnModification: true }, global);
    });

    teardown(async () => {
        sinon.restore();
        const edit = new vscode.WorkspaceEdit();
        files.forEach((uri) => edit.deleteFile(uri, { ignoreIfNotExists: true }));
        await vscode.workspace.applyEdit(edit);
        files = [];
        await settings().update('fileParsingPolicy', undefined, global);
    });

    test('opens on the selected document, and discovers a linked Node', async function () {
        this.timeout(20000);
        await createFile(
            'mobs/graphothers.yml',
            'GraphBase:\n  Health: 1\nGraphHorse:\n  Mount: GraphFoal\nGraphFoal:\n  Health: 1\n'
        );
        const rider = await createFile(
            'mobs/graphrider.yml',
            'GraphRider:\n  Template: GraphBase, GraphGhost\n  Mount: GraphHorse\n'
        );
        // The scan runs in the background: wait until it knows the Links to the horse and the foal.
        await scanned(files[0], new vscode.Position(3, 10));
        await scanned(rider, new vscode.Position(2, 10));

        await showGraph();

        assert.deepStrictEqual(
            posted.map(({ type }) => type),
            ['graphData']
        );
        assert.deepStrictEqual(nodes(posted[0]), [
            'mob_GraphBase #807e7a true',
            'mob_GraphGhost #000000 false',
            'mob_GraphHorse #807e7a true',
            'mob_GraphRider #007acc false',
        ]);
        assert.deepStrictEqual(edges(posted[0]), [
            'mob_GraphHorse -association-> mob_GraphRider',
            'mob_GraphRider -inheritance-> mob_GraphBase',
            'mob_GraphRider -inheritance-> mob_GraphGhost',
        ]);

        receive({ type: 'discoverNode', data: { registry: 'mob', label: 'GraphHorse' } });

        assert.strictEqual(posted[1]?.type, 'addGraphData');
        assert.deepStrictEqual(nodes(posted[1]), [
            'mob_GraphFoal #807e7a true',
            'mob_GraphHorse #007acc false',
        ]);
        assert.deepStrictEqual(edges(posted[1]), ['mob_GraphFoal -association-> mob_GraphHorse']);
    });

    test('a kind of Node with no look of its own is drawn with the default one', async function () {
        this.timeout(20000);
        const dialog = await createFile('dialogs/graphtalk.yml', 'GraphTalk:\n  Title: Hi\n');
        const speaker = await createFile(
            'mobs/graphspeaker.yml',
            'GraphSpeaker:\n  # @dialog: GraphTalk\n  Health: 1\n'
        );
        // Go to Definition finds the dialog once the scan has read both files.
        await scanned(speaker, new vscode.Position(1, 16));
        await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(dialog));

        await showGraph();

        const drawn = posted[0].data.nodes.map(({ data }) => data);
        assert.deepStrictEqual(
            drawn.map(({ id, color, shape, image }) => `${id} ${color} ${shape} ${image}`),
            ['dialog_GraphTalk #a0a0a0 round-octagon archetype']
        );
    });

    test('a template and a Link between the same two Nodes are two edges', async function () {
        this.timeout(20000);
        const pair = await createFile(
            'mobs/graphpair.yml',
            'PairHorse:\n  Health: 1\nPairRider:\n  Template: PairHorse\n  Mount: PairHorse\n'
        );
        await scanned(pair, new vscode.Position(4, 10));

        await showGraph();

        const graph = posted[0];
        assert.deepStrictEqual(edges(graph), [
            'mob_PairHorse -association-> mob_PairRider',
            'mob_PairRider -inheritance-> mob_PairHorse',
        ]);
        const ids = graph.data.edges.map(({ data }) => data.id);
        assert.strictEqual(new Set(ids).size, 2, `one id for both: ${ids.join(', ')}`);
    });

    suite('of a kind whose names ignore capital letters', () => {
        let folder: string;

        suiteSetup(async function () {
            this.timeout(60000);
            folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
            const dataset = path.join(folder, 'dialogs.json');
            const dialog = {
                title: 'Dialog',
                plugin: 'MythicMobs',
                folder: 'Dialogs',
                nodes: true,
                namesIgnoreCase: true,
            };
            fs.writeFileSync(
                dataset,
                JSON.stringify({ shape: 3, datasets: { 'meta/filetypes.json': { dialog } } })
            );
            await settings().update(
                'customDatasets',
                [{ source: 'File', pathOrUrl: vscode.Uri.file(dataset).toString() }],
                global
            );
            await vscode.commands.executeCommand('MythicScribe.loadDatasets');
        });

        suiteTeardown(async function () {
            this.timeout(60000);
            await settings().update('customDatasets', undefined, global);
            await vscode.commands.executeCommand('MythicScribe.loadDatasets');
            removeTestFolder(folder);
        });

        test('a Link in another case is an edge, and the edge leads to the Link', async function () {
            this.timeout(20000);
            await createFile('dialogs/graphcase.yml', 'GraphCase:\n  Title: Hi\n');
            const speaker = await createFile(
                'mobs/graphshouter.yml',
                'GraphShouter:\n  # @dialog: GRAPHCASE\n  Health: 1\n'
            );
            await scanned(speaker, new vscode.Position(1, 16));

            await showGraph();

            assert.deepStrictEqual(edges(posted[0]), [
                'dialog_GraphCase -association-> mob_GraphShouter',
            ]);

            receive({ type: 'goToEdge', data: posted[0].data.edges[0].data });

            const selected = await waitFor(
                'the editor to select the Link',
                () => {
                    const editor = vscode.window.visibleTextEditors.find(
                        ({ document }) => document.uri.toString() === speaker.toString()
                    );
                    return Promise.resolve(editor?.document.getText(editor.selection) ?? '');
                },
                (text) => text !== ''
            );
            assert.strictEqual(selected, 'GRAPHCASE');
        });
    });
});
