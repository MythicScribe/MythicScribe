/**
 * The document store: the text of each document and what was read of it, its Nodes, Findings
 * and marks, and the text alone of a document whose file type is out of use. It is the only
 * place that replaces or forgets a document. Drawing, CodeLenses, warnings, the graph and the lists
 * of names read from it, and it gives each read its Lambda Mechanics, as the Nodes in use
 * (`NodesInUse`, ADR 0007). The extension keeps the one it uses, shows its Findings in the
 * Problems panel in `src/common/providers/nodeStoreProvider.ts`, and has it read its documents
 * again when a new set of Datasets is put in use, in `src/common/mythicnodes/utils/NodeEvents.ts`.
 */
import type { Range } from 'vscode-languageserver-types';
import { URI } from 'vscode-uri';
import { type Finding, ShownFinding, shownFindings, type SilencedRows } from '@core/checks';
import type { Check } from '@core/packageData';
import { extendsTarget } from '@core/datasets/ScribeMechanic';
import type { Mechanic } from '@core/datasets/types/Mechanic';
import { isLink, isNamed, kindsInWords } from '@core/links';
import { metaskillCalls, metaskillOf } from '@core/mechanicLine';
import { type NodeKind } from '@core/fileType';
import { getLogger } from '@core/log';
import { getMobVariables } from '@core/schemas/actions/getMobVariables';
import { datasetsInUse } from '@core/datasets/datasetsInUse';
import { optionsAskedOf } from '@core/datasets/composedEnums';

import { MythicNode, NodeLink } from './MythicNode';
import type { NodeInUse, NodesInUse } from './nodesInUse';
import {
    type FileReading,
    lambdaMechanicOf,
    lambdaMechanicsIn,
    markKindOf,
    NodeFileType,
    NodeMark,
    readNodes,
    type RowEdit,
} from './readNodes';

/** A document of Nodes, as the store reads it. */
export interface NodeFile {
    uri: string;
    fileType: NodeFileType;
    text: string;
}

/** A document whose file type is out of use: the store keeps its text alone, to read it again. */
interface KeptDocument {
    uri: string;
    text: string;
}

/** A change of a document's text: the range it replaced, and the text put there. */
export interface TextChange {
    range: Range;
    text: string;
}

/**
 * What the store keeps of a document: the file it read, which a new set of Datasets or a change
 * of a Lambda Mechanic reads again, and what it read of it.
 */
interface StoredDocument extends NodeFile {
    nodes: MythicNode[];
    findings: Finding[];
    marks: NodeMark[];
    /** The rows that line comments cover, and the Checks they silence there. */
    silenced: SilencedRows;
    /** The Findings of its Links and templates: {@link NodeStore.checkLinks}. */
    linkFindings: Finding[];
}

/**
 * Where the store sends the Findings of each document, such as the Problems panel: those of the
 * Checks that are on, each with its level.
 */
export interface FindingsReport {
    /** Shows the Findings of a document, in place of those it showed before. */
    report(uri: string, findings: ShownFinding[]): void;
    /** Takes away the Findings of a document. */
    forget(uri: string): void;
    /** Takes away the Findings of every document. */
    forgetAll(): void;
}

/** A kind of Node and a name. */
interface NodeName {
    type: NodeKind;
    name: string;
}

/** A name of a kind that the Composed Enums in use ask options of (`where`), with those options. */
interface AskedName extends NodeName {
    options: string[];
}

/** The values of the options asked of a name, of the Node that `getNode` finds for it. */
type AskedValues = Map<string, (string | undefined)[]>;

/** A kind of Node and a name, as one key: equal for the names that the Plugin takes for one. */
function nameKey(type: NodeKind, name: string): string {
    return `${type}:${datasetsInUse().fileTypes.lookedUpName(type, name)}`;
}

/** Adds a value to the list of a key. */
function addTo<T>(map: Map<string, T[]>, key: string, value: T): void {
    map.set(key, [...(map.get(key) ?? []), value]);
}

/** Takes a value out of the list of a key, and the key with its last value. */
function takeFrom<T>(map: Map<string, T[]>, key: string, value: T): void {
    const left = (map.get(key) ?? []).filter((other) => other !== value);
    if (left.length > 0) {
        map.set(key, left);
    } else {
        map.delete(key);
    }
}

/**
 * Puts the values `after` in the places of the values `before` in the lists of their keys: those
 * of a key go where its first value of `before` was, or last when it had none. So which value of
 * a key comes first changes only when that one comes or goes.
 */
function putInPlaceOf<T>(
    map: Map<string, T[]>,
    before: readonly T[],
    after: readonly T[],
    keysOf: (value: T) => readonly string[]
): void {
    const old = new Map<string, T[]>();
    const fresh = new Map<string, T[]>();
    before.forEach((value) => keysOf(value).forEach((key) => addTo(old, key, value)));
    after.forEach((value) => keysOf(value).forEach((key) => addTo(fresh, key, value)));
    for (const key of new Set([...old.keys(), ...fresh.keys()])) {
        const gone = old.get(key) ?? [];
        const list = map.get(key) ?? [];
        const at = list.findIndex((value) => gone.includes(value));
        const left = list.filter((value) => !gone.includes(value));
        const values = fresh.get(key) ?? [];
        const placed =
            at < 0 ? [...left, ...values] : [...left.slice(0, at), ...values, ...left.slice(at)];
        if (placed.length > 0) {
            map.set(key, placed);
        } else {
            map.delete(key);
        }
    }
}

/** A name of a Lambda Mechanic, such as `skill:Foo`, as one key: in lower case, for any case. */
function lambdaKey(name: string): string {
    return name.toLowerCase();
}

/** The keys of the names of a definition of a Lambda Mechanic ({@link lambdaKey}). */
function lambdaKeysOf(mechanic: Mechanic): string[] {
    return mechanic.name.map(lambdaKey);
}

/** The definitions of the Lambda Mechanics of each name, by {@link lambdaKey}, one per Node. */
type LambdasByName = Map<string, Mechanic[]>;

/** The definition of the Lambda Mechanic of a name, in any case: the first of the name. */
function firstLambdaOf(lambdas: LambdasByName, name: string): Mechanic | undefined {
    return lambdas.get(lambdaKey(name))?.[0];
}

/** The definition of each Lambda Mechanic, of every name. */
function everyLambdaOf(lambdas: LambdasByName): Mechanic[] {
    return [...lambdas.values()].flat();
}

/**
 * The class of the Mechanic that a definition of a Lambda Mechanic extends, in lower case, as
 * `@extend` writes it, without the Object type before a `:`: none when it extends none.
 */
function extendedClassOf({ extends: parent }: Mechanic): string | undefined {
    return parent === undefined ? undefined : extendsTarget(parent).className.toLowerCase();
}

/**
 * The Nodes in use of a store, with the Lambda Mechanics that a read sees: those of the documents
 * it reads in place of those that the store holds of them ({@link NodeStore.withLambdasOf}). Every
 * other lookup is the store's.
 */
class ReadView implements NodesInUse {
    constructor(
        private readonly store: NodesInUse,
        private readonly lambdas: LambdasByName
    ) {}

    getNode(type: string, name: string): NodeInUse | undefined {
        return this.store.getNode(type, name);
    }

    getNodes(type: string, name: string): NodeInUse[] {
        return this.store.getNodes(type, name);
    }

    namedNodesOf(type: string): Map<string, NodeInUse> {
        return this.store.namedNodesOf(type);
    }

    variablesOfMob(mob: string, document?: { uri: string; text: string }): Set<string> {
        return getMobVariables(mob, document, this);
    }

    lambdaMechanic(name: string): Mechanic | undefined {
        return firstLambdaOf(this.lambdas, name);
    }

    lambdaMechanics(): Mechanic[] {
        return everyLambdaOf(this.lambdas);
    }
}

/**
 * How the store reads a document: `readNodes`, unless a test gives a read of its own, such as one
 * that throws.
 */
export type ReadDocument = typeof readNodes;

/** The definitions of the Lambda Mechanics of the Nodes, of those that define one. */
function lambdaMechanicsOf(nodes: readonly MythicNode[]): Mechanic[] {
    return nodes.flatMap((node) => lambdaMechanicOf(node) ?? []);
}

/**
 * The Finding of a Link or a template whose name is written with other capital letters than in each
 * file that defines it, if it is: `defined` are the Nodes it names, the one that Go to Definition
 * lists first at the start. Only a kind whose names ignore capital letters has such a name.
 */
function nameCaseFinding(
    written: string,
    range: Range,
    defined: MythicNode[]
): Finding | undefined {
    const [first] = defined;
    if (!first || defined.some(({ name }) => name.text === written)) {
        return undefined;
    }
    const kind = first.type.charAt(0).toUpperCase() + first.type.slice(1);
    return {
        check: 'name-case',
        range,
        message: `${kind} \`${written}\` is written \`${first.name.text}\` where it is defined`,
    };
}

/** Whether two lists of values, or two lacks of a Node, are the same. */
function sameValues(
    before: readonly (string | undefined)[] | undefined,
    after: readonly (string | undefined)[] | undefined
): boolean {
    if (!before || !after) {
        return before === after;
    }
    return before.length === after.length && before.every((value, i) => value === after[i]);
}

/** A key of {@link NodeStore.keyOf}, and that of each folder it is under. */
export function withFolders(key: string): string[] {
    const keys: string[] = [];
    for (let at = key; at; at = at.slice(0, Math.max(0, at.lastIndexOf('/')))) {
        keys.push(at);
    }
    return keys;
}

/** Whether a key of {@link NodeStore.keyOf} is one of `folders`, or under one, as a folder. */
export function atOrUnder(key: string, folders: ReadonlySet<string>): boolean {
    return withFolders(key).some((at) => folders.has(at));
}

/**
 * The Checks that hold only if every file was read: one not read may define the name, or define it
 * just as it is written.
 */
const checksOfAllNodes: readonly Check[] = ['missing-node', 'name-case'];

export class NodeStore implements NodesInUse {
    /** The documents, by {@link keyOf} their URI. */
    private documents = new Map<string, StoredDocument>();
    /**
     * The documents whose file type is out of use, by {@link keyOf} their URI: no Nodes, marks or
     * Findings, only the text that {@link readAllAgain} reads once their file type is back.
     */
    private kept = new Map<string, KeptDocument>();
    /** The Nodes of each name: two files can define the same one. */
    private named = new Map<string, MythicNode[]>();
    /** The definitions of the Lambda Mechanics of each name. */
    private lambdas: LambdasByName = new Map();
    /** Whether every file that can define a name of a document was read ({@link checkNamesOnlyIn}). */
    private seesAllNodesOf: (uri: string) => boolean = () => true;

    constructor(
        private readonly options: {
            /** Where the Findings go. */
            findings?: FindingsReport;
            /**
             * Whether two `file:` URIs whose paths differ only in case name one document, as on
             * the disks of Windows and macOS.
             */
            pathsIgnoreCase?: boolean;
            /** How a document is read: `readNodes` by default. */
            read?: ReadDocument;
        } = {}
    ) {}

    /** Reads a document with the Nodes in use that it is given. */
    private read(file: NodeFile, nodes: NodesInUse): FileReading {
        return (this.options.read ?? readNodes)(file.text, file.fileType, file.uri, nodes);
    }

    /**
     * The key of a URI: equal for the URIs of one document. Every lookup of a document goes
     * through it. The store keeps the URI it was given, under which the Findings go.
     */
    keyOf(uri: string): string {
        if (!this.options.pathsIgnoreCase || !uri.startsWith('file:')) {
            return uri;
        }
        const parsed = URI.parse(uri);
        return parsed.with({ path: parsed.path.toLowerCase() }).toString();
    }

    /**
     * The URIs of the documents at one of the URIs or under it, as a folder: those whose file type
     * is out of use too.
     */
    urisUnder(folderUris: readonly string[]): string[] {
        const folders = new Set(folderUris.map((uri) => this.keyOf(uri).replace(/\/$/, '')));
        return [...this.documents, ...this.kept]
            .filter(([key]) => atOrUnder(key, folders))
            .map(([, { uri }]) => uri);
    }

    /** Whether the store holds no document at all, nor the text of one whose file type is out of use. */
    isEmpty(): boolean {
        return this.documents.size === 0 && this.kept.size === 0;
    }

    /** Whether the store holds a document, or the text of one whose file type is out of use. */
    holds(uri: string): boolean {
        const key = this.keyOf(uri);
        return this.documents.has(key) || this.kept.has(key);
    }

    /**
     * The URI and the text under which the store read a document, whose file type is in use:
     * `undefined` for one it does not hold.
     */
    documentAt(uri: string): { uri: string; text: string } | undefined {
        return this.documents.get(this.keyOf(uri));
    }

    /**
     * Reads the text of a document and keeps it in place of what was read before. It is read with
     * its own Lambda Mechanics, not those of the text it replaces ({@link withLambdasOf}). Its new
     * Nodes and Lambda Mechanics take the places of the old ones among those of their names
     * ({@link putInPlaceOf}): of two files that define one name, the first stays first. The
     * other documents are read again where they call a Lambda Mechanic that it changed, and
     * checked again where they link to a name that it changed ({@link changeDocument}).
     */
    replaceDocument(uri: string, fileType: NodeFileType, text: string): void {
        const file = { uri, fileType, text };
        const reading = this.read(file, this.withLambdasOf([file], uri));
        this.changeDocument(uri, reading.nodes, () => {
            const key = this.keyOf(uri);
            this.kept.delete(key);
            const stored = this.documents.get(key);
            if (stored && stored.uri !== uri) {
                this.options.findings?.forget(stored.uri);
            }
            const document: StoredDocument = { ...file, ...reading, linkFindings: [] };
            this.documents.set(key, document);
            this.putNodesInPlaceOf(stored?.nodes ?? [], document.nodes);
            this.checkLinks(document);
            this.publish(document.uri);
        });
    }

    /**
     * Keeps the text of a document whose file type is out of use, in place of the text kept before,
     * so that its file type brings back the newest. A document the store does not keep so is left
     * as it is, and its text is not asked. It says whether the store keeps the document.
     */
    keepText(uri: string, text: () => string): boolean {
        const key = this.keyOf(uri);
        if (!this.kept.has(key)) {
            return false;
        }
        this.kept.set(key, { uri, text: text() });
        return true;
    }

    /**
     * Forgets everything, the documents kept included, and reads each document, checking the Links
     * once all are read. Every Lambda Mechanic of the documents is known before any is read
     * ({@link withLambdasOf}).
     */
    replaceAll(documents: NodeFile[]): void {
        this.forgetAll();
        const nodes = this.withLambdasOf(documents);
        const readings = documents.map((file) => this.read(file, nodes));
        const added = documents.map((file, i) => this.add(file, readings[i]));
        for (const document of added) {
            this.checkLinks(document);
            this.publish(document.uri);
        }
    }

    /**
     * Reads every document again, with the file type that its URI has now, and checks the Links
     * once all are read: what a new set of Datasets asks. A document open in the editor is read
     * from the text that `openText` gives, else from the text the store keeps: no disk is read. A
     * document whose URI has no file type of Nodes now keeps its text alone, with no Nodes, marks
     * or Findings, and is read again from it, as the others, once a file type is back.
     */
    readAllAgain(
        fileTypeOf: (uri: string) => NodeFileType | undefined,
        openText: (uri: string) => string | undefined = () => undefined
    ): void {
        const documents: NodeFile[] = [];
        const kept: KeptDocument[] = [];
        for (const { uri, text } of [...this.documents.values(), ...this.kept.values()]) {
            const fileType = fileTypeOf(uri);
            if (fileType) {
                documents.push({ uri, fileType, text: openText(uri) ?? text });
            } else {
                kept.push({ uri, text });
            }
        }
        this.replaceAll(documents);
        for (const document of kept) {
            this.kept.set(this.keyOf(document.uri), document);
        }
    }

    /**
     * Forgets a document: its Nodes, marks, CodeLenses and warnings together. The other documents
     * are read again where they call a Lambda Mechanic that it defined, and checked again where
     * they link to a name that it changed ({@link changeDocument}).
     */
    forgetDocument(uri: string): void {
        this.changeDocument(uri, [], () => {
            const stored = this.remove(uri);
            this.options.findings?.forget(stored?.uri ?? uri);
        });
    }

    /**
     * Forgets everything. The names go as a whole, not one by one: a new set of Datasets can have
     * changed the key of a name ({@link nameKey}) since its Node was added.
     */
    forgetAll(): void {
        this.documents.clear();
        this.kept.clear();
        this.named.clear();
        this.lambdas.clear();
        this.options.findings?.forgetAll();
    }

    /** The definition of the Lambda Mechanic of a name, such as `skill:Foo`, in any case. */
    lambdaMechanic(name: string): Mechanic | undefined {
        return firstLambdaOf(this.lambdas, name);
    }

    /** The definition of the Lambda Mechanic of each metaskill that defines one. */
    lambdaMechanics(): Mechanic[] {
        return everyLambdaOf(this.lambdas);
    }

    /** The first Node of the kind with the name. */
    getNode(type: NodeKind, name: string): MythicNode | undefined {
        return this.named.get(nameKey(type, name))?.[0];
    }

    /**
     * The variables that the mob of the name takes from its templates and does not set: the mob of
     * the document asked in, read from its text as it is now, else the store's
     * (`getMobVariables`).
     */
    variablesOfMob(mob: string, document?: { uri: string; text: string }): Set<string> {
        return getMobVariables(mob, document, this);
    }

    /** Each Node of the kind with the name, one per file that defines it. */
    getNodes(type: NodeKind, name: string): MythicNode[] {
        return this.named.get(nameKey(type, name)) ?? [];
    }

    hasNode(type: NodeKind, name: string): boolean {
        return this.named.has(nameKey(type, name));
    }

    /** Each Node of the kind, in every document. */
    nodesOf(type: NodeKind): MythicNode[] {
        return [...this.documents.values()].flatMap(({ nodes }) =>
            nodes.filter((node) => node.type === type)
        );
    }

    /** The Nodes of the documents at the URIs, of every kind. */
    nodesIn(uris: readonly string[]): MythicNode[] {
        const keys = new Set(uris.map((uri) => this.keyOf(uri)));
        return [...this.documents]
            .filter(([key]) => keys.has(key))
            .flatMap(([, { nodes }]) => nodes);
    }

    /** How many Nodes the documents define, of every kind. */
    nodeCount(): number {
        let count = 0;
        for (const { nodes } of this.documents.values()) {
            count += nodes.length;
        }
        return count;
    }

    /** The Nodes of the kind by name, as the file writes it: the first of each name. */
    namedNodesOf(type: NodeKind): Map<string, MythicNode> {
        const first = new Map<string, MythicNode>();
        for (const node of this.nodesOf(type)) {
            const key = nameKey(type, node.name.text);
            if (!first.has(key)) {
                first.set(key, node);
            }
        }
        return new Map([...first.values()].map((node) => [node.name.text, node]));
    }

    /**
     * The Links of a Node. A Built-in name is one only while a file defines the Node.
     */
    linksOf(node: MythicNode): NodeLink[] {
        return node.links.filter(({ link }) =>
            isLink(link, (type, name) => this.hasNode(type, name))
        );
    }

    /**
     * The Findings of a document, of the Checks that are on now: those of its reading and of its
     * Links, but those that its line comments silence, and those that a file not read may prove wrong
     * ({@link checkNamesOnlyIn}).
     */
    findingsOf(uri: string): ShownFinding[] {
        const document = this.documents.get(this.keyOf(uri));
        if (!document) {
            return [];
        }
        const seesAll = this.seesAllNodesOf(document.uri);
        return shownFindings(
            [...document.findings, ...document.linkFindings].filter(
                ({ check }) => seesAll || !checksOfAllNodes.includes(check)
            ),
            document.silenced
        );
    }

    /**
     * Gives the Findings of {@link checksOfAllNodes} only to the documents that `seesAllNodesOf`
     * takes. It is asked each time that Findings are, and with none given every document has them.
     */
    checkNamesOnlyIn(seesAllNodesOf: (uri: string) => boolean): void {
        this.seesAllNodesOf = seesAllNodesOf;
    }

    /** Sends the Findings of every document again: what a change of the levels of the Checks asks. */
    publishAll(): void {
        for (const { uri } of this.documents.values()) {
            this.publish(uri);
        }
    }

    /** The marks of a document. */
    marksOf(uri: string): readonly NodeMark[] {
        return this.documents.get(this.keyOf(uri))?.marks ?? [];
    }

    /** The marks of a document that the settings turn on, as the kind of each says. */
    shownMarksOf(uri: string): NodeMark[] {
        return this.marksOf(uri).filter((mark) => markKindOf(mark).shown(mark));
    }

    /**
     * Drops the marks of a document that an edit made wrong, until it is read again, and says
     * whether it dropped any. A change that adds or takes away a line break moves the rows from
     * its own down; one within a row types in that row. The kind of each mark says which of those
     * make it wrong (`markKindOf` in `readNodes.ts`).
     */
    edited(uri: string, changes: readonly TextChange[]): boolean {
        const document = this.documents.get(this.keyOf(uri));
        if (!document) {
            return false;
        }
        let firstMovedRow: number | undefined;
        const typedRows = new Set<number>();
        for (const { range, text } of changes) {
            const row = range.start.line;
            if (text.includes('\n') || range.end.line > row) {
                firstMovedRow = Math.min(firstMovedRow ?? row, row);
            } else {
                typedRows.add(row);
            }
        }
        const count = document.marks.length;
        const edit: RowEdit = {
            moved: ({ end }) => firstMovedRow !== undefined && end.line >= firstMovedRow,
            typedIn: ({ start, end }) =>
                [...typedRows].some((row) => start.line <= row && row <= end.line),
        };
        document.marks = document.marks.filter((mark) => !markKindOf(mark).wrongAfter(mark, edit));
        return document.marks.length < count;
    }

    /** Sends the Findings of a document where they are shown. */
    private publish(uri: string): void {
        this.options.findings?.report(uri, this.findingsOf(uri));
    }

    /**
     * The Nodes in use that a read of the documents sees: those of the store, with the Lambda
     * Mechanics that the documents define known beside its own, so that the Links that it reads of
     * a document do not hang on where the document of a Lambda comes, nor on its being the same
     * document. Those of the document at `replaced`, which the documents replace, are not known:
     * the new text does not call a Lambda that it takes away, and its Lambdas take their places
     * ({@link putInPlaceOf}). The store itself is left as it is: {@link add} keeps the Lambda
     * Mechanics of the Nodes it adds.
     */
    private withLambdasOf(documents: readonly NodeFile[], replaced?: string): NodesInUse {
        const lambdas = documents.flatMap(({ uri, fileType, text }) =>
            lambdaMechanicsIn(text, fileType, uri)
        );
        const old = replaced ? lambdaMechanicsOf(this.storedNodes(replaced)) : [];
        if (lambdas.length === 0 && old.length === 0) {
            return this;
        }
        const seen = new Map(this.lambdas);
        putInPlaceOf(seen, old, lambdas, lambdaKeysOf);
        return new ReadView(this, seen);
    }

    /** The Nodes that the store holds of a document: none for one it does not hold. */
    private storedNodes(uri: string): readonly MythicNode[] {
        return this.documents.get(this.keyOf(uri))?.nodes ?? [];
    }

    /**
     * Makes a change of a document that leaves it with the Nodes `after`. Then reads again, from
     * the text the store keeps, the other documents that call a Lambda Mechanic that came, went or
     * changed with it, or that extends one that did ({@link lambdasChangedBy}), with the store as
     * it is after the change ({@link readAgainCallersOf}), and checks again those and the others
     * that link to a name that it changed ({@link namesChangedBy}), once each.
     */
    private changeDocument(uri: string, after: readonly MythicNode[], change: () => void): void {
        const lambdaNames = new Set(
            lambdaMechanicsOf([...this.storedNodes(uri), ...after]).flatMap(lambdaKeysOf)
        );
        const lambdasBefore = this.lambdaDefinitions(lambdaNames);
        const changed = this.namesChangedBy(uri, after, change);
        const readKeys = this.readAgainCallersOf(
            this.lambdasChangedBy(lambdasBefore, this.lambdaDefinitions(lambdaNames)),
            uri
        );
        this.recheckLinksTo(changed, uri, readKeys);
    }

    /**
     * The definition of the Lambda Mechanic of each name, as {@link lambdaMechanic} finds it: none
     * for a name that no metaskill defines.
     */
    private lambdaDefinitions(names: ReadonlySet<string>): Map<string, Mechanic | undefined> {
        return new Map([...names].map((name) => [name, this.lambdaMechanic(name)]));
    }

    /**
     * The names of the Lambda Mechanics whose definitions differ between `before` and `after`, and
     * of those of the store that extend one of them, at any depth: a Mechanic takes the attributes
     * of what it extends. One extends another when its `@extend` names that one's class, before or
     * after the change, whatever the Object type it writes before it.
     */
    private lambdasChangedBy(
        before: ReadonlyMap<string, Mechanic | undefined>,
        after: ReadonlyMap<string, Mechanic | undefined>
    ): string[] {
        const changed = new Set(
            [...before.keys()].filter(
                (name) => JSON.stringify(before.get(name)) !== JSON.stringify(after.get(name))
            )
        );
        const classes = new Set(
            [...changed].flatMap((name) =>
                [before.get(name), after.get(name)].flatMap(
                    (definition) => definition?.class.toLowerCase() ?? []
                )
            )
        );
        // Each pass finds those that extend one that an earlier pass found, until one finds none.
        const lambdas = this.lambdaMechanics();
        let grew = true;
        while (grew) {
            grew = false;
            for (const definition of lambdas) {
                const parent = extendedClassOf(definition);
                const own = definition.class.toLowerCase();
                if (parent !== undefined && classes.has(parent) && !classes.has(own)) {
                    classes.add(own);
                    lambdaKeysOf(definition).forEach((name) => changed.add(name));
                    grew = true;
                }
            }
        }
        return [...changed];
    }

    /**
     * Reads again each document but the one at `except` whose text calls a Lambda Mechanic of the
     * names, as {@link metaskillCalls} spells a call, in any case, and gives their keys. Each is
     * read from the text that the store keeps, with the file type it was read with, and is
     * neither checked nor published here. All are read before any is put in place of what was
     * read of it: if a read throws, the log says so, and every one stays as it was.
     */
    private readAgainCallersOf(names: readonly string[], except: string): Set<string> {
        const readKeys = new Set<string>();
        if (names.length === 0) {
            return readKeys;
        }
        const calls = names.flatMap((name) => metaskillCalls(metaskillOf(name) ?? name));
        const exceptKey = this.keyOf(except);
        const callers = [...this.documents].filter(
            ([key, { text }]) =>
                key !== exceptKey && calls.some((call) => text.toLowerCase().includes(call))
        );
        let readings: FileReading[];
        try {
            readings = callers.map(([, document]) => this.read(document, this));
        } catch (error) {
            getLogger().error(
                error,
                `Couldn't read again the documents that call ${names.join(', ')}`
            );
            return readKeys;
        }
        callers.forEach(([key, document], i) => {
            this.replaceReading(document, readings[i]);
            readKeys.add(key);
        });
        return readKeys;
    }

    /**
     * Puts a new reading of a document, from the text that the store keeps, in place of what was
     * read of it before. Its new Nodes take the places of the old ones among those of their names,
     * so that which Node of a name comes first does not change: the same text gives the same Nodes,
     * in the same order. Its marks stay: none hangs on another document, and the rows of an edit
     * that the store has not read moved them since ({@link edited}).
     */
    private replaceReading(
        document: StoredDocument,
        { nodes, findings, silenced }: FileReading
    ): void {
        this.putNodesInPlaceOf(document.nodes, nodes);
        Object.assign(document, { nodes, findings, silenced });
    }

    /**
     * Puts the Nodes `after` of a document, and their Lambda Mechanics, in the places of its
     * Nodes `before` among those of their names ({@link putInPlaceOf}).
     */
    private putNodesInPlaceOf(before: readonly MythicNode[], after: readonly MythicNode[]): void {
        putInPlaceOf(this.named, before, after, (node) => [nameKey(node.type, node.name.text)]);
        putInPlaceOf(
            this.lambdas,
            lambdaMechanicsOf(before),
            lambdaMechanicsOf(after),
            lambdaKeysOf
        );
    }

    /** Makes a definition of a Lambda Mechanic known by each of its names. */
    private addLambda(mechanic: Mechanic): void {
        lambdaKeysOf(mechanic).forEach((key) => addTo(this.lambdas, key, mechanic));
    }

    /** Takes back a definition that {@link addLambda} made known. */
    private takeLambda(mechanic: Mechanic): void {
        lambdaKeysOf(mechanic).forEach((key) => takeFrom(this.lambdas, key, mechanic));
    }

    private add({ uri, fileType, text }: NodeFile, reading: FileReading): StoredDocument {
        const document: StoredDocument = { uri, fileType, text, ...reading, linkFindings: [] };
        this.documents.set(this.keyOf(uri), document);
        for (const node of document.nodes) {
            addTo(this.named, nameKey(node.type, node.name.text), node);
            const mechanic = lambdaMechanicOf(node);
            if (mechanic) {
                this.addLambda(mechanic);
            }
        }
        return document;
    }

    /**
     * Takes a document out of the store, and gives what it kept of it: nothing for one whose file
     * type is out of use, whose text it forgets.
     */
    private remove(uri: string): StoredDocument | undefined {
        const key = this.keyOf(uri);
        this.kept.delete(key);
        const document = this.documents.get(key);
        if (!document) {
            return undefined;
        }
        this.documents.delete(key);
        for (const node of document.nodes) {
            takeFrom(this.named, nameKey(node.type, node.name.text), node);
            const mechanic = lambdaMechanicOf(node);
            if (mechanic) {
                this.takeLambda(mechanic);
            }
        }
        return document;
    }

    /**
     * Makes a change of a document that leaves it with the Nodes `after`, and gives the names
     * that came or went with it, or whose spellings changed, and those whose Node, as `getNode`
     * finds it, has a new value of an option that a Composed Enum asks (`where`): whether the Enum
     * holds them can change, as `isNamed` reads it. Only the names of the document can find
     * another Node after the change, so only they, and the names whose templates lead to one of
     * them, are compared.
     */
    private namesChangedBy(
        uri: string,
        after: readonly MythicNode[],
        change: () => void
    ): Set<string> {
        const before = this.nodesIn([uri]);
        const names = new Set(
            [...before, ...after].map((node) => nameKey(node.type, node.name.text))
        );
        const asked = this.namesBuiltOn([...before, ...after]);
        const spellingsBefore = this.spellings(names);
        const valuesBefore = this.askedValues(asked);
        change();
        const spellingsAfter = this.spellings(names);
        const valuesAfter = this.askedValues(asked);
        const changed = new Set(
            [...names].filter(
                (name) => !sameValues(spellingsBefore.get(name), spellingsAfter.get(name))
            )
        );
        for (const name of asked.keys()) {
            if (!sameValues(valuesBefore.get(name), valuesAfter.get(name))) {
                changed.add(name);
            }
        }
        return changed;
    }

    /**
     * How the files that define each name, by {@link nameKey}, write it, each spelling once: none
     * for a name that no file defines.
     */
    private spellings(names: ReadonlySet<string>): Map<string, string[]> {
        return new Map(
            [...names].map((key) => [
                key,
                [...new Set(this.named.get(key)?.map(({ name }) => name.text))],
            ])
        );
    }

    /**
     * The names of the Nodes, and the names whose Node builds on one of them through its
     * templates, as `templatedOption` follows them: those of a kind that the Composed Enums in
     * use ask options of, by {@link nameKey}. None when the Nodes are of no such kind.
     */
    private namesBuiltOn(nodes: readonly MythicNode[]): Map<string, AskedName> {
        const askedOf = new Map<NodeKind, string[]>();
        const optionsOf = (type: NodeKind): string[] => {
            const options = askedOf.get(type) ?? optionsAskedOf(datasetsInUse().enums, type);
            askedOf.set(type, options);
            return options;
        };
        const queue: NodeName[] = nodes
            .filter((node) => optionsOf(node.type).length > 0)
            .map((node) => ({ type: node.type, name: node.name.text }));
        const found = new Map<string, AskedName>();
        if (queue.length === 0) {
            return found;
        }
        // The names whose Node names each template, of the kinds asked.
        const builtOn = new Map<string, NodeName[]>();
        for (const [held] of this.named.values()) {
            if (held.templates.size > 0 && optionsOf(held.type).length > 0) {
                for (const [template] of held.templates) {
                    addTo(builtOn, nameKey(held.type, template), {
                        type: held.type,
                        name: held.name.text,
                    });
                }
            }
        }
        for (let next = queue.pop(); next; next = queue.pop()) {
            const key = nameKey(next.type, next.name);
            if (!found.has(key)) {
                found.set(key, { ...next, options: optionsOf(next.type) });
                queue.push(...(builtOn.get(key) ?? []));
            }
        }
        return found;
    }

    /** The values of the options asked of each name, of the Node that `getNode` finds now. */
    private askedValues(names: Map<string, AskedName>): AskedValues {
        const values: AskedValues = new Map();
        for (const [key, { type, name, options }] of names) {
            const node = this.getNode(type, name);
            if (node) {
                values.set(
                    key,
                    options.map((option) => node.templatedOption(option, this))
                );
            }
        }
        return values;
    }

    /**
     * Finds each Link to a Node that no file defines, unless it is a Built-in name, each template
     * that no file defines, and each Link and template whose name is written in another case than
     * where it is defined.
     */
    private checkLinks(document: StoredDocument): void {
        document.linkFindings = document.nodes.flatMap((node) => [
            ...this.linksOf(node).flatMap((nodeLink) => this.findingOfLink(node, nodeLink) ?? []),
            ...this.findingsOfTemplates(node),
        ]);
    }

    /**
     * The Findings of the templates of a Node, which are of its own kind. A Built-in name is no
     * template: the plugin looks for it among the Nodes that the files define.
     */
    private findingsOfTemplates(node: MythicNode): Finding[] {
        return [...node.templates].flatMap(([name, ranges]) => {
            const defined = this.getNodes(node.type, name);
            return ranges.flatMap((range): Finding | [] =>
                defined.length === 0
                    ? {
                          check: 'missing-node',
                          range,
                          message: `Unresolved ${node.type} template at ${node.name.text} -> ${name}`,
                      }
                    : (nameCaseFinding(name, range, defined) ?? [])
            );
        });
    }

    /** The one Finding of a Link of a Node, if it has one. */
    private findingOfLink(node: MythicNode, { link, range }: NodeLink): Finding | undefined {
        if (!isNamed(link, this)) {
            return {
                check: 'missing-node',
                range,
                message: `Unresolved ${kindsInWords(link)} at ${node.name.text} -> ${link.name}`,
            };
        }
        return nameCaseFinding(
            link.name,
            range,
            link.nodeKinds.flatMap((kind) => this.getNodes(kind, link.name))
        );
    }

    /**
     * Checks again the other documents whose Links or templates name one of the names, and those
     * whose keys are `readKeys`, which were read again.
     */
    private recheckLinksTo(
        names: Set<string>,
        except: string,
        readKeys: ReadonlySet<string>
    ): void {
        if (names.size === 0 && readKeys.size === 0) {
            return;
        }
        const exceptKey = this.keyOf(except);
        for (const [key, document] of this.documents) {
            if (key === exceptKey) {
                continue;
            }
            const checkAgain =
                readKeys.has(key) ||
                document.nodes.some(
                    (node) =>
                        node.links.some(({ link }) =>
                            link.nodeKinds.some((type) => names.has(nameKey(type, link.name)))
                        ) ||
                        [...node.templates.keys()].some((name) =>
                            names.has(nameKey(node.type, name))
                        )
                );
            if (checkAgain) {
                this.checkLinks(document);
                this.publish(document.uri);
            }
        }
    }
}
