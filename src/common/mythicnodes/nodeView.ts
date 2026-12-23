import * as vscode from 'vscode';
import { getLogger } from '@common/providers/loggerProvider';
import {
    ConfigProvider,
    graphSwitches,
    type GraphSwitch,
    setGraphSwitch,
} from '@common/providers/configProvider';
import { type NodeKind } from '@core/fileType';
import { fromVsUri, toVsPosition, toVsRange, toVsUri } from '@common/utils/vscodeValues';
import { nodeStore } from '@common/providers/nodeStoreProvider';
import { isReadingFiles, onDidReadFiles } from '@common/mythicnodes/utils/startupRead';
import { type DatasetsInUse, datasetsInUse } from '@core/datasets/datasetsInUse';
import { onDidPutInUse } from '@core/datasets/datasetLoader';
import { isObject } from '@core/datasets/publishedDatasets';
import { lookKeyOf, nodeLooks } from '@core/mythicnodes/nodeLook';

import { MythicNode } from '../../core/mythicnodes/MythicNode';
import { NodeBucket, nodeGraph } from '../../core/mythicnodes/nodeGraph';

let openWebView: vscode.WebviewPanel | undefined = undefined;
const webViewDisposables: vscode.Disposable[] = [];

function disposeWebView() {
    if (openWebView) {
        openWebView.dispose();
        openWebView = undefined;
        webViewDisposables.forEach((disposable) => {
            disposable.dispose();
        });
        webViewDisposables.length = 0;
    }
}
function createWebView(context: vscode.ExtensionContext) {
    disposeWebView();
    openWebView = vscode.window.createWebviewPanel(
        'mythicNodeGraph', // Identifies the type of the webview. Used internally
        'Mythic Node Graph', // Title of the panel displayed to the user
        vscode.ViewColumn.One, // Editor column to show the new webview panel in
        {
            enableScripts: true,
            retainContextWhenHidden: true,
            // Folders only: VS Code serves a webview the files under a root, and a root that is a
            // file serves nothing, not even itself. `assets/` holds the logo and the fonts.
            localResourceRoots: [
                vscode.Uri.joinPath(context.extensionUri, 'assets'),
                vscode.Uri.joinPath(context.extensionUri, 'dist', 'webviews'),
            ],
        }
    );
    openWebView.onDidDispose(
        () => {
            disposeWebView();
        },
        null,
        webViewDisposables
    );
}

/** A template connection is an `inheritance` edge, a Link an `association` one. */
type EdgeType = 'inheritance' | 'association';

/**
 * A Node as Cytoscape draws it: its kind and the key of its look among the `NodeLooks` that the
 * page is sent (`lookKeyOf`), never a colour or a picture.
 */
interface CytoscapeNode {
    data: {
        id: string;
        label: string;
        registry: NodeKind;
        bucket: NodeBucket;
        look: string;
        /** Whether Discover can add what it names: a Node outside the scope. */
        unknown: boolean;
        /** Where the Node is defined, as the workspace names its file, with its line: none if undefined. */
        file?: string;
        line?: number;
    };
    position?: { x: number; y: number };
}

/** A connection: its source names its target, as a template or by a Link. */
interface CytoscapeEdge {
    data: {
        id: string;
        source: string;
        target: string;
        type: EdgeType;
    };
}

/** The Nodes and connections that the page draws. */
interface GraphElements {
    nodes: CytoscapeNode[];
    edges: CytoscapeEdge[];
}

/** Which Nodes a graph starts from, as the left panel's Scope menu offers them. */
type GraphScope = 'all' | 'openDocuments' | 'selectedDocument' | 'blank';

const graphScopes: readonly string[] = [
    'all',
    'openDocuments',
    'selectedDocument',
    'blank',
] satisfies GraphScope[];

/** The two side panels of the page. */
type PanelSide = 'left' | 'right';

/**
 * What the left panel chose: the scope, and the kinds of Node it hides; and which side panels are
 * collapsed to a rail.
 */
interface GraphChoices {
    scope: GraphScope;
    hidden: NodeKind[];
    collapsed: Record<PanelSide, boolean>;
}

/** Where `workspaceState` keeps the last choices of the graph. */
const choicesKey = 'MythicScribe.nodeGraph.choices';

/** The choices that the workspace kept: All files and no kind hidden the first time. */
function keptChoices(state: vscode.Memento): GraphChoices {
    const kept = state.get<{ scope?: unknown; hidden?: unknown; collapsed?: unknown }>(choicesKey);
    const scope = graphScopes.find((known) => known === kept?.scope) as GraphScope | undefined;
    const hidden = Array.isArray(kept?.hidden)
        ? kept.hidden.filter((kind): kind is NodeKind => typeof kind === 'string')
        : [];
    return { scope: scope ?? 'all', hidden, collapsed: collapsedPanels(kept?.collapsed) };
}

/** Which side panels a message or the workspace says are collapsed: none, unless it says so. */
function collapsedPanels(value: unknown): Record<PanelSide, boolean> {
    const said = isObject(value) ? value : {};
    return { left: said.left === true, right: said.right === true };
}

/**
 * The graph that is open: what its panel chose, the file of a "Selected document" scope, and the
 * Nodes that Discover added to it.
 */
interface GraphSession {
    state: vscode.Memento;
    choices: GraphChoices;
    /** The document that "Selected document" was chosen for: it does not follow the editor. */
    selectedDocument: string | undefined;
    /**
     * The Nodes that Discover started from, each by its kind and name: a kind toggled keeps them,
     * with what they reach, as the graph starts from them too; a scope chosen, a Refresh or an
     * Import forgets them.
     */
    discovered: { registry: NodeKind; label: string }[];
    /**
     * The graph that Import drew, whole: it takes the scope's place until a scope is chosen or a
     * Refresh, and a kind toggled hides or shows its Nodes of that kind.
     */
    imported?: GraphElements;
}

let session: GraphSession | undefined;

/** The URI of the last text editor that was active, as the graph's page takes the focus. */
let lastTextEditor: string | undefined;

/** The document that a "Selected document" scope chosen now is for. */
function documentToSelect(): string | undefined {
    const editor = vscode.window.activeTextEditor;
    return editor ? fromVsUri(editor.document.uri) : lastTextEditor;
}

function getIdName(id: NodeKind | MythicNode, name?: string): string {
    if (typeof id === 'string') {
        return `${id}_${name}`;
    }
    return `${id.type}_${id.name.text}`;
}

/**
 * The Node that the graph draws under a name, as its file writes it: two Nodes whose names differ
 * only in case are drawn apart, also where they are one name.
 */
function drawnNode(type: NodeKind, name: string): MythicNode | undefined {
    return nodeStore.getNodes(type, name).find((node) => node.name.text === name);
}

/** Whether a name that a file writes names the drawn Node, as its kind looks names up. */
function isSameName(drawn: { registry: NodeKind; name: string }, name: string): boolean {
    const { fileTypes } = datasetsInUse();
    return (
        fileTypes.lookedUpName(drawn.registry, name) ===
        fileTypes.lookedUpName(drawn.registry, drawn.name)
    );
}

/** The URIs of the open documents, read when asked. */
function openDocuments(): string[] {
    return vscode.window.tabGroups.all.flatMap((group) =>
        group.tabs.flatMap((tab) =>
            tab.input instanceof vscode.TabInputText ? [fromVsUri(tab.input.uri)] : []
        )
    );
}

/** The Nodes that the graph of a scope starts from. */
function startingNodes(scope: GraphScope, selectedDocument: string | undefined): MythicNode[] {
    switch (scope) {
        case 'blank':
            return [];
        case 'all':
            return datasetsInUse()
                .fileTypes.nodeKinds()
                .flatMap((type) => nodeStore.nodesOf(type));
        case 'openDocuments':
            return nodeStore.nodesIn(openDocuments());
        case 'selectedDocument':
            return nodeStore.nodesIn(selectedDocument ? [selectedDocument] : []);
    }
}

/** Where a Node is defined, for the right panel: none for a template that no file defines. */
function placeOf(node: MythicNode, bucket: NodeBucket): { file?: string; line?: number } {
    if (bucket === 'undefined') {
        return {};
    }
    return {
        file: vscode.workspace.asRelativePath(toVsUri(node.uri)),
        line: node.name.range.start.line + 1,
    };
}

/** The elements that Cytoscape draws for the graph of the Nodes. */
function buildCytoscapeElements(startNodes: MythicNode[], hiddenKinds: NodeKind[]): GraphElements {
    const graph = nodeGraph(nodeStore, startNodes, hiddenKinds);
    const datasets = datasetsInUse();
    const nodes = graph.nodes.map(({ node, bucket }) => ({
        data: {
            id: getIdName(node),
            label: node.name.text,
            registry: node.type,
            bucket,
            look: lookKeyOf(node, datasets, nodeStore),
            unknown: bucket === 'linked',
            ...placeOf(node, bucket),
        },
    }));
    // Each connection is a Cytoscape edge, from the Node that names to the Node it names, which
    // the arrow points at.
    const edges = graph.connections.map(({ from, to, via }) => ({
        data: {
            id: edgeId(getIdName(from), via, getIdName(to)),
            source: getIdName(from),
            target: getIdName(to),
            type: via === 'template' ? ('inheritance' as const) : ('association' as const),
        },
    }));
    return { nodes, edges };
}

/**
 * The id of a connection. It names the kind of connection too: a Node can take another as its
 * template and link to it, and Cytoscape keeps one edge of an id.
 */
function edgeId(from: string, via: 'template' | 'link', to: string): string {
    return `${from}_${via}_to_${to}`;
}

/**
 * What Export writes and Import reads: each Node's id, label, kind (`registry`) and bucket, with its
 * position, and the connections. No look: Import draws a file in the current one.
 */
interface GraphFile {
    version: 2;
    nodes: {
        data: Pick<CytoscapeNode['data'], 'id' | 'label' | 'registry' | 'bucket'>;
        position?: { x: number; y: number };
    }[];
    edges: CytoscapeEdge[];
}

/** A Node of a graph that is read: with no bucket where its file has none, and its `unknown`. */
interface ReadGraphNode {
    data: Omit<GraphFile['nodes'][number]['data'], 'bucket'> & {
        bucket?: NodeBucket;
        unknown?: unknown;
    };
    position?: { x: number; y: number };
}

const nodeBuckets: readonly string[] = ['inScope', 'linked', 'undefined'] satisfies NodeBucket[];
const edgeTypes: readonly string[] = ['inheritance', 'association'] satisfies EdgeType[];

/**
 * The Nodes and connections of a graph, as the page sends it (Cytoscape's `json()`, whose
 * `elements` hold them), as Export writes it, or as an earlier version did, each reduced to the
 * fields of a graph file: the look fields of earlier versions (`color`, `shape`, `image`,
 * `lineColors` and the rest) are left out. `bucket` is undefined where the file has none.
 */
function graphElementsOf(graph: unknown): { nodes: ReadGraphNode[]; edges: CytoscapeEdge[] } {
    const file = isObject(graph) ? graph : {};
    const elements = isObject(file.elements) ? file.elements : file;
    const records = (list: unknown) =>
        (Array.isArray(list) ? list : []).flatMap((element) =>
            isObject(element) && isObject(element.data)
                ? [element as { data: Record<string, unknown>; position?: unknown }]
                : []
        );
    const nodes = records(elements.nodes).flatMap(({ data, position }) => {
        const { id, label, registry, bucket, unknown } = data;
        if (typeof id !== 'string' || typeof label !== 'string' || typeof registry !== 'string') {
            return [];
        }
        const place =
            isObject(position) && typeof position.x === 'number' && typeof position.y === 'number'
                ? { position: { x: position.x, y: position.y } }
                : {};
        return [
            {
                data: {
                    id,
                    label,
                    registry,
                    bucket: nodeBuckets.find((known) => known === bucket) as NodeBucket | undefined,
                    unknown,
                },
                ...place,
            },
        ];
    });
    const edges = records(elements.edges).flatMap(({ data: { id, source, target, type } }) =>
        typeof id === 'string' &&
        typeof source === 'string' &&
        typeof target === 'string' &&
        edgeTypes.includes(type as string)
            ? [{ data: { id, source, target, type: type as EdgeType } }]
            : []
    );
    return { nodes, edges };
}

/** The graph file of the graph that the page sends: no look. */
function exportedGraph(graph: unknown): GraphFile {
    const { nodes, edges } = graphElementsOf(graph);
    return {
        version: 2,
        nodes: nodes.map(({ data: { id, label, registry, bucket }, position }) => ({
            data: { id, label, registry, bucket: bucket ?? 'inScope' },
            ...(position && { position }),
        })),
        edges,
    };
}

/**
 * The elements of a graph file, drawn in the current look: each Node with the look of the Node of
 * its kind and name in the store, else of its kind, and its place. A file of an earlier version has
 * no buckets: a Node that it marks `unknown` is outside the scope, one that the store does not have
 * is undefined, and the rest in scope; and its Links run from the Node named to the Node that
 * names, which turns them round.
 */
function importedGraph(file: unknown): GraphElements {
    const { nodes, edges } = graphElementsOf(file);
    const earlier =
        !(isObject(file) && typeof file.version === 'number') &&
        nodes.every(({ data }) => data.bucket === undefined);
    const datasets = datasetsInUse();
    const drawn = nodes.map(({ data: { id, label, registry, bucket, unknown }, position }) => {
        const found = drawnNode(registry, label);
        const inBucket: NodeBucket =
            bucket ?? (unknown === true ? 'linked' : found ? 'inScope' : 'undefined');
        return {
            data: {
                id,
                label,
                registry,
                bucket: inBucket,
                look: lookKeyOfRead(registry, found, datasets),
                unknown: inBucket === 'linked',
                ...(found && placeOf(found, inBucket)),
            },
            ...(position && { position }),
        };
    });
    const ids = new Set(drawn.map(({ data }) => data.id));
    const connections = edges.flatMap(({ data: { source, target, type } }) => {
        const [from, to] = earlier && type === 'association' ? [target, source] : [source, target];
        if (!ids.has(from) || !ids.has(to)) {
            return [];
        }
        const via = type === 'inheritance' ? 'template' : 'link';
        return [{ data: { id: edgeId(from, via, to), source: from, target: to, type } }];
    });
    return { nodes: drawn, edges: connections };
}

/**
 * The key of the look of a Node of a graph that is read: that of the Node of its kind and name in
 * the store, else its kind's.
 */
function lookKeyOfRead(
    registry: NodeKind,
    found: MythicNode | undefined,
    datasets: DatasetsInUse
): string {
    return found ? lookKeyOf(found, datasets, nodeStore) : registry;
}

/**
 * A graph that was read, each Node with the key of its look worked out again: the Datasets and the
 * files may have changed since, and the page takes the keys it is sent.
 */
function inCurrentLooks({ nodes, edges }: GraphElements): GraphElements {
    const datasets = datasetsInUse();
    return {
        nodes: nodes.map((node) => {
            const { registry, label } = node.data;
            const look = lookKeyOfRead(registry, drawnNode(registry, label), datasets);
            return { ...node, data: { ...node.data, look } };
        }),
        edges,
    };
}

/** Each kind of Node of the Datasets in use, with its title, for the kind toggles. */
function kindsOfPanel(): { kind: NodeKind; title: string }[] {
    const { fileTypes } = datasetsInUse();
    return fileTypes.nodeKinds().map((kind) => ({ kind, title: fileTypes.titleOf(kind) }));
}

/**
 * What the page draws the Nodes with, from the Datasets in use: the kinds of the panel, and the
 * picture and colour of each look of each kind and each Enum with an `icon` (`nodeLooks`).
 */
function looksOfPage() {
    return { kinds: kindsOfPanel(), looks: nodeLooks(datasetsInUse()) };
}

/**
 * The key of the look of each Node of the store, by its id (`lookKeyOf`): what a new set of
 * Datasets gives the Nodes that the page draws.
 */
function lookKeysOfStore(): Record<string, string> {
    const datasets = datasetsInUse();
    const keys: Record<string, string> = {};
    for (const node of startingNodes('all', undefined)) {
        keys[getIdName(node)] ??= lookKeyOf(node, datasets, nodeStore);
    }
    return keys;
}

/** A graph without the Nodes of the hidden kinds, and without the connections to them. */
function withoutKinds(graph: GraphElements, hidden: NodeKind[]): GraphElements {
    const nodes = graph.nodes.filter(({ data }) => !hidden.includes(data.registry));
    const ids = new Set(nodes.map(({ data }) => data.id));
    const edges = graph.edges.filter(({ data }) => ids.has(data.source) && ids.has(data.target));
    return { nodes, edges };
}

/**
 * An imported graph with the graph that Discover added to it. A Node of both stays as the file has
 * it, but for one outside the scope there, which takes what Discover found of it, as the page fills
 * it in, and keeps its place in the file.
 */
function withDiscovered(imported: GraphElements, discovered: GraphElements): GraphElements {
    const found = new Map(discovered.nodes.map((node) => [node.data.id, node]));
    const nodes = imported.nodes.map((node) => {
        const again = found.get(node.data.id);
        found.delete(node.data.id);
        return again && node.data.unknown
            ? { ...again, ...(node.position && { position: node.position }) }
            : node;
    });
    const edgeIds = new Set(imported.edges.map(({ data }) => data.id));
    return {
        nodes: [...nodes, ...found.values()],
        edges: [...imported.edges, ...discovered.edges.filter(({ data }) => !edgeIds.has(data.id))],
    };
}

/**
 * The graph of the session's choices: from its scope, or the graph that Import drew, with the Nodes
 * that Discover started from.
 */
function graphOfSession({ choices, selectedDocument, discovered, imported }: GraphSession) {
    const discoveredNodes = discovered.flatMap(({ registry, label }) => {
        const found = drawnNode(registry, label);
        return found ? [found] : [];
    });
    if (imported) {
        return withDiscovered(
            inCurrentLooks(withoutKinds(imported, choices.hidden)),
            buildCytoscapeElements(discoveredNodes, choices.hidden)
        );
    }
    return buildCytoscapeElements(
        [...startingNodes(choices.scope, selectedDocument), ...discoveredNodes],
        choices.hidden
    );
}

/**
 * Posts the graph of the session's choices: `graphData` draws it anew, `updatedGraph` keeps the
 * places of the Nodes still in it, and so does `filesRead`, which the page did not ask for.
 */
function postGraph(type: 'graphData' | 'updatedGraph' | 'filesRead'): void {
    if (!openWebView || !session) {
        return;
    }
    void openWebView.webview.postMessage({
        type,
        data: graphOfSession(session),
        choices: session.choices,
        view: viewOfSettings(),
        reading: isReadingFiles(),
        ...looksOfPage(),
    });
}

/** Which parts of its drawing the settings turn on: each is on unless they say no. */
function viewOfSettings(): Record<GraphSwitch, boolean> {
    return Object.fromEntries(
        graphSwitches.map((key) => [key, ConfigProvider.registry.nodeGraph.get(key) !== false])
    ) as Record<GraphSwitch, boolean>;
}

/** Sends the page the settings that it draws by. */
function postView(): void {
    void openWebView?.webview.postMessage({ type: 'view', view: viewOfSettings() });
}

/** The writes of the switches that the page turned, one after the other, and how many are left. */
let switchWrites = Promise.resolve();
let switchesToWrite = 0;

/**
 * Writes a switch that the page turned. Each write reads the setting that the one before wrote, and
 * the page, which has drawn its switches already, hears of the settings after the last one: those
 * between two writes would turn its next switch back.
 */
function writeSwitch(key: GraphSwitch, on: boolean): void {
    switchesToWrite++;
    switchWrites = switchWrites
        .then(() => setGraphSwitch(key, on))
        .catch((error) => getLogger().error(error, `Could not write nodeGraph.${key}`))
        .finally(() => {
            switchesToWrite--;
            if (switchesToWrite === 0) {
                postView();
            }
        });
}

/** Keeps the session's choices for the workspace. */
function keepChoices(current: GraphSession): void {
    void current.state.update(choicesKey, current.choices);
}

export function showNodeGraph(context: vscode.ExtensionContext): void {
    const editor = vscode.window.activeTextEditor;
    if (editor) {
        lastTextEditor = fromVsUri(editor.document.uri);
    }
    const choices = keptChoices(context.workspaceState);
    session = {
        state: context.workspaceState,
        choices,
        selectedDocument: choices.scope === 'selectedDocument' ? documentToSelect() : undefined,
        discovered: [],
    };

    createWebView(context);
    openWebView!.webview.html = getWebviewContent(context);
    postGraph('graphData');
    processMessage();
    // The looks are the Datasets': a new set draws the Nodes with its own, and may give a Node
    // another look key.
    const stopLooks = onDidPutInUse(() => {
        void openWebView?.webview.postMessage({
            type: 'looks',
            ...looksOfPage(),
            lookKeys: lookKeysOfStore(),
        });
    });
    webViewDisposables.push({ dispose: stopLooks });
    // The command can start the extension, and then comes before its scan.
    webViewDisposables.push({ dispose: onDidReadFiles(() => postGraph('filesRead')) });
    const { nodeGraph: settings } = ConfigProvider.registry;
    const onSettings = settings.registerCallback('configChange', () => {
        if (switchesToWrite === 0) {
            postView();
        }
    });
    webViewDisposables.push({
        dispose: () => settings.unregisterCallback('configChange', onSettings),
    });
    vscode.window.onDidChangeActiveTextEditor(
        (active) => {
            if (active) {
                lastTextEditor = fromVsUri(active.document.uri);
            }
        },
        undefined,
        webViewDisposables
    );
}

function processMessage() {
    openWebView!.webview.onDidReceiveMessage(
        (message) => {
            switch (message.type) {
                case 'setScope': {
                    const scope = graphScopes.find((known) => known === message.data) as
                        GraphScope | undefined;
                    if (!session || !scope) {
                        return;
                    }
                    session.choices = { ...session.choices, scope };
                    session.selectedDocument =
                        scope === 'selectedDocument' ? documentToSelect() : undefined;
                    session.discovered = [];
                    session.imported = undefined;
                    keepChoices(session);
                    postGraph('updatedGraph');
                    break;
                }
                case 'setHiddenKinds': {
                    if (!session || !Array.isArray(message.data)) {
                        return;
                    }
                    const hidden = (message.data as unknown[]).filter(
                        (kind): kind is NodeKind => typeof kind === 'string'
                    );
                    session.choices = { ...session.choices, hidden };
                    keepChoices(session);
                    postGraph('updatedGraph');
                    break;
                }
                case 'setCollapsed': {
                    if (!session) {
                        return;
                    }
                    session.choices = {
                        ...session.choices,
                        collapsed: collapsedPanels(message.data),
                    };
                    keepChoices(session);
                    break;
                }
                case 'setView': {
                    const { setting, on } = isObject(message.data) ? message.data : {};
                    const key = graphSwitches.find((known) => known === setting);
                    if (key && typeof on === 'boolean') {
                        writeSwitch(key, on);
                    }
                    break;
                }
                case 'goToNode':
                    const node = drawnNode(
                        message.data.registry as NodeKind,
                        message.data.label as string
                    );
                    if (!node) {
                        return;
                    }
                    const start = toVsPosition(node.name.range.start);
                    vscode.window.showTextDocument(toVsUri(node.uri), {
                        selection: new vscode.Range(start, start),
                    });
                    break;
                case 'goToEdge':
                    function getData(type: 'source' | 'target') {
                        const data = (message.data[type] as string).split('_');
                        const registry = data.shift() as NodeKind;
                        const name = data.join('_');
                        return {
                            registry,
                            name,
                        };
                    }
                    // The source names the target, as a template or by a Link.
                    const type = message.data.type as EdgeType;
                    const source = getData('source');
                    const target = getData('target');
                    const sourceNode = drawnNode(source.registry, source.name);
                    if (!sourceNode) {
                        return;
                    }

                    if (type === 'inheritance') {
                        const template = [...sourceNode.templates].find(([name]) =>
                            isSameName(target, name)
                        )?.[1][0];
                        if (template) {
                            vscode.window.showTextDocument(toVsUri(sourceNode.uri), {
                                selection: toVsRange(template),
                            });
                        }
                        return;
                    }

                    const link = nodeStore
                        .linksOf(sourceNode)
                        .find(
                            ({ link }) =>
                                link.nodeKinds.includes(target.registry) &&
                                isSameName(target, link.name)
                        );
                    if (link) {
                        vscode.window.showTextDocument(toVsUri(sourceNode.uri), {
                            selection: toVsRange(link.range),
                        });
                    }
                    break;
                case 'discoverNode':
                    const newNode = drawnNode(
                        message.data.registry as NodeKind,
                        message.data.label as string
                    );
                    if (!newNode) {
                        return;
                    }
                    session?.discovered.push({ registry: newNode.type, label: newNode.name.text });
                    const updatedData = buildCytoscapeElements(
                        [newNode],
                        session?.choices.hidden ?? []
                    );
                    openWebView!.webview.postMessage({ type: 'addGraphData', data: updatedData });
                    break;
                case 'refresh':
                    if (session) {
                        session.discovered = [];
                        session.imported = undefined;
                    }
                    postGraph('updatedGraph');
                    break;
                case 'export':
                    const messageData = exportedGraph(message.data);
                    vscode.window
                        .showSaveDialog({ saveLabel: 'Export Graph', filters: { json: ['json'] } })
                        .then((uri) => {
                            if (!uri) {
                                return;
                            }
                            vscode.workspace.fs.writeFile(
                                uri,
                                Buffer.from(JSON.stringify(messageData, null, 2))
                            );
                            return;
                        });
                    break;
                case 'import':
                    vscode.window
                        .showOpenDialog({ canSelectMany: false, openLabel: 'Import Graph' })
                        .then(async (uri) => {
                            if (!uri) {
                                return;
                            }
                            const file = await vscode.workspace.fs.readFile(uri[0]);
                            // The imported graph takes the place of the drawn one, without the
                            // Nodes of the hidden kinds.
                            const imported = importedGraph(
                                JSON.parse(new TextDecoder().decode(file))
                            );
                            if (session) {
                                session.discovered = [];
                                session.imported = imported;
                            }
                            openWebView!.webview.postMessage({
                                type: 'importedData',
                                data: withoutKinds(imported, session?.choices.hidden ?? []),
                                ...looksOfPage(),
                            });
                            return;
                        });
                    break;
            }
        },
        undefined,
        webViewDisposables
    );
}

/** The labels of the scopes, in the order of the Scope menu. */
const scopeLabels: Record<GraphScope, string> = {
    all: 'All files',
    openDocuments: 'Open documents',
    selectedDocument: 'Selected document',
    blank: 'Blank graph',
};

/** A line icon of the toolbar, drawn in the colour of its text. */
function lineIcon(path: string, size = 18): string {
    return /*html*/ `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"></path></svg>`;
}

/** How each side panel is named, and the id of what its toggle collapses. */
const panelSides: Record<PanelSide, { name: string; content: string }> = {
    left: { name: 'Scope and kinds of Node', content: 'left-content' },
    right: { name: 'Selected Node', content: 'details' },
};

/**
 * The button that collapses a side panel to a rail and expands it again. The page keeps its
 * `aria-expanded`, label and title in step (`nodegraph.js`).
 */
function panelToggle(side: PanelSide, collapsed: boolean): string {
    const label = `${collapsed ? 'Expand' : 'Collapse'} the ${side} panel`;
    // A chevron towards the panel's edge; the page's CSS turns it round when collapsed.
    const chevron = side === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6';
    return /*html*/ `<button type="button" id="${side}-toggle" class="icon-button small panel-toggle" aria-controls="${panelSides[side].content}" aria-expanded="${!collapsed}" aria-label="${label}" title="${label}">${lineIcon(chevron, 16)}</button>`;
}

/** The legend's line of each connection and bucket, by its class in `nodegraph.css`. */
const legend: [string, string][] = [
    ['template', 'Template'],
    ['link', 'Link'],
    ['uses', 'Uses (selected)'],
    ['used', 'Used by (selected)'],
    ['outside', 'Outside the scope'],
    ['undefined', 'Undefined'],
];

/** The switches of the View section: the label of each, and the switch it needs to change anything. */
const viewSwitches: Record<GraphSwitch, { label: string; needs?: GraphSwitch }> = {
    groupFamilies: { label: 'Group families' },
    topToBottom: { label: 'Top to bottom', needs: 'groupFamilies' },
    familyAreas: { label: 'Family areas', needs: 'groupFamilies' },
    familyNames: { label: 'Family names', needs: 'groupFamilies' },
    hideSmallNames: { label: 'Hide small names' },
};

function getWebviewContent(context: vscode.ExtensionContext): string {
    if (!openWebView) {
        getLogger().error('Webview is not declared! Something has gone very wrong!');
        return '';
    }
    const webview = openWebView.webview;
    const uriOf = (...path: string[]) =>
        webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, ...path));
    const scriptUri = uriOf('dist', 'webviews', 'nodegraph.js');
    const styleUri = uriOf('dist', 'webviews', 'nodegraph.css');
    const logoUri = uriOf('assets', 'icon128x128.png');
    const frauncesUri = uriOf('assets', 'fonts', 'Fraunces-600.woff2');
    const frauncesItalicUri = uriOf('assets', 'fonts', 'Fraunces-500-italic.woff2');
    const scope = session?.choices.scope ?? 'all';
    const collapsed = session?.choices.collapsed ?? { left: false, right: false };
    /** The attributes of a side panel, collapsed or not. */
    const panel = (side: PanelSide) =>
        `id="${side}-panel" class="panel side ${side}${collapsed[side] ? ' collapsed' : ''}" aria-label="${panelSides[side].name}"`;
    const hiddenIf = (side: PanelSide) => (collapsed[side] ? ' hidden' : '');
    return /*html*/ `
<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource}; script-src ${webview.cspSource}; worker-src blob:;">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Mythic Node Graph</title>
    <style>
        @font-face {
            font-family: 'Fraunces';
            font-style: normal;
            font-weight: 600;
            font-display: swap;
            src: url('${frauncesUri}') format('woff2');
        }
        @font-face {
            font-family: 'Fraunces';
            font-style: italic;
            font-weight: 500;
            font-display: swap;
            src: url('${frauncesItalicUri}') format('woff2');
        }
    </style>
    <link rel="stylesheet" href="${styleUri}">
</head>

<body>
    <div id="cy"></div>

    <div class="panel toolbar" role="toolbar" aria-label="Graph">
        <label class="search">
            ${lineIcon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5', 16)}
            <input type="text" id="search" placeholder="Search Nodes" aria-label="Search Nodes" autocomplete="off" spellcheck="false">
        </label>
        <span class="divider" aria-hidden="true"></span>
        <button type="button" id="layout-button" class="icon-button" aria-label="Lay out again" title="Lay out again">${lineIcon('M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5')}</button>
        <button type="button" id="fit-button" class="icon-button" aria-label="Fit to screen" title="Fit to screen">${lineIcon('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button>
        <button type="button" id="refresh-button" class="icon-button" aria-label="Refresh" title="Refresh">${lineIcon('M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7')}</button>
        <button type="button" id="export-button" class="icon-button" aria-label="Export the graph" title="Export">${lineIcon('M12 4v11M7 10l5 5 5-5M5 20h14')}</button>
        <button type="button" id="import-button" class="icon-button" aria-label="Import a graph" title="Import">${lineIcon('M12 20V9M7 14l5-5 5 5M5 4h14')}</button>
    </div>

    <aside ${panel('left')}>
        ${panelToggle('left', collapsed.left)}
        <div id="left-content" class="side-content"${hiddenIf('left')}>
            <div class="brand">
                <img src="${logoUri}" alt="" width="38" height="38">
                <div class="brand-text">
                    <span class="eyebrow">MythicScribe</span>
                    <span class="display">Node Graph</span>
                </div>
            </div>
            <label class="scope">
                <span class="scope-label">Scope</span>
                <select id="scope">
                    ${Object.entries(scopeLabels)
                        .map(
                            ([value, label]) =>
                                `<option value="${value}"${value === scope ? ' selected' : ''}>${label}</option>`
                        )
                        .join('')}
                </select>
            </label>
            <section class="kinds-section">
                <h2 class="heading">Node kinds</h2>
                <div id="kinds" class="kinds"></div>
            </section>
            <section class="kinds-section">
                <h2 class="heading">View</h2>
                <div id="view" class="kinds">
                    ${Object.entries(viewSwitches)
                        .map(
                            ([key, { label, needs }]) =>
                                `<label class="row option"><input type="checkbox" data-setting="${key}"${needs ? ` data-needs="${needs}"` : ''}>${label}</label>`
                        )
                        .join('')}
                </div>
            </section>
            <section class="legend">
                <h2 class="heading">Connections</h2>
                <ul>
                    ${legend
                        .map(
                            ([kind, label]) =>
                                `<li><span class="legend-mark legend-${kind}" aria-hidden="true"></span>${label}</li>`
                        )
                        .join('')}
                </ul>
            </section>
            <p id="counts" class="counts mono"></p>
        </div>
    </aside>

    <aside ${panel('right')}>
        ${panelToggle('right', collapsed.right)}
        <div id="details" class="side-content"${hiddenIf('right')}></div>
    </aside>

    <div id="busy" class="panel busy" role="status" hidden>Laying out…</div>

    <div class="panel zoom" role="group" aria-label="Zoom">
        <button type="button" id="zoom-out" class="icon-button small" aria-label="Zoom out" title="Zoom out">${lineIcon('M5 12h14', 14)}</button>
        <span id="zoom-level" class="mono">100%</span>
        <button type="button" id="zoom-in" class="icon-button small" aria-label="Zoom in" title="Zoom in">${lineIcon('M12 5v14M5 12h14', 14)}</button>
    </div>

    <input type="hidden" id="wheelSensitivity" value="${ConfigProvider.registry.nodeGraph.get('wheelSensitivity') || 2}">

    <script src="${scriptUri}"></script>
</body>
</html>
`;
}
