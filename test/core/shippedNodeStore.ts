import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { setNodesInFiles } from '../../src/core/datasets/composedEnums';
import { readAndUseDatasets } from '../../src/core/datasets/datasetLoader';
import { getNodeFileType, type NodeKind } from '../../src/core/fileType';
import { type NodeFile, NodeStore } from '../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../src/core/settings';
import { defaultSettings } from './defaultSettings';
import { nodeDatasetHost } from './nodeDatasetHost';

const uriOf = (name: string) => `file:///w/MythicMobs/${name}`;

/** A document of a workspace, with the file type that its path has in the Datasets in use. */
export function nodeFile(name: string, text: string): NodeFile {
    const uri = uriOf(name);
    const fileType = getNodeFileType(uri);
    assert.ok(fileType, `${name} has a file type of Nodes`);
    return { uri, fileType, text };
}

/** The store of {@link useShippedNodeStore}, and what it holds, as text. */
interface ShippedNodeStore {
    /** The store of the test that runs. */
    readonly store: NodeStore;
    read(file: NodeFile): void;
    /** The Links of a Node, each as `<kinds of Node> <name>`, its kinds joined by `|`. */
    links(kind: NodeKind, name: string): string[];
    /** The Findings of a file, each as `<check> <text at its range>: <message>`. */
    findings(name: string): string[];
    /** Puts the shipped Datasets in use again, for a suite that put others there. */
    loadDatasets(): Promise<unknown>;
}

/**
 * Call it in a suite: puts the Datasets that the extension ships in use, loaded as `activate()`
 * loads them, with every Check on. Each test has an empty store of plain text, whose Nodes the
 * Enums list, as the extension's.
 */
export function useShippedNodeStore(): ShippedNodeStore {
    let storage: string;
    let store: NodeStore;
    const loadDatasets = () => readAndUseDatasets(nodeDatasetHost(storage));

    suiteSetup(async function () {
        this.timeout(60000);
        storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        await loadDatasets();
    });
    suiteTeardown(() => {
        setSettings(defaultSettings());
        fs.rmSync(storage, { recursive: true });
    });
    setup(() => {
        store = new NodeStore();
        setNodesInFiles(store);
    });
    teardown(() => setNodesInFiles(new NodeStore()));

    return {
        get store() {
            return store;
        },
        read: ({ uri, fileType, text }) => store.replaceDocument(uri, fileType, text),
        links(kind, name) {
            const node = store.getNode(kind, name);
            assert.ok(node, `a file defines the ${kind} ${name}`);
            return store
                .linksOf(node)
                .map(({ link }) => `${link.nodeKinds.join('|')} ${link.name}`);
        },
        findings(name) {
            const { uri, text } = store.documentAt(uriOf(name))!;
            const rows = text.split('\n');
            return store
                .findingsOf(uri)
                .map(
                    ({ check, range: { start, end }, message }) =>
                        `${check} ${rows[start.line].substring(start.character, end.character)}: ${message}`
                );
        },
        loadDatasets,
    };
}
