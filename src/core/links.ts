/**
 * The one place that finds Links: the places of a config file that name a Node. It reads plain
 * text of a file type. The scan, hover, Go to Definition, the graph and the warnings use it.
 * See "Link" in `GLOSSARY.md`.
 */
import { composedEnumHoldsWord, drawsFromNodes, nodeSourcesOf } from '@core/datasets/composedEnums';
import { getArgumentEnum, getConditionActions } from '@core/datasets/conditionActions';
import { nodeNamesInPlaceholder } from '@core/datasets/ScribePlaceholder';
import { getScribeEnumHandler } from '@core/datasets/ScribeEnum';
import { builtInNamesOf, type FileTypeInfo, isNodeKind, type NodeKind } from '@core/fileType';
import {
    type LineObject,
    linesOfKeys,
    LinesOfKey,
    objectsOfMechanicLines,
    readMechanicLines,
} from '@core/mechanicLine';
import { type NodesInUse, noNodesInUse } from '@core/mythicnodes/nodesInUse';
import { Schema, SchemaElement, SchemaElementTypes } from '@core/objectInfos';
import { findKeys } from '@core/schemas/schemaElement';
import {
    blankComments,
    lineStarts,
    nodeKeys,
    opensCommentRow,
    rowStart,
    rowsOf,
    type Word,
} from '@core/textPlaces';

/** Where a Link is written. */
type LinkKind =
    /** The value of an option of a Schema, such as `Mount: Zed`. */
    | 'option'
    /**
     * The value of an option whose Schema says `template`: it names a template of the Node, such
     * as `Template: Zed`.
     */
    | 'template'
    /** The value of an attribute on a mechanic line, such as `summon{mob=Zed}`. */
    | 'attribute'
    /** `- skill:Name` on a mechanic line. */
    | 'skill'
    /** What a condition action casts, such as `- incombat true cast Name`. */
    | 'conditionAction'
    /** A segment of a placeholder, such as `<caster.stat.Name>`. */
    | 'placeholder'
    /** A comment that says what a Node names, such as `# @mob: Zed`. */
    | 'comment';

export interface Link {
    kind: LinkKind;
    /**
     * The kinds of Node it may name: one, or each that its Enum draws from after the same
     * prefix, in the order of its parts (`drop`: an item, then a droptable).
     */
    nodeKinds: NodeKind[];
    name: string;
    /**
     * The Enum whose word names it, and the word as written, its prefix and all: the Link names
     * something when the Enum holds the word, as `drop` holds a drop type such as `exp`.
     */
    fromEnum?: { identifier: string; word: string };
    /** Where the name starts and ends in the text. */
    start: number;
    end: number;
    /** The option that names it, for an option or a template. */
    option?: string;
    /** The option's Schema says `unique`: its values must not repeat a name. */
    unique?: true;
}

/** The kinds of Node that a Link may name, as a message writes them: `item or droptable`. */
export function kindsInWords(link: Pick<Link, 'nodeKinds'>): string {
    return link.nodeKinds.join(' or ');
}

/** What the Links of a text depend on in its file type. */
export type LinkFileType = Pick<FileTypeInfo, 'key' | 'schema' | 'lineKeys'>;

// --- The Enums of Nodes ---

/** A word that names a Node: the kinds it may name, the name, and the Enum it is a word of. */
type NamedWord = Pick<Link, 'nodeKinds' | 'fromEnum'> & { word: Word };

/** A word of an Enum that draws from Nodes: the kinds it may name, and the name. */
type EnumName = Required<NamedWord>;

/**
 * What a word of an Enum names, if the Enum draws from Nodes: each kind of the longest prefix
 * that the word has, and the name without it. The `nodes` parts of the Composed Enum say which
 * kinds, in order: `spell` draws from metaskills, `drop` from items and droptables,
 * `reagentvalue` from stats after `stat.`.
 */
function nameInEnum(identifier: string | undefined, word: Word): EnumName | undefined {
    const sources = identifier ? nodeSourcesOf(identifier) : [];
    const prefix = sources
        .map((source) => source.prefix)
        .filter((before) => word.text.startsWith(before))
        .reduce<string | undefined>(
            (longest, before) =>
                longest === undefined || before.length > longest.length ? before : longest,
            undefined
        );
    if (!identifier || prefix === undefined) {
        return undefined;
    }
    return {
        nodeKinds: sources.filter((source) => source.prefix === prefix).map(({ kind }) => kind),
        word: { text: word.text.substring(prefix.length), start: word.start + prefix.length },
        fromEnum: { identifier, word: word.text },
    };
}

/** The Link of a word that names a Node. */
function enumLink(kind: LinkKind, { nodeKinds, word, fromEnum }: NamedWord): Link {
    return { ...newLink(kind, nodeKinds, word.text, word.start), ...(fromEnum && { fromEnum }) };
}

/**
 * Whether a name of a kind of Node needs no file: it is in the Enum of its File type's Built-in
 * names, whatever its capital letters. A kind whose Enum is not loaded gives no warnings, so its
 * names count too.
 */
export function isBuiltInName(kind: NodeKind, name: string): boolean {
    const list = builtInNamesOf(kind);
    return list !== undefined && isInList(list, name);
}

/**
 * Whether the name is in the list, whatever its capital letters, or the list is not loaded. The
 * list is an Enum that is not composed, so it holds no Node: a list of Built-in names, or the Enum
 * of a word that `composedEnumHoldsWord` does not answer for.
 */
function isInList(list: string, name: string): boolean {
    const names = getScribeEnumHandler().getEnum(list);
    return !names || names.has(name, noNodesInUse, true);
}

/**
 * Whether a name that `findLinks` found is a Link. A Built-in name of one of its kinds that no
 * file defines is not: it names no Node, so it gives no graph Node, no Go to Definition target
 * and no warning. A kind whose Enum is not loaded counts as listing it.
 */
export function isLink(
    link: Pick<Link, 'nodeKinds' | 'name'>,
    isDefined: (kind: NodeKind, name: string) => boolean
): boolean {
    return (
        link.nodeKinds.some((kind) => isDefined(kind, link.name)) ||
        !link.nodeKinds.some((kind) => isBuiltInName(kind, link.name))
    );
}

/**
 * Whether a Link names something. A word of a Composed Enum does when the Enum holds it, its
 * prefix and all: a drop type in `drop`, but no metaskill without `Spell: true` in `spell`. Any
 * other Link does when it names a Node of one of its kinds that a file defines, a Built-in name of
 * one of them, or a word that its Enum holds.
 */
export function isNamed(
    link: Pick<Link, 'nodeKinds' | 'name' | 'fromEnum'>,
    nodes: NodesInUse
): boolean {
    const held =
        link.fromEnum && composedEnumHoldsWord(link.fromEnum.identifier, link.fromEnum.word, nodes);
    if (held !== undefined) {
        return held;
    }
    return (
        link.nodeKinds.some(
            (kind) => nodes.getNode(kind, link.name) !== undefined || isBuiltInName(kind, link.name)
        ) ||
        (link.fromEnum !== undefined && isInList(link.fromEnum.identifier, link.fromEnum.word))
    );
}

// --- Finding the Links ---

/**
 * Each Link of a text of the file type, in the order of the rules, with the Nodes in use, whose
 * Lambda Mechanics a Mechanic line can call. Whether a Built-in name is one depends on the other
 * files: see `isLink`. A caller that has read the objects of the text's Mechanic lines
 * (`objectsOfMechanicLines` of `blankComments(text)`, `linesOfKeys(fileType)` and the same Nodes)
 * passes them, so they are not read twice. They must come from the comment-blanked text: an
 * inline comment before a value that goes on to another row hides that row's objects.
 */
export function findLinks(
    text: string,
    fileType: LinkFileType,
    nodes: NodesInUse,
    mechanicObjects?: LineObject[]
): Link[] {
    const code = blankComments(text);
    const linesOf = linesOfKeys(fileType);
    return [
        ...findOptionLinks(code, fileType, nodes),
        ...findAttributeLinks(code, linesOf, nodes),
        ...findSkillLinks(mechanicObjects ?? objectsOfMechanicLines(code, linesOf, nodes)),
        ...findConditionActionLinks(code, linesOf, nodes),
        ...findPlaceholderLinks(code, nodes),
        ...findCommentLinks(text),
    ];
}

/**
 * The Link at an offset of a text, as the user sees it now. Only the Node around the offset is
 * read: from its top-level key to the next one, with the Nodes in use, as {@link findLinks}.
 */
export function findLinkAt(
    text: string,
    offset: number,
    fileType: LinkFileType,
    nodes: NodesInUse
): Link | undefined {
    let start = 0;
    let end = text.length;
    for (const key of nodeKeys(text)) {
        const row = rowStart(text, key.start);
        if (row <= offset) {
            start = row;
        } else {
            end = row;
            break;
        }
    }
    const link = findLinks(text.substring(start, end), fileType, nodes).find(
        (found) => found.start + start <= offset && offset <= found.end + start
    );
    return link && { ...link, start: link.start + start, end: link.end + start };
}

const NAME = /^[\w-]+$/;

/** A Link of the kind to the name that starts at `start`. */
function newLink(kind: LinkKind, nodeKinds: NodeKind[], name: string, start: number): Link {
    return { kind, nodeKinds, name, start, end: start + name.length };
}

// --- Options ---

function findOptionLinks(text: string, fileType: LinkFileType, nodes: NodesInUse): Link[] {
    if (!fileType.schema) {
        return [];
    }
    const starts = lineStarts(text);
    const ownKind = isNodeKind(fileType.key) ? fileType.key : undefined;
    return findSchemaLinks(text, fileType.schema, ownKind, nodes).map(
        ({ named, option, line, element }) => ({
            ...enumLink(element.template ? 'template' : 'option', {
                ...named,
                word: { ...named.word, start: starts[line] + named.word.start },
            }),
            option,
            ...(element.unique && { unique: true }),
        })
    );
}

interface SchemaLink {
    named: NamedWord;
    option: string;
    line: number;
    /** The option's element in the Schema. */
    element: SchemaElement;
}

/**
 * What the options of a text name, by the Enums in the Schema. The values of an option whose
 * Schema says `template` name Nodes of the file's own kind, whatever its Enum: none in a file
 * whose File type has no Nodes.
 */
function findSchemaLinks(
    text: string,
    schema: Schema,
    ownKind: NodeKind | undefined,
    nodes: NodesInUse
): SchemaLink[] {
    const lines = rowsOf(text);
    const links: SchemaLink[] = [];
    for (const { name: option, line, element } of findKeys(text, schema, { nodes })) {
        if (!element) {
            continue;
        }
        const nameOf = ({ identifier, word }: EnumWord): NamedWord | undefined => {
            if (!element.template) {
                return nameInEnum(identifier, word);
            }
            return ownKind === undefined ? undefined : { nodeKinds: [ownKind], word };
        };
        const add = (found: EnumWord[], at: number) => {
            for (const named of found.map(nameOf)) {
                if (named && NAME.test(named.word.text)) {
                    links.push({ named, option, line: at, element });
                }
            }
        };
        if (element.type !== SchemaElementTypes.LIST) {
            add(findInValue(element, lines[line], lines[line].indexOf(':') + 1), line);
            continue;
        }
        if (/^.*?:\s*\[(.*)\]\s*$/.test(lines[line])) {
            add(findInInlineList(element, lines[line], lines[line].indexOf('[') + 1), line);
            continue;
        }
        for (let i = line + 1; i < lines.length; i++) {
            const dash = lines[i].match(/^\s*-\s+/);
            if (dash) {
                add(findInListLine(element, lines[i], dash[0].length), i);
            } else if (lines[i].trim() !== '') {
                break;
            }
        }
    }
    return links;
}

/** The matches of `word` from a place in a line on. */
function findWords(line: string, from: number, word: RegExp): Word[] {
    return [...line.substring(from).matchAll(word)].map((match) => ({
        text: match[0],
        start: from + match.index,
    }));
}

/**
 * The values between the commas of a line from a place on, without the blanks and quotes around
 * them. A blank in a value is a part of it: `Skeleton King` is one value, and no name of a Node.
 */
function findValuesOfCsv(line: string, from: number): Word[] {
    return findWords(line, from, /[^,]+/g).map(({ text, start }) => {
        const opening = /^[\s'"]*/.exec(text)![0].length;
        const value = text.substring(opening).trimEnd().replace(/['"]$/, '');
        return { text: value, start: start + opening };
    });
}

/**
 * The parts of a line from a place on, split at spaces. A `{` up to its next `}` is in the part,
 * spaces and all; a `{` with no `}` after it ends the part. The same words as
 * `/(?:\{[^}]*\}|[^\s{])+/g`, in one pass where that regex rescans the row from every such `{`.
 */
function findParts(line: string, from: number): Word[] {
    const lastClose = line.lastIndexOf('}');
    const parts: Word[] = [];
    let start = from;
    let i = from;
    while (i <= line.length) {
        if (line[i] === '{' && i < lastClose) {
            i = line.indexOf('}', i) + 1;
        } else if (i < line.length && line[i] !== '{' && !/\s/.test(line[i])) {
            i++;
        } else {
            if (i > start) {
                parts.push({ text: line.substring(start, i), start });
            }
            start = ++i;
        }
    }
    return parts;
}

/** A word of a value, and the Enum of its place in the Schema. */
interface EnumWord {
    identifier: string | undefined;
    word: Word;
}

function findInValue(element: SchemaElement, line: string, from: number): EnumWord[] {
    switch (element.type) {
        case SchemaElementTypes.ENUM:
            return wordsOf(element.dataset, findWords(line, from, /[^\s'"]+/g).slice(0, 1));
        case SchemaElementTypes.CSV:
            return wordsOf(element.dataset, findValuesOfCsv(line, from));
        case SchemaElementTypes.ENTRY_LIST:
            return findInParts(element.entries, line, from);
        default:
            return [];
    }
}

function findInListLine(element: SchemaElement, line: string, from: number): EnumWord[] {
    if (element.type !== SchemaElementTypes.LIST) {
        return [];
    }
    if (element.entries) {
        return findInParts(element.entries, line, from);
    }
    return wordsOf(element.dataset, findWords(line, from, /[^\s'"]+/g).slice(0, 1));
}

/** `[A, B]`: each element starts after the bracket or a comma. */
function findInInlineList(element: SchemaElement, line: string, from: number) {
    return findWords(line, from, /[^,\]]+/g).flatMap(({ text, start }) =>
        findInListLine(element, line.substring(0, start + text.length), start)
    );
}

function findInParts(parts: SchemaElement[], line: string, from: number): EnumWord[] {
    const words = findParts(line, from);
    return parts.flatMap((part, index) =>
        part.type === SchemaElementTypes.ENUM && words[index]
            ? wordsOf(part.dataset, [words[index]])
            : []
    );
}

function wordsOf(identifier: string | undefined, words: Word[]): EnumWord[] {
    return words.map((word) => ({ identifier, word }));
}

// --- Mechanic lines ---

/**
 * `summon{mob=Zed}`, `randomskill{skills=Foo 1,Bar 2}`: the first word of each entry of the value
 * of an attribute whose Enum names Nodes, not the weight or amount after it. A word that is no name,
 * such as `Boss_<caster.var.x>` or a lone `-`, gives none.
 */
function findAttributeLinks(text: string, linesOf: LinesOfKey, nodes: NodesInUse): Link[] {
    // The regex finds the words after a `=` or a `,`, where an entry starts. The reader says which
    // of them are words of a value: none is a part of a longer word, or in quotes. A lone `-` is
    // not asked: the reader reads its list from the start again for each one.
    const values = [...text.matchAll(/[=,]\s*(?!-[\s,;}])([\w-]+)(?=[\s,;}])/g)].map((match) => ({
        name: match[1],
        start: match.index + match[0].length - match[1].length,
    }));
    const places = readMechanicLines(
        text,
        values.map(({ start }) => start),
        linesOf,
        nodes
    );
    return values.flatMap(({ name, start }, index) => {
        const here = places[index];
        const named = nameInEnum(here?.attribute?.attribute?.enum?.identifier, {
            text: name,
            start,
        });
        return here?.valueWordStart === start && named ? [enumLink('attribute', named)] : [];
    });
}

/**
 * `- skill:Name`, where a mechanic line names a mechanic: under a key of mechanic lines, or in an
 * inline skill list. A metaskill that is a Lambda Mechanic is a Link too. Read from the objects
 * of the text's Mechanic lines.
 */
function findSkillLinks(objects: LineObject[]): Link[] {
    return objects.flatMap(({ metaskill, end }) => {
        return metaskill
            ? [newLink('skill', ['metaskill'], metaskill, end - metaskill.length)]
            : [];
    });
}

/** `- incombat true cast Name`, on the lines of a key of conditions. The action is a whole word. */
function findConditionActionLinks(text: string, linesOf: LinesOfKey, nodes: NodesInUse): Link[] {
    const actions = getConditionActions().filter((action) =>
        drawsFromNodes(getArgumentEnum(action))
    );
    if (actions.length === 0) {
        return [];
    }
    const escaped = actions.map((action) => action.replace(/[^\w]/g, '\\$&'));
    const regex = new RegExp(`(?<=\\s)(${escaped.join('|')})[ \\t]+([\\w-]+)`, 'gi');
    const matches = [...text.matchAll(regex)];
    const places = readMechanicLines(
        text,
        matches.map((match) => match.index),
        linesOf,
        nodes
    );
    return matches.flatMap((match, index) => {
        if (places[index]?.lines !== 'condition') {
            return [];
        }
        const start = match.index + match[0].length - match[2].length;
        const named = nameInEnum(getArgumentEnum(match[1]), { text: match[2], start });
        return named ? [enumLink('conditionAction', named)] : [];
    });
}

// --- Placeholders and comments ---

/**
 * `<caster.stat.Name>`: each segment that names a Node, whether or not a file defines it, with the
 * Nodes in use, whose Lambda Mechanics a segment's Enum can list.
 */
function findPlaceholderLinks(text: string, nodes: NodesInUse): Link[] {
    return [...text.matchAll(/<([\w\-.]+)>/g)].flatMap((match) =>
        nodeNamesInPlaceholder(match[1], (name) => NAME.test(name), nodes).flatMap(
            ({ node, name, start }) => {
                const word = { text: name, start: match.index + 1 + start };
                const named = nameInEnum(node.caseName, word);
                return named ? [enumLink('placeholder', named)] : [];
            }
        )
    );
}

/**
 * `# @mob: A, B` names Nodes. So does `# @mob` above a key: `minion: Zed`. The kind is a whole
 * word, so `# @model: x` names none.
 */
function findCommentLinks(text: string): Link[] {
    const links: Link[] = [];
    // After the kind, before the `:`: a word joined by `-`, or a word after spaces or rows (the
    // key below the comment). Each part starts with a different character, so no text is read
    // twice: a long run of blank rows or letters takes no longer than its length.
    for (const match of text.matchAll(/@(\w+)(?:-[\w-]*\s*|\s+(?:[\w-]+\s*)?)?:(.+)/g)) {
        const kind = match[1];
        if (!isNodeKind(kind) || !opensCommentRow(text, match.index)) {
            continue;
        }
        const namesStart = match.index + match[0].length - match[2].length;
        for (const name of match[2].matchAll(/[^,\s][^,]*/g)) {
            const text = name[0].trimEnd();
            const start = namesStart + name.index;
            links.push(newLink('comment', [kind], text, start));
        }
    }
    return links;
}
