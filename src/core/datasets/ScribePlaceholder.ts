import {
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
    MarkupKind,
} from 'vscode-languageserver-types';

import { retriggerCompletionsCommand } from '../completionCommands';
import type { NodesInUse } from '../mythicnodes/nodesInUse';
import { getSettings } from '../settings';
import { generateNumbersInRange } from '../utils/schemautils';
import { drawsFromNodes } from './composedEnums';
import type { MythicAttribute } from './ScribeMechanic';
import type { ScribeEnumHandlerImpl } from './ScribeEnum';
import { type BuiltInDatasets } from './publishedDatasets';
import { MetaKeyword, PlaceholderDataset } from './types/Placeholder';

/**
 * `text` without its attributes: each `{...}` group, from a `{` to the next `}`, so the text
 * between two groups stays, as in `indexof{value=a}.formatted.remove{value=b}`. A `{` with no
 * `}` after it stays.
 */
function withoutAttributes(text: string): string {
    let result = '';
    let start = 0;
    let open = text.indexOf('{');
    while (open !== -1) {
        const close = text.indexOf('}', open + 1);
        if (close === -1) {
            break;
        }
        result += text.slice(start, open);
        start = close + 1;
        open = text.indexOf('{', start);
    }
    return result + text.slice(start);
}

class PlaceholderSegment {
    public identifier: string;
    public attributes: { name: string; value: string }[] = [];
    constructor(identifier: string) {
        if (identifier.indexOf('{') !== -1 || identifier.indexOf('}') !== -1) {
            const attributeSubstring = identifier.substring(
                identifier.indexOf('{') + 1,
                identifier.lastIndexOf('}')
            );
            const attributePairs = attributeSubstring.split(';');
            attributePairs.forEach((pair) => {
                const [key, value] = pair.split('=');
                if (key && value) {
                    this.attributes.push({ name: key.trim(), value: value.trim() });
                }
            });
            identifier = withoutAttributes(identifier);
        }
        this.identifier = identifier.toLowerCase();
    }
    /** What it can be written as, with the Nodes in use, which the values of a case can name. */
    get(_inUse: NodesInUse): string[] {
        if (this.attributes.length === 0) {
            return [this.identifier];
        }
        return [this.identifier, this.identifier + this.getAttributesString()];
    }
    getAttributesString(): string {
        return this.attributes.length > 0
            ? `{${this.attributes.map((attr) => `${attr.name}=${attr.value}`).join(';')}}`
            : '';
    }
    toString(): string {
        return this.identifier;
    }
}

class ScriptedPlaceholderSegment extends PlaceholderSegment {
    constructor(
        identifier: string,
        get: (inUse: NodesInUse) => string[],
        isOwnValue?: (value: string) => boolean
    ) {
        super('[' + identifier.toLowerCase() + ']');
        this.get = get;
        if (isOwnValue) {
            this.isOwnValue = isOwnValue;
        }
    }

    /** Whether a written segment is one of its values, with the Nodes in use. */
    isOwnValue(value: string, inUse: NodesInUse): boolean {
        return this.get(inUse).includes(value);
    }
}

/** The scripted segments of a set of placeholders, such as `[Integer]`, by their identifiers. */
type ScriptedSegments = Map<string, ScriptedPlaceholderSegment>;

/** Builds a scripted segment, such as `[Integer]`, and registers it so placeholders can use it. */
function addScriptedSegment(
    segments: ScriptedSegments,
    identifier: string,
    get: (inUse: NodesInUse) => string[],
    isOwnValue?: (value: string) => boolean
): void {
    const segment = new ScriptedPlaceholderSegment(identifier, get, isOwnValue);
    segments.set(segment.identifier.toLowerCase(), segment);
}

class Placeholder {
    public args: PlaceholderSegment[] = [];
    public attributes: MythicAttribute[] = [];

    constructor(segments: ScriptedSegments, ...args: string[]) {
        args.forEach((arg) => {
            const segment = segments.get(arg.toLowerCase());
            if (segment) {
                this.args.push(segment);
            } else {
                this.args.push(new PlaceholderSegment(arg));
            }
        });
    }

    getPlaceholderNodes(): PlaceholderNode[] {
        return this.args.map((arg, index) => {
            const node = new PlaceholderNode(arg);
            if (index === this.args.length - 1) {
                node.isEnd = true;
            }
            return node;
        });
    }
}

export class PlaceholderNode {
    public value: PlaceholderSegment;
    public returnType?: string;
    /** What a whole placeholder or Meta keyword that ends here returns. */
    public description?: string;
    public attributes: MythicAttribute[] = [];
    public readonly children = new Map<string, PlaceholderNode>();
    constructor(value: PlaceholderSegment, returnType?: string) {
        this.value = value;
        this.returnType = returnType;
    }
    public isEnd: boolean = false;

    /** What a case is called, without its brackets: `stat` of `[Stat]`, the name of an Enum. */
    get caseName(): string | undefined {
        return this.value instanceof ScriptedPlaceholderSegment
            ? this.value.identifier.slice(1, -1)
            : undefined;
    }

    toString(): string {
        return this.value.toString();
    }

    /**
     * Adds the nodes, each below the one before it. A node of a segment that is there already goes
     * on from that one, which becomes the end of a placeholder when the new node is one, so that
     * the order of the Placeholders does not matter: `caster.item` can come after
     * `caster.item.amount`. One that is an end already keeps what it returns.
     */
    addNodes(nodes: PlaceholderNode[]) {
        const headNode = nodes.shift();
        if (headNode) {
            const headNodeHash = headNode.toString();
            const existingNode = this.children.get(headNodeHash);
            if (existingNode) {
                if (headNode.isEnd && !existingNode.isEnd) {
                    existingNode.isEnd = true;
                    existingNode.returnType = headNode.returnType;
                    existingNode.description = headNode.description;
                }
                existingNode.addNodes(nodes);
            } else {
                this.children.set(headNodeHash, headNode);
                headNode.addNodes(nodes);
            }
        }
    }

    mergeNode(node: PlaceholderNode) {
        node.children.forEach((child) => {
            const existingChild = this.children.get(child.toString());
            if (existingChild) {
                existingChild.mergeNode(child);
            } else {
                this.children.set(child.toString(), child);
            }
        });
    }

    getChild(key: string): PlaceholderNode | undefined {
        return this.children.get(key);
    }

    /** The completions of its children, with the Nodes in use, which a case can name. */
    generateCompletions(inUse: NodesInUse): CompletionItem[] {
        const completions: CompletionItem[] = [];

        this.children.forEach((child) => {
            child.value.get(inUse).forEach((value) => {
                if (child.children.size > 0) {
                    if (child.isEnd) {
                        completions.push(child.newCompletion(value + '>'));
                    }
                    completions.push({
                        ...child.newCompletion(value),
                        insertText: value + '.',
                        insertTextFormat: InsertTextFormat.Snippet,
                        command: retriggerCompletionsCommand,
                    });
                } else {
                    completions.push({
                        ...child.newCompletion(value),
                        insertText: value + '>',
                        insertTextFormat: InsertTextFormat.Snippet,
                    });
                }
            });
        });

        return completions;
    }

    private newCompletion(label: string): CompletionItem {
        const completion: CompletionItem = {
            label,
            kind: CompletionItemKind.Field,
            detail: this.returnType,
        };
        if (this.description) {
            completion.documentation = { kind: MarkupKind.Markdown, value: this.description };
        }
        return completion;
    }
}

function parsePlaceholder(segments: ScriptedSegments, placeholder: string): Placeholder {
    const args = placeholder.split('.');
    return new Placeholder(segments, ...args);
}

/** The child of a node that a written segment is, if it is one. */
type FindChild = (node: PlaceholderNode, segment: string) => PlaceholderNode | undefined;

/** Whether a node is a case that holds a written segment now, with the Nodes in use. */
function holdsNow({ value }: PlaceholderNode, segment: string, inUse: NodesInUse): boolean {
    return value instanceof ScriptedPlaceholderSegment && value.isOwnValue(segment, inUse);
}

/** The child written out, else a case that holds the segment now, with the Nodes in use. */
function childThatHolds(
    node: PlaceholderNode,
    segment: string,
    inUse: NodesInUse
): PlaceholderNode | undefined {
    return (
        node.children.get(segment) ??
        [...node.children.values()].find((child) => holdsNow(child, segment, inUse))
    );
}

/**
 * As {@link childThatHolds}, whatever Nodes were read: a case whose Enum draws from Nodes takes any
 * segment that can be the name of one and that no other child takes.
 */
function childThatCanName(
    node: PlaceholderNode,
    segment: string,
    canBeNodeName: (segment: string) => boolean,
    inUse: NodesInUse,
    enums: ScribeEnumHandlerImpl
): PlaceholderNode | undefined {
    const children = [...node.children.values()];
    return (
        node.children.get(segment) ??
        children.find(
            (child) => !drawsFromNodes(enums, child.caseName) && holdsNow(child, segment, inUse)
        ) ??
        (canBeNodeName(segment)
            ? children.find((child) => drawsFromNodes(enums, child.caseName))
            : undefined)
    );
}

/** The place of a segment of a written placeholder: from its first character to its `.` or end. */
interface WrittenSegment {
    start: number;
    end: number;
}

/**
 * The segments of a written placeholder: the text between its `.`s outside argument groups. A
 * group runs from a `{` to the next `}`, or to the end of the text while it is being written.
 */
function writtenSegments(text: string): WrittenSegment[] {
    const segments: WrittenSegment[] = [];
    let start = 0;
    let inGroup = false;
    for (let at = 0; at < text.length; at++) {
        const char = text[at];
        if (char === '{') {
            inGroup = true;
        } else if (char === '}') {
            inGroup = false;
        } else if (char === '.' && !inGroup) {
            segments.push({ start, end: at });
            start = at + 1;
        }
    }
    segments.push({ start, end: text.length });
    return segments;
}

/** The segment that is being written at a column of a row, with its place in the row. */
interface SegmentBeingWritten extends WrittenSegment {
    /** The segments before it as written, with the `.` between them: none for the first. */
    before?: string;
}

/**
 * The segment that is being written at a column of a row, up to the end of the word at the column:
 * none outside a placeholder or in an argument group.
 */
export function segmentBeingWritten(row: string, column: number): SegmentBeingWritten | undefined {
    const open = row.slice(0, column).lastIndexOf('<') + 1;
    const written = row.slice(open, column);
    if (open === 0 || written.includes('>')) {
        return undefined;
    }
    const { start } = writtenSegments(written).pop()!;
    const typed = written.slice(start);
    if (typed.lastIndexOf('{') > typed.lastIndexOf('}')) {
        return undefined;
    }
    return {
        start: open + start,
        end: column + /^[\w:]*/.exec(row.slice(column))![0].length,
        ...(start > 0 && { before: written.slice(0, start - 1) }),
    };
}

/** A known segment of a written placeholder, with its place in the text. */
export interface PlaceholderSegmentAt {
    node: PlaceholderNode;
    /** The segment as written, without its argument groups. */
    name: string;
    /** The place of the segment as written, its argument groups included. */
    start: number;
    end: number;
}

/** The segments of a written placeholder up to the first that is no child of the one before it. */
function knownSegments(
    root: PlaceholderNode,
    text: string,
    findChild: FindChild
): { segments: PlaceholderSegmentAt[]; parsed: boolean } {
    const segments: PlaceholderSegmentAt[] = [];
    let currentNode = root;
    for (const { start, end } of writtenSegments(text)) {
        const name = withoutAttributes(text.slice(start, end));
        const node = findChild(currentNode, name);
        if (!node) {
            return { segments, parsed: false };
        }
        segments.push({ node, name, start, end });
        currentNode = node;
    }
    return { segments, parsed: true };
}

interface MetaKeywordData {
    input: string;
    nodes: PlaceholderNode[];
    output: string;
}

/**
 * The placeholders of a set of Datasets, as a tree of their segments, with each Meta keyword after
 * the placeholders and keywords of its type, and the scripted segments, such as `[Integer]` and one
 * for each Enum of the set, whose values a case takes.
 */
export class Placeholders {
    private readonly root = new PlaceholderNode(new PlaceholderSegment('root'));
    private readonly segments: ScriptedSegments = new Map();
    private readonly metaKeywords: MetaKeywordData[] = [];

    /** `placeholders`: the Placeholder Datasets, merged into one. */
    constructor(
        private readonly enums: ScribeEnumHandlerImpl,
        placeholders: PlaceholderDataset = {},
        metaKeywords: MetaKeyword[] = []
    ) {
        this.addScriptedSegments();
        this.addPlaceholders(placeholders);
        this.addMetaKeywords(metaKeywords);
    }

    /**
     * Each segment of a written placeholder, the text between `<` and `>` such as
     * `caster.stat.Name`, with its node and place, up to the first that is not known; `parsed` says
     * whether every segment is known. A name of a Node is known once a file that defines it is
     * read: one of the Nodes in use.
     */
    parseWritten(
        text: string,
        inUse: NodesInUse
    ): {
        segments: PlaceholderSegmentAt[];
        parsed: boolean;
    } {
        return knownSegments(this.root, text, (node, segment) =>
            childThatHolds(node, segment, inUse)
        );
    }

    /**
     * The segments of a written placeholder that name a Node, whether or not a file defines it:
     * each whose case is an Enum of Nodes and that `canBeNodeName` takes. Such a segment names one
     * only where a known segment follows it, or where a placeholder can end. So
     * `<caster.stat.Name.round>`, with a Meta keyword, names a stat, while `<mythicitem.Name>` is
     * unfinished and names no item, whatever unknown segment follows. MythicMobs reads the first
     * segment that no placeholder goes on with as a Meta keyword.
     */
    nodeNamesIn(
        text: string,
        canBeNodeName: (segment: string) => boolean,
        inUse: NodesInUse
    ): PlaceholderSegmentAt[] {
        const { segments } = knownSegments(this.root, text, (node, segment) =>
            childThatCanName(node, segment, canBeNodeName, inUse, this.enums)
        );
        const lastKnown = segments.at(-1);
        return segments.filter(
            (segment) =>
                drawsFromNodes(this.enums, segment.node.caseName) &&
                (segment !== lastKnown || segment.node.isEnd)
        );
    }

    /**
     * What completes at a column of a row inside a placeholder being written, with the Nodes in
     * use: after its `<`, the first segments; after a `.`, the segments that follow the one before
     * it, when every segment before it is known. None outside a placeholder or in an argument
     * group.
     */
    completionsAt(row: string, column: number, inUse: NodesInUse): CompletionItem[] | undefined {
        const segment = segmentBeingWritten(row, column);
        if (!segment) {
            return undefined;
        }
        if (segment.before === undefined) {
            return this.root.generateCompletions(inUse);
        }
        const read = this.parseWritten(segment.before, inUse);
        return read.parsed
            ? read.segments[read.segments.length - 1].node.generateCompletions(inUse)
            : undefined;
    }

    /** A placeholder's nodes, each below the one before it, its scripted segments known. */
    private nodesOf(placeholder: string): PlaceholderNode[] {
        return parsePlaceholder(this.segments, placeholder).getPlaceholderNodes();
    }

    private addScriptedSegments(): void {
        const add = (
            identifier: string,
            get: (inUse: NodesInUse) => string[],
            isOwnValue?: (value: string) => boolean
        ) => addScriptedSegment(this.segments, identifier, get, isOwnValue);
        // Generate scripted placeholder segments from enums
        this.enums.enums.forEach((enumNode) => {
            add(enumNode.identifier, (inUse) => [...enumNode.getDataset(inUse).keys()]);
        });
        // Generate scripted placeholder segments for common types
        add(
            'Integer',
            () => generateNumbersInRange(0, 10, 1).map((num) => num.toString()),
            (value) => !Number.isNaN(Number.parseInt(value))
        );
        add(
            'Float',
            () => generateNumbersInRange(0, 10, 0.5, true).map((num) => num.toString()),
            (value) => !Number.isNaN(Number.parseFloat(value))
        );
        add(
            'Double',
            () => generateNumbersInRange(0, 10, 0.5, true).map((num) => num.toString()),
            (value) => !Number.isNaN(Number.parseFloat(value))
        );
        add(
            'IntegerRange',
            () => ['1to2', '-1to2', '-2to-1'],
            (value) => /^-?\d+to-?\d+$/.test(value)
        );
        add(
            'FloatRange',
            () => ['1.0to2.0', '-1.0to2.0', '-2.0to-1.0'],
            (value) => /^-?\d+(\.\d+)?to-?\d+(\.\d+)?$/.test(value)
        );
        add(
            'Map',
            () => ['key1=value1', 'key2=value2', 'key1=value1;key2=value2'],
            (value) => /^[^;=]+=/.test(value)
        );
        add(
            'List',
            () => ['value1', 'value1,value2', 'value1,value2,value3'],
            (value) => /^[^,]+(,[^,]+)*$/.test(value)
        );
        add(
            'Set',
            () => ['value1', 'value1,value2', 'value1,value2,value3'],
            (value) => /^[^,]+(,[^,]+)*$/.test(value)
        );
        add(
            'Vector',
            () => ['1,2,3', '1.0,2.0,3.0'],
            (value) => /^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(value)
        );

        ['VariableName', 'Text', 'Value', 'Key', 'Namespace'].forEach((name) => {
            add(
                name,
                () => [],
                () => true
            );
        });
    }

    /** Adds the placeholders of the Placeholder Datasets, merged into one. */
    private addPlaceholders(placeholderDataset: PlaceholderDataset): void {
        for (const [name, value] of Object.entries(placeholderDataset)) {
            for (const written of [name, ...value.aliases]) {
                const placeholderNodes = this.nodesOf(written);
                const lastNode = placeholderNodes[placeholderNodes.length - 1];
                lastNode.returnType = value.returnType;
                lastNode.description = value.description;

                this.root.addNodes(placeholderNodes);
            }
        }

        // Add the Custom Placeholder placeholder. I wrote that right.
        this.root.addNodes(this.nodesOf('placeholder.[CustomPlaceholder]'));
    }

    /**
     * Adds the Meta keywords of the Meta keyword Dataset, each after the placeholders and keywords
     * of its type. The placeholders are added first.
     */
    private addMetaKeywords(mkDataset: MetaKeyword[]): void {
        const metaKeywords = this.metaKeywords;
        for (const value of mkDataset) {
            const nodes = this.nodesOf(value.keyword);
            const lastNode = nodes[nodes.length - 1];
            lastNode.returnType = value.returnType;
            lastNode.description = value.returnValue;
            metaKeywords.push({
                input: value.originType,
                nodes,
                output: value.returnType,
            });
        }

        const universalNodes = metaKeywords.filter((mk) => mk.input === 'ALL');
        universalNodes.forEach((mk) => {
            metaKeywords.forEach((otherMk) => {
                otherMk.nodes[otherMk.nodes.length - 1].addNodes(Array.from(mk.nodes));
            });
        });

        const polymorphicNodes = metaKeywords.filter((mk) => mk.output === 'ALL');
        polymorphicNodes.forEach((mk) => {
            metaKeywords.forEach((otherMk) => {
                mk.nodes[mk.nodes.length - 1].addNodes(Array.from(otherMk.nodes));
            });
        });

        metaKeywords.forEach((mk) => {
            metaKeywords.forEach((otherMk) => {
                if (mk.input === otherMk.output) {
                    otherMk.nodes[otherMk.nodes.length - 1].addNodes(Array.from(mk.nodes));
                }
            });
        });

        // A variable can hold any type, so every Meta keyword can follow its name.
        variableNameNodes(this.root).forEach((variableName) => {
            metaKeywords.forEach((mk) => {
                variableName.addNodes(Array.from(mk.nodes));
            });
        });

        linkReturnTypesToMetaKeywords(this.root, metaKeywords);
    }
}

/**
 * The `[VariableName]` node of each placeholder `<scope>.var.[VariableName]`, whatever the scope
 * and at any depth, as `caster.furniture.var.[VariableName]`.
 */
function variableNameNodes(root: PlaceholderNode): PlaceholderNode[] {
    const found: PlaceholderNode[] = [];
    const visited = new WeakSet<PlaceholderNode>();

    function visitScopes(node: PlaceholderNode) {
        for (const scope of node.children.values()) {
            if (visited.has(scope)) {
                continue;
            }
            visited.add(scope);
            const variableName = scope.getChild('var')?.getChild('[variablename]');
            if (variableName) {
                found.push(variableName);
            }
            visitScopes(scope);
        }
    }

    visitScopes(root);
    return found;
}

function linkReturnTypesToMetaKeywords(root: PlaceholderNode, metaKeywords: MetaKeywordData[]) {
    const visited = new WeakSet<PlaceholderNode>();

    function stampNode(node: PlaceholderNode) {
        if (visited.has(node)) {
            return;
        }
        visited.add(node);

        if (node.isEnd && node.returnType) {
            metaKeywords
                .filter(
                    (mk) =>
                        mk.input.toLowerCase() === node.returnType?.toLowerCase() ||
                        mk.input === 'ALL'
                )
                .forEach((mk) => {
                    node.addNodes(Array.from(mk.nodes));
                });
        }

        node.children.forEach(stampNode);
    }

    stampNode(root);
}

/**
 * The Placeholder Datasets of the Plugins as one, the Plugins in the order of the list of Plugins
 * and those it lacks last, as the old data merges them: a later Plugin's placeholder of the same
 * name replaces the earlier one's, in its place.
 */
export function mergePlaceholderDatasets(
    datasets: { plugin: string; dataset: PlaceholderDataset }[],
    plugins: string[]
): PlaceholderDataset {
    const order = plugins.map((plugin) => plugin.toLowerCase());
    const rank = (plugin: string) => {
        const index = order.indexOf(plugin.toLowerCase());
        return index === -1 ? order.length : index;
    };
    const sorted = [...datasets].sort((a, b) => rank(a.plugin) - rank(b.plugin));
    return Object.assign({}, ...sorted.map(({ dataset }) => dataset));
}

/** The Placeholder Datasets of Custom datasets and their Meta keywords, read. */
export interface CustomPlaceholders {
    metaKeywords: MetaKeyword[];
    /** Each with its Plugin, as `MythicScribe.enabledPlugins` names it. */
    datasets: { plugin: string; dataset: PlaceholderDataset }[];
}

/**
 * The placeholders of a set of Datasets, built once its Enums are: their names are segments of
 * placeholders. Those of the Plugins that `MythicScribe.enabledPlugins` turns off are
 * left out. The built-in Placeholder Datasets, one per Plugin, are merged by
 * {@link mergePlaceholderDatasets}; then those of the Custom datasets, in the order they come, a
 * later one's Placeholder winning whatever their Plugin. The Custom Placeholders win over the
 * built-in ones, and the Custom Meta keywords over the built-in ones of their keyword, a later one
 * winning.
 */
export function placeholdersOf(
    builtIn: Pick<BuiltInDatasets, 'placeholders' | 'metaKeywords' | 'plugins'>,
    custom: CustomPlaceholders,
    enums: ScribeEnumHandlerImpl
): Placeholders {
    const enabled = ({ plugin }: { plugin: string }) => getSettings().isPluginEnabled(plugin);
    const builtInDatasets = Object.entries(builtIn.placeholders).map(([plugin, dataset]) => ({
        plugin,
        dataset,
    }));
    const merged = mergePlaceholderDatasets(builtInDatasets.filter(enabled), builtIn.plugins);
    const customMerged: PlaceholderDataset = Object.assign(
        {},
        ...custom.datasets.filter(enabled).map(({ dataset }) => dataset)
    );
    return new Placeholders(
        enums,
        withCustomPlaceholders(merged, customMerged),
        withCustomMetaKeywords(builtIn.metaKeywords, custom.metaKeywords)
    );
}

/**
 * The built-in Placeholders with the Custom ones: a Custom Placeholder replaces the built-in one
 * of its name, in its place, and its name is no longer an alias of a built-in one; the others
 * follow. Placeholders are read without case, so names are compared without it.
 */
function withCustomPlaceholders(
    builtIn: PlaceholderDataset,
    custom: PlaceholderDataset
): PlaceholderDataset {
    const customNames = new Set(Object.keys(custom).map((name) => name.toLowerCase()));
    const isCustom = (name: string) => customNames.has(name.toLowerCase());
    const notPlaced = new Map(
        Object.entries(custom).map((entry) => [entry[0].toLowerCase(), entry])
    );
    const merged: PlaceholderDataset = {};
    for (const [name, placeholder] of Object.entries(builtIn)) {
        if (!isCustom(name)) {
            merged[name] = {
                ...placeholder,
                aliases: placeholder.aliases.filter((alias) => !isCustom(alias)),
            };
            continue;
        }
        const replacing = notPlaced.get(name.toLowerCase());
        if (replacing) {
            notPlaced.delete(name.toLowerCase());
            merged[replacing[0]] = replacing[1];
        }
    }
    for (const [name, placeholder] of notPlaced.values()) {
        merged[name] = placeholder;
    }
    return merged;
}

/** The built-in Meta keywords with the Custom ones: one of a built-in keyword replaces it. */
function withCustomMetaKeywords(builtIn: MetaKeyword[], custom: MetaKeyword[]): MetaKeyword[] {
    const byKeyword = new Map<string, MetaKeyword>();
    for (const metaKeyword of [...builtIn, ...custom]) {
        byKeyword.set(metaKeyword.keyword.toLowerCase(), metaKeyword);
    }
    return [...byKeyword.values()];
}
