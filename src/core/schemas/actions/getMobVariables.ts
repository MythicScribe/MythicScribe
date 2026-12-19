import { MobMythicNode, MythicNode } from '@core/mythicnodes/MythicNode';
import type { NodesInUse } from '@core/mythicnodes/nodesInUse';
import { NodeFileType, readNodes } from '@core/mythicnodes/readNodes';
import { datasetsInUse } from '@core/datasets/datasetsInUse';

/** A document as a Schema is asked in: its URI, and its text as it is now, saved or not. */
type AskedIn = { uri: string; text: string } | undefined;

/**
 * The variables that a mob takes from its templates and does not set. The mob is the one of the
 * document asked in, read from its text as it is now; the Nodes in use give it only if that
 * document does not define it. Its templates come from the Nodes in use. The store answers
 * `variablesOfMob` with it.
 */
export function getMobVariables(
    mob: string,
    document: AskedIn,
    nodes: NodesInUse,
    fileTypeOf: (uri: string) => NodeFileType | undefined = (uri) =>
        datasetsInUse().fileTypes.getNodeFileType(uri)
): Set<string> {
    const mobNode = mobInDocument(mob, document, fileTypeOf, nodes) ?? nodes.getNode('mob', mob);
    return mobNode instanceof MobMythicNode ? mobNode.missingVariables(nodes) : new Set();
}

/**
 * The mob of the name that the text of the document defines, if it is a file of mobs, read with
 * the Nodes in use.
 */
function mobInDocument(
    mob: string,
    document: AskedIn,
    fileTypeOf: (uri: string) => NodeFileType | undefined,
    nodes: NodesInUse
): MythicNode | undefined {
    const fileType = document && fileTypeOf(document.uri);
    if (!document || fileType?.kind !== 'mob') {
        return undefined;
    }
    return readNodes(document.text, fileType, document.uri, nodes).nodes.find(
        (node) => node.name.text === mob
    );
}
