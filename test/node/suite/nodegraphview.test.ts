import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import type { MythicScribeApi } from '../../../src/MythicScribe';
import { waitFor, waitForMythicScript } from '..';
import { customDatasetFile } from '../../core/testDatasets';
import { removeTestFolder } from '../removeTestFolder';

/** What the extension sends the webview of the graph. */
interface GraphData {
    nodes: {
        data: { id: string; color: string; unknown?: boolean; shape?: string; image?: string };
    }[];
    edges: { data: { id: string; source: string; target: string; type: string } }[];
}

/** What the extension posts to the webview: the graph, and the choices of its left panel. */
interface GraphMessage {
    type: string;
    data: GraphData;
    choices?: { scope: string; hidden: string[] };
}

// The extension runs the command; the webview is a stand-in that keeps what it is sent, and
// sends what the graph's page would.
suite('The graph view', () => {
    const root = path.resolve(__dirname, '../../../test/fixtures/mythicmobs');
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');
    let files: vscode.Uri[] = [];
    /** What the extension posted to the webview. */
    let posted: GraphMessage[];
    /** The listener of the messages of the webview. */
    let receive: ((message: unknown) => void) | undefined;
    /** The HTML of the page that the extension wrote in the webview. */
    let page: () => string;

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
        const webview = {
            html: '',
            cspSource: 'vscode-resource:',
            asWebviewUri: (uri: vscode.Uri) => uri,
            postMessage: (message: GraphMessage) => {
                posted.push(message);
                return Promise.resolve(true);
            },
            onDidReceiveMessage: (listener: (message: unknown) => void) => {
                receive = listener;
                return nothing;
            },
        };
        page = () => webview.html;
        return {
            webview,
            onDidDispose: () => nothing,
            dispose: () => undefined,
        } as unknown as vscode.WebviewPanel;
    }

    /** The last message that the extension posted. */
    function latest(): GraphMessage {
        assert.ok(posted.length > 0, 'the extension posted nothing');
        return posted[posted.length - 1];
    }

    /** Sends the extension a message of the graph's page. */
    function send(type: string, data?: unknown): void {
        assert.ok(receive, 'the graph is not open');
        receive({ type, data });
    }

    /** Each Node as `id colour discoverable`, sorted. */
    function nodes({ data }: { data: GraphData }): string[] {
        return data.nodes
            .map(({ data: node }) => `${node.id} ${node.color} ${node.unknown === true}`)
            .sort();
    }

    /** The ids of the Nodes, sorted. */
    function nodeIds({ data }: { data: GraphData }): string[] {
        return data.nodes.map(({ data: node }) => node.id).sort();
    }

    /** Each edge as `source -type-> target`, the source naming the target, sorted. */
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

    /** Runs the command into a fake webview; returns what would ask a question. */
    async function openGraph(): Promise<sinon.SinonStub> {
        sinon.restore();
        const pick = sinon.stub(vscode.window, 'showQuickPick').rejects(new Error('a question'));
        sinon.stub(vscode.window, 'createWebviewPanel').returns(fakePanel());

        await vscode.commands.executeCommand('MythicScribe.showNodeGraph');
        return pick;
    }

    /** Opens the graph, and chooses the selected document as its scope in the left panel. */
    async function showGraph(): Promise<void> {
        await openGraph();
        send('setScope', 'selectedDocument');
    }

    setup(async () => {
        posted = [];
        await settings().update('fileParsingPolicy', { parseOnModification: true }, global);
    });

    teardown(async () => {
        // The hidden kinds are kept for the workspace: show them all for the next test.
        receive?.({ type: 'setHiddenKinds', data: [] });
        receive = undefined;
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
            ['graphData', 'updatedGraph']
        );
        assert.deepStrictEqual(nodes(posted[1]), [
            'mob_GraphBase #807e7a true',
            'mob_GraphGhost #000000 false',
            'mob_GraphHorse #807e7a true',
            'mob_GraphRider #007acc false',
        ]);
        assert.deepStrictEqual(edges(posted[1]), [
            'mob_GraphRider -association-> mob_GraphHorse',
            'mob_GraphRider -inheritance-> mob_GraphBase',
            'mob_GraphRider -inheritance-> mob_GraphGhost',
        ]);

        send('discoverNode', { registry: 'mob', label: 'GraphHorse' });

        assert.strictEqual(posted[2]?.type, 'addGraphData');
        assert.deepStrictEqual(nodes(posted[2]), [
            'mob_GraphFoal #807e7a true',
            'mob_GraphHorse #007acc false',
        ]);
        assert.deepStrictEqual(edges(posted[2]), ['mob_GraphHorse -association-> mob_GraphFoal']);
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

        const drawn = latest().data.nodes.map(({ data }) => data);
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

        const graph = latest();
        assert.deepStrictEqual(edges(graph), [
            'mob_PairRider -association-> mob_PairHorse',
            'mob_PairRider -inheritance-> mob_PairHorse',
        ]);
        const ids = graph.data.edges.map(({ data }) => data.id);
        assert.strictEqual(new Set(ids).size, 2, `one id for both: ${ids.join(', ')}`);
    });

    test('opens with no question, at the last scope and hidden kinds of the workspace', async function () {
        this.timeout(20000);
        await createFile('skills/graphkept.yml', 'KeptSkill:\n  Skills:\n  - delay 1\n');
        const rider = await createFile(
            'mobs/graphkeptrider.yml',
            'KeptRider:\n  Skills:\n  - skill:KeptSkill\n'
        );
        await scanned(rider, new vscode.Position(2, 12));
        await showGraph();
        assert.ok(nodeIds(latest()).includes('metaskill_KeptSkill'), nodeIds(latest()).join());

        send('setHiddenKinds', ['metaskill']);
        posted = [];
        const pick = await openGraph();

        assert.strictEqual(pick.callCount, 0, 'the graph asked a question');
        assert.deepStrictEqual(
            posted.map(({ type }) => type),
            ['graphData']
        );
        assert.deepStrictEqual(posted[0].choices, {
            scope: 'selectedDocument',
            hidden: ['metaskill'],
        });
        assert.deepStrictEqual(nodeIds(posted[0]), ['mob_KeptRider']);
    });

    test('hiding a kind drops the Nodes that only it reached', async function () {
        this.timeout(20000);
        await createFile('mobs/graphdropminion.yml', 'DropMinion:\n  Health: 1\n');
        const skill = await createFile(
            'skills/graphdrop.yml',
            'DropSkill:\n  # @mob: DropMinion\n  Skills:\n  - delay 1\n'
        );
        const rider = await createFile('mobs/graphdroprider.yml', 'DropRider:\n  Health: 1\n');
        await scanned(skill, new vscode.Position(1, 12));
        // Both stay open: a preview tab would give its place to the next document.
        for (const uri of [skill, rider]) {
            const document = await vscode.workspace.openTextDocument(uri);
            await vscode.window.showTextDocument(document, { preview: false });
        }
        await openGraph();
        send('setScope', 'openDocuments');
        const before = nodeIds(latest());
        for (const id of ['metaskill_DropSkill', 'mob_DropMinion', 'mob_DropRider']) {
            assert.ok(before.includes(id), `${id} is not in ${before.join()}`);
        }

        send('setHiddenKinds', ['metaskill']);

        assert.strictEqual(latest().type, 'updatedGraph');
        assert.deepStrictEqual(latest().choices?.hidden, ['metaskill']);
        const after = nodeIds(latest());
        assert.ok(after.includes('mob_DropRider'), after.join());
        assert.ok(!after.includes('metaskill_DropSkill'), after.join());
        assert.ok(!after.includes('mob_DropMinion'), after.join());
    });

    test('a scope chosen in the panel is used on Refresh', async function () {
        this.timeout(20000);
        const other = await createFile('mobs/graphother.yml', 'OtherMob:\n  Health: 1\n');
        const chosen = await createFile('mobs/graphchosen.yml', 'ChosenMob:\n  Mount: OtherMob\n');
        await scanned(chosen, new vscode.Position(1, 10));
        await showGraph();
        await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(other));

        send('refresh');

        assert.strictEqual(latest().type, 'updatedGraph');
        assert.deepStrictEqual(nodeIds(latest()), ['mob_ChosenMob', 'mob_OtherMob']);
    });

    test('the page fetches no font or image from outside the extension', async function () {
        this.timeout(20000);
        await showGraph();

        const policy = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(page())?.[1];
        assert.ok(policy, 'the page has no Content-Security-Policy');
        const directives = new Map(
            policy
                .split(';')
                .map((directive) => directive.trim().split(/\s+/))
                .map(([name, ...sources]) => [name, sources])
        );
        assert.deepStrictEqual(directives.get('default-src'), ["'none'"]);
        assert.deepStrictEqual(directives.get('font-src'), ['vscode-resource:']);
        assert.deepStrictEqual(directives.get('img-src'), ['vscode-resource:', 'data:']);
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
            fs.writeFileSync(dataset, JSON.stringify(customDatasetFile({ fileTypes: { dialog } })));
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

            assert.deepStrictEqual(edges(latest()), [
                'mob_GraphShouter -association-> dialog_GraphCase',
            ]);

            send('goToEdge', latest().data.edges[0].data);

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
