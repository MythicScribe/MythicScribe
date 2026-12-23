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

/** A Node as the extension sends it to the webview. */
interface GraphNode {
    data: { id: string; label: string; registry: string; bucket: string; look: string } & Record<
        string,
        unknown
    >;
    position?: { x: number; y: number };
}

/** What the extension sends the webview of the graph. */
interface GraphData {
    nodes: GraphNode[];
    edges: { data: { id: string; source: string; target: string; type: string } }[];
}

/** How a Node is drawn in one look of the graph. */
interface DrawnLook {
    image: string;
    color: string;
}

/** What the extension posts to the webview: the graph, the choices of its left panel, the looks. */
interface GraphMessage {
    type: string;
    data: GraphData;
    choices?: { scope: string; hidden: string[]; collapsed: { left: boolean; right: boolean } };
    /** Which parts of its drawing the settings turn on. */
    view?: Record<string, boolean>;
    looks?: Record<string, { ink: DrawnLook; parchment: DrawnLook }>;
    /** With new looks: the key of the look of each Node of the store, by its id. */
    lookKeys?: Record<string, string>;
}

/** The fields of a connection that a graph file keeps: no look. */
const EDGE_FIELDS = ['id', 'source', 'target', 'type'];

/** The SVG text of a `data:image/svg+xml` URI. */
function svgOf(uri: string): string {
    return decodeURIComponent(uri.replace(/^data:image\/svg\+xml,/, ''));
}

/** Whether a `#rrggbb` colour is a grey. */
function isGrey(color: string): boolean {
    return new Set([1, 3, 5].map((at) => color.slice(at, at + 2))).size === 1;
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
    /** The options that the extension created the webview with. */
    let webviewOptions: () => vscode.WebviewPanelOptions & vscode.WebviewOptions;

    async function createFile(file: string, text: string): Promise<vscode.Uri> {
        const uri = vscode.Uri.file(path.join(root, file));
        const edit = new vscode.WorkspaceEdit();
        edit.createFile(uri, { overwrite: true, contents: Buffer.from(text) });
        await vscode.workspace.applyEdit(edit);
        files.push(uri);
        return uri;
    }

    /**
     * Shows the document, and waits until Go to Definition finds the Node named at `at`. The Link is
     * read from the text on screen, so that Node is in the store, but those of the document itself
     * may not be: {@link inStore} waits for them.
     */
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

    /** Each Node as `id look bucket discoverable`, sorted. */
    function nodes({ data }: { data: GraphData }): string[] {
        return data.nodes
            .map(
                ({ data: node }) =>
                    `${node.id} ${node.look} ${node.bucket} ${node.unknown === true}`
            )
            .sort();
    }

    /** The last message of a type that the extension posted. */
    function lastOf(type: string): GraphMessage | undefined {
        return posted.filter((message) => message.type === type).pop();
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
        const created = sinon.stub(vscode.window, 'createWebviewPanel').returns(fakePanel());
        webviewOptions = () => created.lastCall.args[3] ?? {};

        await vscode.commands.executeCommand('MythicScribe.showNodeGraph');
        return pick;
    }

    /**
     * Waits until the store has the Nodes of these ids, which a graph of every Node shows as in
     * scope, and forgets what that graph posted. A Node that is only named is in no scope.
     */
    async function inStore(...ids: string[]): Promise<void> {
        await openGraph();
        send('setScope', 'all');
        await waitFor(
            `the store to have ${ids.join(', ')}`,
            () => {
                send('refresh');
                return latest()
                    .data.nodes.filter(({ data }) => data.bucket === 'inScope')
                    .map(({ data }) => data.id);
            },
            (found) => ids.every((id) => found.includes(id))
        );
        posted = [];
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
        // The hidden kinds and the collapsed panels are kept for the workspace: show them all
        // for the next test.
        receive?.({ type: 'setHiddenKinds', data: [] });
        receive?.({ type: 'setCollapsed', data: {} });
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
        await inStore('mob_GraphRider');

        await showGraph();

        assert.deepStrictEqual(
            posted.map(({ type }) => type),
            ['graphData', 'updatedGraph']
        );
        assert.deepStrictEqual(nodes(posted[1]), [
            'mob_GraphBase mob linked true',
            'mob_GraphGhost mob undefined false',
            'mob_GraphHorse mob linked true',
            'mob_GraphRider mob inScope false',
        ]);
        assert.deepStrictEqual(edges(posted[1]), [
            'mob_GraphRider -association-> mob_GraphHorse',
            'mob_GraphRider -inheritance-> mob_GraphBase',
            'mob_GraphRider -inheritance-> mob_GraphGhost',
        ]);

        send('discoverNode', { registry: 'mob', label: 'GraphHorse' });

        assert.strictEqual(posted[2]?.type, 'addGraphData');
        assert.deepStrictEqual(nodes(posted[2]), [
            'mob_GraphFoal mob linked true',
            'mob_GraphHorse mob inScope false',
        ]);
        assert.deepStrictEqual(edges(posted[2]), ['mob_GraphHorse -association-> mob_GraphFoal']);
    });

    test('an exported graph has no look', async function () {
        this.timeout(20000);
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        const file = path.join(folder, 'graph.json');
        await openGraph();
        sinon.stub(vscode.window, 'showSaveDialog').resolves(vscode.Uri.file(file));

        // What the page sends: Cytoscape's `json()`, with what the page draws the elements with.
        send('export', {
            elements: {
                nodes: [
                    {
                        data: {
                            id: 'mob_Exported',
                            label: 'Exported',
                            registry: 'mob',
                            bucket: 'inScope',
                            look: 'mob',
                            unknown: false,
                            file: 'mobs/exported.yml',
                            line: 1,
                            color: '#007acc',
                            shape: 'rectangle',
                            image: 'mob',
                        },
                        position: { x: 12, y: -3 },
                        group: 'nodes',
                        selected: true,
                        classes: 'faded',
                    },
                ],
                edges: [
                    {
                        data: {
                            id: 'mob_Exported_link_to_mob_Exported',
                            source: 'mob_Exported',
                            target: 'mob_Exported',
                            type: 'association',
                            lineColors: 'blue orange',
                            opacity: 0.65,
                        },
                        position: { x: 0, y: 0 },
                        group: 'edges',
                    },
                ],
            },
            style: [{ selector: 'node', style: { 'background-color': 'data(color)' } }],
            zoom: 1,
            pan: { x: 0, y: 0 },
        });

        const written = await waitFor(
            'the graph to be exported',
            () => Promise.resolve(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''),
            (text) => text !== ''
        );
        await removeTestFolder(folder);
        assert.deepStrictEqual(JSON.parse(written), {
            version: 2,
            nodes: [
                {
                    data: {
                        id: 'mob_Exported',
                        label: 'Exported',
                        registry: 'mob',
                        bucket: 'inScope',
                    },
                    position: { x: 12, y: -3 },
                },
            ],
            edges: [
                {
                    data: {
                        id: 'mob_Exported_link_to_mob_Exported',
                        source: 'mob_Exported',
                        target: 'mob_Exported',
                        type: 'association',
                    },
                },
            ],
        });
    });

    test('a graph exported by version 1.7.8 imports, in the current look', async function () {
        this.timeout(20000);
        const mobs = await createFile(
            'mobs/graphold.yml',
            'GraphOldBase:\n  Health: 1\nGraphOldHorse:\n  Health: 1\n' +
                'GraphOldRider:\n  Template: GraphOldBase, GraphOldGhost\n  Mount: GraphOldHorse\n'
        );
        await scanned(mobs, new vscode.Position(6, 10));
        await openGraph();
        const exported = path.resolve(root, '../nodegraph/export-1.7.8.json');
        sinon.stub(vscode.window, 'showOpenDialog').resolves([vscode.Uri.file(exported)]);

        send('import');

        const imported = await waitFor(
            'the graph to be imported',
            () => Promise.resolve(lastOf('importedData')),
            (message) => message !== undefined
        );
        assert.deepStrictEqual(nodes(imported!), [
            'metaskill_GraphOldSpell metaskill linked true',
            'mob_GraphOldBase mob linked true',
            'mob_GraphOldGhost mob undefined false',
            'mob_GraphOldHorse mob linked true',
            'mob_GraphOldRider mob inScope false',
        ]);
        // 1.7.8 drew a Link from the Node named to the Node naming: now each runs to the named.
        assert.deepStrictEqual(edges(imported!), [
            'mob_GraphOldRider -association-> metaskill_GraphOldSpell',
            'mob_GraphOldRider -association-> mob_GraphOldHorse',
            'mob_GraphOldRider -inheritance-> mob_GraphOldBase',
            'mob_GraphOldRider -inheritance-> mob_GraphOldGhost',
        ]);
        for (const { data } of imported!.data.nodes) {
            for (const field of ['color', 'shape', 'image']) {
                assert.ok(!(field in data), `${data.id} has its ${field} of 1.7.8`);
            }
            assert.ok(imported!.looks?.[data.look], `no look ${data.look} for ${data.id}`);
        }
        for (const { data } of imported!.data.edges) {
            assert.deepStrictEqual(Object.keys(data).sort(), EDGE_FIELDS);
        }
        const rider = imported!.data.nodes.find(({ data }) => data.id === 'mob_GraphOldRider');
        assert.deepStrictEqual(rider?.position, { x: 0, y: 0 });
        assert.ok(String(rider?.data.file).endsWith('graphold.yml'), String(rider?.data.file));
    });

    test('a kind toggled after Import hides and shows the imported Nodes, a Refresh drops them', async function () {
        this.timeout(20000);
        await openGraph();
        send('setScope', 'blank');
        send('setHiddenKinds', ['metaskill']);
        const exported = path.resolve(root, '../nodegraph/export-1.7.8.json');
        sinon.stub(vscode.window, 'showOpenDialog').resolves([vscode.Uri.file(exported)]);
        const mobs = [
            'mob_GraphOldBase',
            'mob_GraphOldGhost',
            'mob_GraphOldHorse',
            'mob_GraphOldRider',
        ];

        send('import');

        const imported = await waitFor(
            'the graph to be imported',
            () => Promise.resolve(lastOf('importedData')),
            (message) => message !== undefined
        );
        assert.deepStrictEqual(nodeIds(imported!), mobs);
        assert.ok(
            !edges(imported!).some((edge) => edge.includes('metaskill')),
            edges(imported!).join()
        );

        send('setHiddenKinds', []);

        assert.strictEqual(latest().type, 'updatedGraph');
        assert.deepStrictEqual(nodeIds(latest()), ['metaskill_GraphOldSpell', ...mobs]);
        assert.ok(
            edges(latest()).includes('mob_GraphOldRider -association-> metaskill_GraphOldSpell'),
            edges(latest()).join()
        );
        const spell = latest().data.nodes.find(({ data }) => data.id === 'metaskill_GraphOldSpell');
        assert.deepStrictEqual(spell?.position, { x: 240, y: 120 });

        send('setHiddenKinds', ['metaskill']);

        assert.deepStrictEqual(nodeIds(latest()), mobs);

        send('refresh');

        assert.deepStrictEqual(nodeIds(latest()), []);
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
        await inStore('mob_KeptRider');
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
            collapsed: { left: false, right: false },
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
        await inStore('metaskill_DropSkill', 'mob_DropMinion', 'mob_DropRider');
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

    test('a kind toggled keeps the Discovered Nodes of the kinds shown, a Refresh drops them', async function () {
        this.timeout(20000);
        await createFile(
            'mobs/graphkeptherd.yml',
            'KeptHorse:\n  Mount: KeptFoal\nKeptFoal:\n  Health: 1\n'
        );
        const rider = await createFile(
            'mobs/graphkepthorseman.yml',
            'KeptHorseman:\n  Mount: KeptHorse\n'
        );
        await scanned(files[0], new vscode.Position(1, 10));
        await scanned(rider, new vscode.Position(1, 10));
        await inStore('mob_KeptHorseman');
        await showGraph();
        send('discoverNode', { registry: 'mob', label: 'KeptHorse' });
        assert.ok(nodeIds(latest()).includes('mob_KeptFoal'), nodeIds(latest()).join());

        send('setHiddenKinds', ['metaskill']);

        assert.strictEqual(latest().type, 'updatedGraph');
        assert.deepStrictEqual(nodes(latest()), [
            'mob_KeptFoal mob linked true',
            'mob_KeptHorse mob inScope false',
            'mob_KeptHorseman mob inScope false',
        ]);

        send('setHiddenKinds', []);
        send('refresh');

        assert.deepStrictEqual(nodeIds(latest()), ['mob_KeptHorse', 'mob_KeptHorseman']);
    });

    test('a scope chosen in the panel is used on Refresh', async function () {
        this.timeout(20000);
        const other = await createFile('mobs/graphother.yml', 'OtherMob:\n  Health: 1\n');
        const chosen = await createFile('mobs/graphchosen.yml', 'ChosenMob:\n  Mount: OtherMob\n');
        await scanned(chosen, new vscode.Position(1, 10));
        await inStore('mob_ChosenMob');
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
        // The page starts its Web Worker from its own text, and fetches nothing for it.
        assert.deepStrictEqual(directives.get('worker-src'), ['blob:']);
        assert.strictEqual(directives.has('connect-src'), false);
    });

    test('a switch of the View section writes its setting, which the open graph follows', async function () {
        this.timeout(20000);
        const before = settings().inspect('nodeGraph')?.globalValue;
        try {
            await settings().update('nodeGraph', { wheelSensitivity: 3 }, global);
            await showGraph();
            assert.deepStrictEqual(latest().view, {
                groupFamilies: true,
                topToBottom: true,
                familyAreas: true,
                familyNames: true,
                hideSmallNames: true,
            });

            send('setView', { setting: 'topToBottom', on: false });
            await waitFor(
                'the page to be sent the new settings',
                () => posted.filter(({ type }) => type === 'view').at(-1)?.view,
                (view) => view?.topToBottom === false
            );

            assert.deepStrictEqual(settings().inspect('nodeGraph')?.globalValue, {
                wheelSensitivity: 3,
                topToBottom: false,
            });
        } finally {
            await settings().update('nodeGraph', before, global);
        }
    });

    test('two switches turned off at once are both written, and the page hears of both together', async function () {
        this.timeout(20000);
        const before = settings().inspect('nodeGraph')?.globalValue;
        try {
            await settings().update('nodeGraph', undefined, global);
            await showGraph();
            const sent = posted.length;
            send('setView', { setting: 'familyAreas', on: false });
            send('setView', { setting: 'familyNames', on: false });
            const views = () => posted.slice(sent).filter(({ type }) => type === 'view');
            await waitFor(
                'the page to be sent both settings',
                () => views().at(-1)?.view,
                (view) => view?.familyAreas === false && view.familyNames === false
            );

            assert.deepStrictEqual(settings().inspect('nodeGraph')?.globalValue, {
                familyAreas: false,
                familyNames: false,
            });
            // One sent between the two would turn the second switch back on in the page.
            assert.ok(
                views().every(({ view }) => view?.familyNames === false),
                JSON.stringify(views().map(({ view }) => view))
            );
        } finally {
            await settings().update('nodeGraph', before, global);
        }
    });

    test('the View section has a switch for each setting that draws a part of the graph', async function () {
        this.timeout(20000);
        await showGraph();
        const switches = [...page().matchAll(/data-setting="(\w+)"/g)].map((match) => match[1]);
        assert.deepStrictEqual(switches.sort(), Object.keys(latest().view ?? {}).sort());
    });

    test('a side panel collapsed stays collapsed when the graph opens again', async function () {
        this.timeout(20000);
        await openGraph();
        assert.match(page(), /id="left-toggle"[^>]*aria-expanded="true"/);

        send('setCollapsed', { left: true, right: false });
        await openGraph();

        assert.match(page(), /class="panel side left collapsed"/);
        assert.match(
            page(),
            /id="left-toggle"[^>]*aria-expanded="false"[^>]*aria-label="Expand the left panel"/
        );
        assert.match(page(), /id="left-content" class="side-content" hidden>/);
        assert.match(page(), /class="panel side right"/);
        assert.match(
            page(),
            /id="right-toggle"[^>]*aria-expanded="true"[^>]*aria-label="Collapse the right panel"/
        );
    });

    // VS Code serves a webview only the files under a folder of its local resource roots: a root
    // that is a file serves nothing, not even itself.
    test('the page loads each file of the extension from a folder of its local resource roots', async function () {
        this.timeout(20000);
        await showGraph();

        const roots = (webviewOptions().localResourceRoots ?? []).map((root) => root.fsPath);
        const loaded = [
            ...page().matchAll(/(?:src|href)="(file:[^"]+)"|url\('(file:[^']+)'\)/g),
        ].map((match) => vscode.Uri.parse(match[1] ?? match[2]).fsPath);
        assert.ok(
            loaded.some((file) => file.endsWith('icon128x128.png')),
            `the page loads no logo: ${loaded.join(', ')}`
        );
        for (const file of loaded) {
            assert.ok(fs.existsSync(file), `${file} is not in the extension`);
            const folder = roots.find(
                (root) =>
                    fs.statSync(root).isDirectory() &&
                    !path.relative(root, file).startsWith('..') &&
                    !path.isAbsolute(path.relative(root, file))
            );
            assert.ok(folder, `${file} is under no folder of ${roots.join(', ')}`);
        }
    });

    // A Custom dataset replaces the built-in `dialog` with one whose names ignore capital letters,
    // and with no `icon`, and adds a kind with an `icon`, and two Enums with one that hold some of
    // its Nodes.
    suite('with a Custom dataset', () => {
        let folder: string;
        /** Writes the Custom dataset, with more Enums if any, and loads the Datasets again. */
        let loadDataset: (moreEnums?: Record<string, unknown>) => Promise<void>;
        /** A one-path picture, as the Datasets write one. */
        const picture = (d: string) =>
            `data:image/svg+xml,${encodeURIComponent(
                `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><path d='${d}'/></svg>`
            )}`;
        /** Readable on Scribe's ink as it is, too light for Parchment. */
        const tan = '#e5b28a';
        /** An Enum that holds the painted Nodes with `Picked: true`, drawn with a picture. */
        const picking = (d: string) => ({
            parts: [
                {
                    source: 'nodes' as const,
                    fileType: 'graphpainted',
                    where: { option: 'Picked', value: true },
                },
            ],
            icon: { image: picture(d) },
        });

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
            const graphpainted = {
                title: 'Painted',
                plugin: 'MythicMobs',
                folder: 'GraphPainted',
                nodes: true,
                icon: { image: picture('M1 1'), color: tan },
            };
            // The first by key wins: `ygraphpick`, listed after `zgraphpick`.
            const enums = { zgraphpick: picking('M3 3'), ygraphpick: picking('M2 2') };
            loadDataset = async (moreEnums = {}) => {
                fs.writeFileSync(
                    dataset,
                    JSON.stringify(
                        customDatasetFile({
                            fileTypes: { dialog, graphpainted },
                            enums: { ...enums, ...moreEnums },
                        })
                    )
                );
                await vscode.commands.executeCommand('MythicScribe.loadDatasets');
            };
            await settings().update(
                'customDatasets',
                [{ source: 'File', pathOrUrl: vscode.Uri.file(dataset).toString() }],
                global
            );
            await loadDataset();
        });

        suiteTeardown(async function () {
            this.timeout(60000);
            await settings().update('customDatasets', undefined, global);
            await vscode.commands.executeCommand('MythicScribe.loadDatasets');
            await removeTestFolder(folder);
        });

        /** Opens the graph on a file of painted Nodes, once a mob's Link to the first is read. */
        async function showPainted(): Promise<GraphMessage> {
            const painted = await createFile(
                'graphpainted/graphbrushes.yml',
                'GraphBrush:\n  Health: 1\nGraphPicked:\n  Picked: true\n'
            );
            const painter = await createFile(
                'mobs/graphpainter.yml',
                'GraphPainter:\n  # @graphpainted: GraphBrush\n  Health: 1\n'
            );
            await scanned(painter, new vscode.Position(1, 22));
            await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(painted));
            await showGraph();
            return latest();
        }

        test('a File type with no colour and no icon is grey, with its initial', async function () {
            this.timeout(20000);
            const dialog = await createFile('dialogs/graphtalk.yml', 'GraphTalk:\n  Title: Hi\n');
            const speaker = await createFile(
                'mobs/graphspeaker.yml',
                'GraphSpeaker:\n  # @dialog: GraphTalk\n  Health: 1\n'
            );
            // Go to Definition finds the dialog once its file is read.
            await scanned(speaker, new vscode.Position(1, 16));
            await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(dialog));

            await showGraph();

            assert.deepStrictEqual(nodes(latest()), ['dialog_GraphTalk dialog inScope false']);
            for (const { color, image } of Object.values(latest().looks?.dialog ?? {})) {
                assert.ok(isGrey(color), `${color} is no grey`);
                assert.match(svgOf(image), new RegExp(`fill="${color}"[^>]*>D</text>`));
            }
        });

        test('a File type with an icon and a colour is drawn with them', async function () {
            this.timeout(20000);
            const graph = await showPainted();

            assert.ok(nodes(graph).includes('graphpainted_GraphBrush graphpainted inScope false'));
            const { ink, parchment } = graph.looks!.graphpainted;
            assert.strictEqual(ink.color, tan);
            assert.notStrictEqual(parchment.color, tan, 'too light for Parchment');
            for (const { color, image } of [ink, parchment]) {
                assert.match(
                    svgOf(image),
                    new RegExp(`<svg fill="${color}"[^>]*><path d='M1 1'/>`)
                );
            }
        });

        test('an Enum’s icon takes the place of the File type’s, the first by key', async function () {
            this.timeout(20000);
            const graph = await showPainted();

            assert.ok(
                nodes(graph).includes(
                    'graphpainted_GraphPicked graphpainted/ygraphpick inScope false'
                ),
                nodes(graph).join()
            );
            const { ink } = graph.looks!['graphpainted/ygraphpick'];
            assert.strictEqual(ink.color, tan, 'the colour stays the File type’s');
            assert.match(svgOf(ink.image), /<path d='M2 2'\/>/);
        });

        test('new Datasets with the graph open give its Nodes their new looks', async function () {
            this.timeout(60000);
            await showPainted();

            try {
                // `xgraphpick` holds every painted Node, and comes first by key.
                await loadDataset({
                    xgraphpick: {
                        parts: [{ source: 'nodes', fileType: 'graphpainted' }],
                        icon: { image: picture('M4 4') },
                    },
                });

                const changed = await waitFor(
                    'the new looks to be posted',
                    () => Promise.resolve(lastOf('looks')),
                    (message) => message?.looks?.['graphpainted/xgraphpick'] !== undefined
                );
                assert.strictEqual(
                    changed?.lookKeys?.graphpainted_GraphBrush,
                    'graphpainted/xgraphpick'
                );
                assert.strictEqual(
                    changed?.lookKeys?.graphpainted_GraphPicked,
                    'graphpainted/xgraphpick'
                );
            } finally {
                await loadDataset();
            }
        });

        test('a kind toggled after Import and new Datasets draws the imported Nodes in their new looks', async function () {
            this.timeout(60000);
            await showPainted();
            const file = path.join(folder, 'imported.json');
            fs.writeFileSync(
                file,
                JSON.stringify({
                    version: 2,
                    nodes: [
                        {
                            data: {
                                id: 'graphpainted_GraphBrush',
                                label: 'GraphBrush',
                                registry: 'graphpainted',
                                bucket: 'inScope',
                            },
                        },
                    ],
                    edges: [],
                })
            );
            sinon.stub(vscode.window, 'showOpenDialog').resolves([vscode.Uri.file(file)]);
            send('import');
            const imported = await waitFor(
                'the graph to be imported',
                () => Promise.resolve(lastOf('importedData')),
                (message) => message !== undefined
            );
            assert.deepStrictEqual(nodes(imported!), [
                'graphpainted_GraphBrush graphpainted inScope false',
            ]);

            try {
                await loadDataset({
                    xgraphpick: {
                        parts: [{ source: 'nodes', fileType: 'graphpainted' }],
                        icon: { image: picture('M4 4') },
                    },
                });
                await waitFor(
                    'the new looks to be posted',
                    () => Promise.resolve(lastOf('looks')),
                    (message) => message?.looks?.['graphpainted/xgraphpick'] !== undefined
                );

                send('setHiddenKinds', ['dialog']);

                assert.strictEqual(latest().type, 'updatedGraph');
                assert.deepStrictEqual(nodes(latest()), [
                    'graphpainted_GraphBrush graphpainted/xgraphpick inScope false',
                ]);
            } finally {
                await loadDataset();
            }
        });

        test('a Link in another case is an edge, and the edge leads to the Link', async function () {
            this.timeout(20000);
            await createFile('dialogs/graphcase.yml', 'GraphCase:\n  Title: Hi\n');
            const speaker = await createFile(
                'mobs/graphshouter.yml',
                'GraphShouter:\n  # @dialog: GRAPHCASE\n  Health: 1\n'
            );
            await scanned(speaker, new vscode.Position(1, 16));
            await inStore('mob_GraphShouter');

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
