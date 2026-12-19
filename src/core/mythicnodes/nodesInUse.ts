/**
 * What a reader is given of the Nodes that the files define: the document store, or the view of it
 * that a read of one document sees (ADR 0007). Its own module, which imports nothing that reads, so
 * that the readers, those of the Datasets included, can name it without a cycle through the store.
 */
import type { Range } from 'vscode-languageserver-types';
import type { Mechanic } from '@core/datasets/types/Mechanic';

/**
 * A Node as the readers ask about it: a `MythicNode` is one. Named here, with its kind as a plain
 * string, as a `MythicNode` holds Links, whose module reads the Datasets, which name the Nodes in
 * use.
 */
export interface NodeInUse {
    /** Its kind, a `NodeKind`. */
    type: string;
    /** The document that defines it. */
    uri: string;
    /** Its name, and where the name is in its document. */
    name: { text: string; range: Range };
    /** The comment lines above it. */
    description: { text: string };
    /** The value of a top-level option, its own or that of its nearest template that sets it. */
    templatedOption(option: string, nodes: NodesInUse): string | undefined;
}

/** The Nodes in use, read only: `NodeStore` implements it. Readers name it, never the store. */
export interface NodesInUse {
    /** The Node of a kind and a name, as the store looks it up: the first of the name. */
    getNode(type: string, name: string): NodeInUse | undefined;
    /** Each Node of a kind and a name, one per file that defines the name. */
    getNodes(type: string, name: string): NodeInUse[];
    /** The Nodes of a kind by name: the first of each name. */
    namedNodesOf(type: string): Map<string, NodeInUse>;
    /**
     * The variables that the mob of the name takes from its templates and does not set: the mob
     * of the document asked in, read from its text as it is now, else the one of the Nodes.
     */
    variablesOfMob(mob: string, document?: { uri: string; text: string }): Set<string>;
    /** The definition of the Lambda Mechanic of a name, such as `skill:Foo`, in any case. */
    lambdaMechanic(name: string): Mechanic | undefined;
    /** The definition of each Lambda Mechanic. */
    lambdaMechanics(): Mechanic[];
}

/**
 * No Nodes at all: for a reader of a Dataset that no file can add to, such as the Enum that names a
 * Mechanic, read as the Datasets load.
 */
export const noNodesInUse: NodesInUse = {
    getNode: () => undefined,
    getNodes: () => [],
    namedNodesOf: () => new Map(),
    variablesOfMob: () => new Set(),
    lambdaMechanic: () => undefined,
    lambdaMechanics: () => [],
};
