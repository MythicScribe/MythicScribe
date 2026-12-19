/**
 * What the hover at an offset says: which of the things at the offset (`whatIsAt`) it shows, in
 * the words of `hoverText.ts` and `toolHookHoverText`. The editor only wraps it.
 */
import type { FileTypeInfo } from './fileType';
import { attributeHoverText, mechanicHoverText, nodeHoverText, optionHoverText } from './hoverText';
import type { NodesInUse } from './mythicnodes/nodesInUse';
import { toolHookHoverText } from './toolHooks';
import { type WhatIsAt, whatIsAt } from './whatIsAt';

/** A hover: its Markdown, one part after the other, and what it covers. */
export interface Hover {
    contents: string[];
    /** Where what it covers starts and ends in the text: none for the word at the offset. */
    range?: { start: number; end: number };
    /**
     * Whether its Markdown holds HTML to show: a Mechanic's description holds `<br>` and `<img>`.
     * None of it is to be trusted: it can come from a Custom dataset or a metaskill's `@mechanic`
     * comment.
     */
    html: boolean;
}

/**
 * The hover at the offset of a text of a file type, with the Nodes in use; none on a file type
 * with no Schema. On the name of a key of the Schema, its element; else on a Mechanic, the
 * Mechanic; else on an attribute, the attribute. Anywhere else, or on a key the Schema does not
 * know, the first Node that a Link names, then the links of the Tool hooks on the value, after it
 * or alone over the value. `uri` is the document of the text.
 */
export function hoverAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    nodes: NodesInUse,
    uri?: string
): Hover | undefined {
    if (!fileType?.schema) {
        return undefined;
    }
    const here = whatIsAt(text, offset, fileType, nodes, uri);
    return schemaHover(here) ?? linkHover(here);
}

/** The hover of the key, the Mechanic or the attribute at the offset. */
function schemaHover({ key, mechanic, attribute }: WhatIsAt): Hover | undefined {
    if (key) {
        return key.element && plain(optionHoverText(key.name, key.element));
    }
    if (mechanic) {
        return { contents: [mechanicHoverText(mechanic.mechanic)], html: true };
    }
    return attribute && plain(attributeHoverText(attribute.attribute));
}

/** The hover of the Link at the offset, with the links of the Tool hooks after it. */
function linkHover({ link, toolHooks }: WhatIsAt): Hover | undefined {
    const ofNode = link && nodeHoverText(link.nodes[0]);
    if (!toolHooks) {
        return ofNode === undefined ? undefined : plain(ofNode);
    }
    const links = toolHookHoverText(toolHooks.links);
    return ofNode === undefined
        ? { contents: [links], range: { start: toolHooks.start, end: toolHooks.end }, html: false }
        : { contents: [ofNode, links], html: false };
}

/** A hover of this Markdown alone, over the word at the offset. */
function plain(markdown: string): Hover {
    return { contents: [markdown], html: false };
}
