import * as assert from 'assert';

import { type NodeKind } from '../../src/core/fileType';
import { type NodeFile, NodeStore } from '../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../src/core/settings';
import { defaultSettings } from './defaultSettings';
import { useDatasets } from './useDatasets';
import { datasetsInUse } from '../../src/core/datasets/datasetsInUse';

const uriOf = (name: string) => `file:///w/MythicMobs/${name}`;

/** A document of a workspace, with the file type that its path has in the Datasets in use. */
export function nodeFile(name: string, text: string): NodeFile {
    const uri = uriOf(name);
    const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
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
    loadDatasets(): void;
}

/**
 * Call it in a suite: puts the Datasets that the extension ships in use, with every Check on. Each
 * test has an empty store of plain text, which gives its reads the Nodes in use, as the
 * extension's.
 */
export function useShippedNodeStore(): ShippedNodeStore {
    let store: NodeStore;
    const loadDatasets = () => useDatasets({}, { shipped: 'all' });

    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        loadDatasets();
    });
    suiteTeardown(() => {
        setSettings(defaultSettings());
        useDatasets();
    });
    setup(() => {
        store = new NodeStore();
    });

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
