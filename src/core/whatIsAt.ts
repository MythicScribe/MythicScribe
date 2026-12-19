/**
 * What is at an offset of a text: the key whose name it is on, the Mechanic or the attribute of a
 * Mechanic line, the Link with the Nodes it names, and the links of the Tool hooks on the value
 * there, each with where it is. The hover (`hoverAt`) and Go to Definition read it; which of them
 * a hover shows is `hoverAt`'s rule.
 */
import type { MythicAttribute, MythicMechanic } from './datasets/ScribeMechanic';
import type { FileTypeInfo } from './fileType';
import { findLinkAt, isLink, type Link, type LinkFileType } from './links';
import { keysOfLines, linesOfKeys, readMechanicLine } from './mechanicLine';
import type { NodeInUse, NodesInUse } from './mythicnodes/nodesInUse';
import type { SchemaElement } from './objectInfos';
import { findElement } from './schemas/schemaElement';
import { rowStart } from './textPlaces';
import { toolHookLinksAt, type ToolHookLinks } from './toolHooks';

/** Where something starts and ends in the text. */
interface TextPlace {
    start: number;
    end: number;
}

/** A key of the Schema whose name the offset is on, and its element, if the Schema has one. */
interface KeyAt extends TextPlace {
    name: string;
    element?: SchemaElement;
}

/** The Mechanic, or any other object of a Mechanic line, whose name the offset is on. */
interface MechanicAt extends TextPlace {
    mechanic: MythicMechanic;
}

/** The attribute of an object of a Mechanic line whose name the offset is on. */
interface AttributeAt extends TextPlace {
    attribute: MythicAttribute;
}

/** A Link, and the Nodes it names. */
interface LinkAt {
    link: Link;
    /**
     * One per file that defines the name, of the first of the Link's kinds that a file defines:
     * never empty.
     */
    nodes: NodeInUse[];
}

/** What is at an offset. Each part is read the first time it is asked for, once. */
export interface WhatIsAt {
    /** The key whose name the offset is on: on a file type with a Schema only. */
    readonly key: KeyAt | undefined;
    /**
     * The object of a Mechanic line whose name the offset is on, under a key that holds lines,
     * if the Datasets know it: a `skill:Name` only when it is a Lambda Mechanic.
     */
    readonly mechanic: MechanicAt | undefined;
    /** The attribute whose name the offset is on, under a key that holds lines, if known. */
    readonly attribute: AttributeAt | undefined;
    /**
     * The Link at the offset, if a file defines one of the Nodes it names. A Built-in name that no
     * file defines is no Link (`isLink`).
     */
    readonly link: LinkAt | undefined;
    /** The links of the shown Tool hooks of form `hover` that match the value at the offset. */
    readonly toolHooks: ToolHookLinks | undefined;
}

/** A file of MythicMobs with no file type: no key holds lines. */
const noFileType: LinkFileType = { key: '', lineKeys: (lines) => keysOfLines(undefined, lines) };

/**
 * What is at the offset of a text of a file type (none for a MythicMobs file that has none), with
 * the Nodes in use: those that a Link names, the Lambda Mechanics, what a Schema takes from them.
 * `uri` is the document of the text: a Schema reads what it takes from where it is asked there.
 */
export function whatIsAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    nodes: NodesInUse,
    uri?: string
): WhatIsAt {
    const type = fileType ?? noFileType;
    const key = once(() => keyAt(text, offset, fileType, nodes, uri));
    const line = once(() => readMechanicLine(text, offset, linesOfKeys(fileType), nodes));
    const mechanic = once((): MechanicAt | undefined => {
        const here = line();
        const object = here?.lines && here.on === 'object' ? here.object : undefined;
        // A plain `skill:Name` calls a metaskill: what `skill` is, is no help there.
        return object?.mechanic && (object.lambda || !object.metaskill)
            ? { mechanic: object.mechanic, start: object.start, end: object.end }
            : undefined;
    });
    const attribute = once((): AttributeAt | undefined => {
        const here = line();
        const written = here?.lines && here.on === 'attribute' ? here.attribute : undefined;
        return written?.attribute
            ? { attribute: written.attribute, start: written.start, end: written.end }
            : undefined;
    });
    const link = once(() => linkAt(text, offset, type, nodes));
    const toolHooks = once(() => toolHookLinksAt(text, offset, type, nodes, uri));
    return {
        get key() {
            return key();
        },
        get mechanic() {
            return mechanic();
        },
        get attribute() {
            return attribute();
        },
        get link() {
            return link();
        },
        get toolHooks() {
            return toolHooks();
        },
    };
}

/** The key of the Schema of the file type whose name the offset is on, on the row of the offset. */
function keyAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    nodes: NodesInUse,
    uri: string | undefined
): KeyAt | undefined {
    if (!fileType?.schema) {
        return undefined;
    }
    const row = rowStart(text, offset);
    const column = offset - row;
    const key = findElement(text, rowIndex(text, row), fileType.schema, { uri, nodes })?.key;
    return key && column >= key.start && column < key.end
        ? { name: key.name, element: key.element, start: row + key.start, end: row + key.end }
        : undefined;
}

/** The Link at the offset, and the Nodes of the first of its kinds that a file defines. */
function linkAt(
    text: string,
    offset: number,
    type: LinkFileType,
    nodes: NodesInUse
): LinkAt | undefined {
    const found = findLinkAt(text, offset, type, nodes);
    if (!found || !isLink(found, (kind, name) => nodes.getNode(kind, name) !== undefined)) {
        return undefined;
    }
    const named = found.nodeKinds
        .map((kind) => nodes.getNodes(kind, found.name))
        .find((defined) => defined.length > 0);
    return named && { link: found, nodes: named };
}

/** The index of the row that starts at the offset. */
function rowIndex(text: string, start: number): number {
    let row = 0;
    for (let i = text.indexOf('\n'); i !== -1 && i < start; i = text.indexOf('\n', i + 1)) {
        row++;
    }
    return row;
}

/** A read that runs the first time it is asked for, and gives the same thing after. */
function once<T>(read: () => T): () => T {
    let result: { value: T } | undefined;
    return () => (result ??= { value: read() }).value;
}
