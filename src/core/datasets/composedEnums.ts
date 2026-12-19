/**
 * The Composed Enums: Enums whose values the extension gathers from the user's files and the
 * other Datasets. The `parts` of an Enum say what it is made of; this module knows how to read
 * each of the five sources of a part. An Enum with `values` too holds them after its parts. See
 * "Composed Enum" in `GLOSSARY.md`.
 */
import type { NodeKind } from '@core/fileType';
import { type NodeInUse, type NodesInUse, noNodesInUse } from '@core/mythicnodes/nodesInUse';

import { getListedValues } from './attributeValues';
import { valuesInVersion } from './enumSources';
import {
    AbstractScribeEnum,
    attributesOfValues,
    type ComposedEnumSources,
    FormatEnum,
    type ScribeEnumHandlerImpl,
} from './ScribeEnum';
import type { Attribute } from './types/Attribute';
import type { ComposedEnumPart, Enum, EnumDatasetValue, NodesPart, NodesWhere } from './types/Enum';

/**
 * What `read` gives, with the item on the path while it reads; `onLoop` if the item is already
 * on it. The guard of the walks through the `enum` parts, so that Enums that name each other end.
 */
function unlessOnPath<Item, Result>(
    path: Set<Item>,
    item: Item,
    onLoop: Result,
    read: () => Result
): Result {
    if (path.has(item)) {
        return onLoop;
    }
    path.add(item);
    try {
        return read();
    } finally {
        path.delete(item);
    }
}

/**
 * A part of the code's own, which no Dataset writes: the `values` that an Enum lists beside its
 * `parts`, or those of another Dataset at its name, each with its description.
 */
interface ListedPart {
    source: 'listed';
    values: Map<string, EnumDatasetValue>;
    prefix?: undefined;
}

/** A part of a Composed Enum: one that a Dataset writes, or the values that one lists. */
type Part = ComposedEnumPart | ListedPart;

/** The Composed Enums whose values are being gathered: one that names itself gives no more. */
const gathering = new Set<ComposedScribeEnum>();

class ComposedScribeEnum extends AbstractScribeEnum {
    constructor(
        identifier: string,
        readonly parts: Part[],
        readonly handler: ScribeEnumHandlerImpl
    ) {
        super(identifier);
    }

    /**
     * Its values now, with the Nodes in use: they change as the files do. A later part wins over an
     * earlier one.
     */
    override getDataset(
        nodes: NodesInUse,
        opensColourPicker = true
    ): Map<string, EnumDatasetValue> {
        return unlessOnPath(gathering, this, new Map<string, EnumDatasetValue>(), () => {
            const values = new Map<string, EnumDatasetValue>();
            for (const part of this.parts) {
                const given = valuesOf(part, this.handler, nodes, opensColourPicker);
                for (const [value, about] of given) {
                    values.set((part.prefix ?? '') + value, about);
                }
            }
            return values;
        });
    }

    /**
     * Adds the values that an Enum of its name lists, as `addEnum` does: they join it as a part
     * after the parts it has, so they win over the values they share.
     */
    override expandDataset(values: Map<string, EnumDatasetValue>): void {
        this.parts.push({ source: 'listed', values });
    }

    /**
     * Those of its values that its Datasets list, where no later part of the Datasets has replaced
     * them: no other part has values with Attributes. A Mechanic takes them once, as it is built, so
     * they do not hang on the Nodes that the files define. A part of a colour Enum opens no colour
     * picker here.
     */
    override getAttributes(): Attribute[] {
        const listed = new Set(
            this.parts.flatMap((part) =>
                part.source === 'listed' ? [...part.values.values()] : []
            )
        );
        if (listed.size === 0) {
            return [];
        }
        return attributesOfValues(
            [...this.getDataset(noNodesInUse, false).values()].filter((value) => listed.has(value))
        );
    }
}

/**
 * Adds the parts of an Enum to the Enum of its name, after the parts and the values it has, or as a
 * new one: with parts, an Enum is a Composed Enum. It throws for one that opens the colour picker.
 */
function addParts(handler: ScribeEnumHandlerImpl, name: string, parts: ComposedEnumPart[]): void {
    const identifier = name.toLowerCase();
    const existing = handler.getEnum(identifier);
    if (existing instanceof ComposedScribeEnum) {
        existing.parts.push(...parts);
        return;
    }
    if (existing instanceof FormatEnum) {
        throw new Error(`The Enum ${name} opens the colour picker, and takes no parts`);
    }
    // An Enum that is not composed holds no Node.
    const listed: Part[] = existing
        ? [{ source: 'listed', values: existing.getDataset(noNodesInUse) }]
        : [];
    handler.enums.set(
        identifier,
        new ComposedScribeEnum(identifier, [...listed, ...parts], handler)
    );
}

/**
 * Adds the Enum of a Dataset to the Enums: its parts, then its values in the Minecraft version, so
 * that the values win, each after what an Enum of the name has already; its `icon`, if any, in place
 * of the one it had.
 */
export function addEnumDataset(
    handler: ScribeEnumHandlerImpl,
    name: string,
    { parts, values, icon }: Enum,
    minecraftVersion?: string
): void {
    if (parts) {
        addParts(handler, name, parts);
    }
    if (values || !parts) {
        handler.addEnum(name, valuesInVersion(values, minecraftVersion));
    }
    if (icon) {
        handler.setIcon(name, icon);
    }
}

/**
 * The values that a part gives with the Nodes in use, before its prefix: see
 * {@link AbstractScribeEnum.getDataset}.
 */
function valuesOf(
    part: Part,
    handler: ScribeEnumHandlerImpl,
    nodes: NodesInUse,
    opensColourPicker = true
): Map<string, EnumDatasetValue> {
    switch (part.source) {
        case 'nodes':
            return nodesOf(part.fileType, part.where, nodes, handler.sources);
        case 'enum':
            return handler.getEnum(part.enum)?.getDataset(nodes, opensColourPicker) ?? new Map();
        case 'objects':
            return mechanicNamesOf(part.objectType, nodes, handler.sources);
        case 'options':
            return optionsOf(part.schema, handler.sources);
        case 'values':
            return new Map(
                getListedValues({ values: part.values }).map((value) => [
                    value,
                    { description: '' },
                ])
            );
        case 'listed':
            return part.values;
        default:
            return new Map();
    }
}

/** The Nodes in use of a File type, each by its name, those with the option's value if asked. */
function nodesOf(
    fileType: string,
    where: NodesWhere | undefined,
    nodes: NodesInUse,
    sources: ComposedEnumSources
): Map<string, EnumDatasetValue> {
    const values = new Map<string, EnumDatasetValue>();
    if (!sources.isNodeKind(fileType)) {
        return values;
    }
    for (const [name, node] of nodes.namedNodesOf(fileType)) {
        if (!where || meets(node, where, nodes)) {
            values.set(name, { description: node.description.text || '' });
        }
    }
    return values;
}

/** Whether a Node, or the nearest of its templates that sets the option, has its value. */
function meets(node: NodeInUse, where: NodesWhere, nodes: NodesInUse): boolean {
    const value = node.templatedOption(where.option, nodes);
    return value !== undefined && value.toLowerCase() === String(where.value).toLowerCase();
}

/**
 * Every name of every Mechanic of the Object type, the Lambda Mechanics in use included: none when
 * no registry is of it.
 */
function mechanicNamesOf(
    objectType: string,
    nodes: NodesInUse,
    sources: ComposedEnumSources
): Map<string, EnumDatasetValue> {
    const values = new Map<string, EnumDatasetValue>();
    for (const mechanic of sources.mechanicsOf(objectType, nodes)) {
        for (const name of mechanic.name) {
            values.set(name, { description: mechanic.description ?? undefined });
        }
    }
    return values;
}

/** The top-level options of a Schema. An Alias is not one: only its option is. */
function optionsOf(schema: string, sources: ComposedEnumSources): Map<string, EnumDatasetValue> {
    const values = new Map<string, EnumDatasetValue>();
    for (const [key, option] of Object.entries(sources.schema(schema))) {
        if (!option.aliasOf) {
            values.set(key, { description: option.description });
        }
    }
    return values;
}

// --- What the Links and the Nodes need of them ---

/** A kind of Node that an Enum draws from, with what comes before each name. */
export interface NodeSource {
    kind: NodeKind;
    prefix: string;
}

/** A kind of Node that an Enum draws from, and the option its Nodes need, if any. */
interface DrawnKind extends NodeSource {
    /** The `where` of its `nodes` part: none when the part holds every Node of the kind. */
    where: NodesWhere | undefined;
}

/**
 * The kinds of Node that an Enum of these Enums draws from, in the order of its parts: those
 * of its `nodes` parts, and those of the Enums its `enum` parts name, each after the prefixes on
 * the way. An Enum that is not composed, and a name that no Enum has, draw from nothing. An Enum
 * is read after each prefix that a path brings it, so one named twice draws after both; but once
 * only after the same prefix, which would draw the same again, so that Enums that each name the
 * next twice cost one reading each. A path stops at an Enum that is already on it, so Enums that
 * name each other end.
 */
function drawnKindsOf(enums: ScribeEnumHandlerImpl, identifier: string): DrawnKind[] {
    const drawn: DrawnKind[] = [];
    const read = new Set<string>();
    const onPath = new Set<string>();
    const visit = (name: string, prefix: string) => {
        const key = name.toLowerCase();
        const found = enums.getEnum(key);
        const afterPrefix = `${key}\n${prefix}`;
        if (!(found instanceof ComposedScribeEnum) || read.has(afterPrefix)) {
            return;
        }
        unlessOnPath(onPath, key, undefined, () => {
            read.add(afterPrefix);
            for (const part of found.parts) {
                const before = prefix + (part.prefix ?? '');
                if (part.source === 'nodes' && enums.sources.isNodeKind(part.fileType)) {
                    drawn.push({ kind: part.fileType, prefix: before, where: part.where });
                } else if (part.source === 'enum') {
                    visit(part.enum, before);
                }
            }
        });
    };
    visit(identifier, '');
    return drawn;
}

/**
 * The kinds of Node whose names an Enum of these Enums holds, each with its prefix, in the order of
 * its parts (see {@link drawnKindsOf}).
 */
export function nodeSourcesOf(enums: ScribeEnumHandlerImpl, identifier: string): NodeSource[] {
    const sources: NodeSource[] = [];
    for (const { kind, prefix } of drawnKindsOf(enums, identifier)) {
        if (!sources.some((source) => source.kind === kind && source.prefix === prefix)) {
            sources.push({ kind, prefix });
        }
    }
    return sources;
}

/** Whether an Enum of these Enums draws from Nodes of any kind. No name is no Enum. */
export function drawsFromNodes(
    enums: ScribeEnumHandlerImpl,
    identifier: string | undefined
): boolean {
    return !!identifier && drawnKindsOf(enums, identifier).length > 0;
}

/**
 * Whether an Enum of these Enums holds every Node of the kind, with nothing before its name:
 * `metaskill` holds every metaskill, `spell` only those with `Spell: true`.
 */
export function drawsFromEveryNodeOf(
    enums: ScribeEnumHandlerImpl,
    identifier: string,
    kind: NodeKind
): boolean {
    return drawnKindsOf(enums, identifier).some(
        (drawn) => drawn.kind === kind && drawn.prefix === '' && !drawn.where
    );
}

/** Each `nodes` part of these Composed Enums, with the name of its Enum. */
function nodesParts(enums: ScribeEnumHandlerImpl): { enumName: string; part: NodesPart }[] {
    return [...enums.enums.values()].flatMap((found) =>
        found instanceof ComposedScribeEnum
            ? found.parts.flatMap((part) =>
                  part.source === 'nodes' ? [{ enumName: found.identifier, part }] : []
              )
            : []
    );
}

/**
 * The top-level options that these Composed Enums ask of a Node of a kind (`where`), which reading
 * a file keeps: `Spell` of a metaskill, `Type` of an item.
 */
export function optionsAskedOf(enums: ScribeEnumHandlerImpl, kind: NodeKind): string[] {
    return [
        ...new Set(
            nodesParts(enums)
                .filter(({ part }) => part.fileType === kind && part.where)
                .map(({ part }) => part.where!.option)
        ),
    ];
}

/**
 * Whether the Composed Enum of the name, of these, holds the Node, after any prefix: by one of its
 * `nodes` parts, or by one of the Enums its `enum` parts name (see {@link drawnKindsOf}), as
 * {@link nodeSourcesOf} reads them.
 */
export function composedEnumHolds(
    enums: ScribeEnumHandlerImpl,
    enumName: string,
    node: NodeInUse,
    nodes: NodesInUse
): boolean {
    return drawnKindsOf(enums, enumName).some(
        ({ kind, where }) => kind === node.type && (!where || meets(node, where, nodes))
    );
}

/** Whether a `nodes` part holds the Node: one of its File type, with the option it asks for. */
function partHoldsNode(part: NodesPart, node: NodeInUse, nodes: NodesInUse): boolean {
    return part.fileType === node.type && (!part.where || meets(node, part.where, nodes));
}

/**
 * Whether the Composed Enum of the name, of these, holds the word, its prefix and all, with the Nodes that
 * `nodes` finds: a Node by its name as `nodes` looks it up, any other value whatever its capital
 * letters.
 * Undefined when no Composed Enum has the name. Only the parts that the word can be in are
 * read, and a Node is looked up by its name, so asking it of each word of a file costs no more
 * as the files hold more Nodes.
 */
export function composedEnumHoldsWord(
    enums: ScribeEnumHandlerImpl,
    identifier: string,
    word: string,
    nodes: NodesInUse
): boolean | undefined {
    const found = enums.getEnum(identifier);
    return found instanceof ComposedScribeEnum
        ? holdsWord(found, word, nodes, new Set())
        : undefined;
}

/**
 * Whether the Composed Enum holds the word. Each Composed Enum is asked of each word once
 * (`asked` keeps the pairs): asked again, it says no, as it is either still being asked, as an
 * Enum that names itself is, or has said no. As a prefix shortens the word, the asking ends.
 */
function holdsWord(
    composed: ComposedScribeEnum,
    word: string,
    nodes: NodesInUse,
    asked: Set<string>
): boolean {
    const pair = `${composed.identifier}\n${word}`;
    if (asked.has(pair)) {
        return false;
    }
    asked.add(pair);
    return composed.parts.some((part) => {
        const prefix = part.prefix ?? '';
        if (!word.startsWith(prefix)) {
            return false;
        }
        const value = word.substring(prefix.length);
        if (part.source === 'nodes') {
            const node = composed.handler.sources.isNodeKind(part.fileType)
                ? nodes.getNode(part.fileType, value)
                : undefined;
            return !!node && partHoldsNode(part, node, nodes);
        }
        if (part.source === 'enum') {
            const other = composed.handler.getEnum(part.enum);
            return other instanceof ComposedScribeEnum
                ? holdsWord(other, value, nodes, asked)
                : !!other?.has(value, nodes, true);
        }
        return holdsInAnyCase(valuesOf(part, composed.handler, nodes), value);
    });
}

/** Whether the values hold the word, whatever its capital letters. */
function holdsInAnyCase(values: Map<string, EnumDatasetValue>, word: string): boolean {
    const lower = word.toLowerCase();
    return values.has(word) || [...values.keys()].some((value) => value.toLowerCase() === lower);
}
