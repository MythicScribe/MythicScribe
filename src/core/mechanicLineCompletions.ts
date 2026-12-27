/**
 * What can be written at a place of a Mechanic line: the objects of a line after its dash, the
 * conditions and their grammar, the signs that can follow an object, such as `?`, `@` and `~`, the
 * objects of a sign after it, metaskills, and the attributes of an object and their values. It
 * reads the place with `mechanicLine.ts` and `textPlaces.ts`, from plain text.
 */
import {
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
    type Range,
} from 'vscode-languageserver-types';
import {
    isOneWord,
    overWritten,
    retriggerCompletionsCommand,
    snippet,
} from '@core/completionCommands';
import { type ObjectTypeId, type Sign, SIGN_CHARACTERS } from '@core/datasets/objectTypes';
import type { FileTypeInfo } from '@core/fileType';
import {
    linesOfKeys,
    metaskillOf,
    metaskillPrefixOf,
    readMechanicLine,
    type MechanicLineHere,
    takesAnyMetaskill,
} from '@core/mechanicLine';
import type { NodesInUse } from '@core/mythicnodes/nodesInUse';
import { KeyNames } from '@core/schemas/keyNames';
import type { attributeAliasUsedInCompletions } from '@core/packageData';
import { getSettings } from '@core/settings';
import {
    endOfValue,
    entryInQuotes,
    hasNoBlank,
    isInComment,
    type Quote,
    rangesOf,
    rowAt,
    rowStart,
    spaceAfterDash,
    symbolBefore,
    writtenQuote,
} from '@core/textPlaces';
import { datasetsInUse } from '@core/datasets/datasetsInUse';

/** A request for completions at an offset of a text. */
class Request {
    /** The row of the cursor, without the quotes around its entry, if it has them. */
    readonly row: string;
    /** The same, up to the cursor. */
    readonly before: string;
    /** Whether the cursor is on no line: in a comment, or beside the quotes around an entry. */
    readonly isOutside: boolean;
    /** The quotes of YAML that its entry is in, if it is in some. */
    readonly quoteAround: Quote | undefined;
    private read = false;
    private mechanicLine: MechanicLineHere | undefined;

    constructor(
        readonly text: string,
        readonly offset: number,
        readonly fileType: FileTypeInfo | undefined,
        /** The character typed last; undefined when the user asked for completions. */
        readonly trigger: string | undefined,
        /** The Nodes in use: the metaskills and Lambda Mechanics that a line can name. */
        readonly nodes: NodesInUse,
        /** The columns of one indent in the editor. */
        readonly indent = 2
    ) {
        const start = rowStart(text, offset);
        const quotes = entryInQuotes(text, offset);
        if (quotes) {
            const dash = text.substring(start, quotes.start);
            this.row = dash + text.substring(quotes.start + 1, quotes.end - 1);
            this.before = dash + text.substring(quotes.start + 1, offset);
        } else {
            this.row = rowAt(text, offset);
            this.before = text.substring(start, offset);
        }
        this.quoteAround = quotes && (text[quotes.start] === '"' ? '"' : "'");
        this.isOutside =
            isInComment(text, offset) ||
            (quotes !== undefined && (offset <= quotes.start || quotes.end <= offset));
    }

    /** What is at the cursor on its Mechanic line, by the keys of the file type. */
    get here(): MechanicLineHere | undefined {
        if (!this.read) {
            this.mechanicLine = readMechanicLine(
                this.text,
                this.offset,
                linesOfKeys(this.fileType),
                this.nodes
            );
            this.read = true;
        }
        return this.mechanicLine;
    }

    /** The `count` characters before the cursor on its row, or nothing if it has fewer. */
    charsBefore(count: number): string {
        return this.before.length < count ? '' : this.before.slice(-count);
    }
}

/** A kind of place on a Mechanic line: the characters whose typing asks it, and what it offers. */
interface Part {
    triggers: string[];
    offer(request: Request): CompletionItem[] | undefined;
}

/**
 * The completions of the objects of a type, the Lambda Mechanics in use included, but for one of a
 * metaskill with a blank in its name, which ends at the blank there.
 */
function objectsOf(type: ObjectTypeId, nodes: NodesInUse): CompletionItem[] {
    const items = datasetsInUse().registries.of(type)?.completionsWith(nodes) ?? [];
    return items.filter(({ label }) => !metaskillPrefixOf(label) || hasNoBlank(label));
}

/**
 * The items of the names of objects, over what is written of the name from its start, prefix
 * included: `effect:geyser` over `effect:gey`. While what is written is one word to an editor, they
 * are the items as given, with no range: the Mechanics' are made and converted once.
 *
 * After `meta:`, a Lambda Mechanic goes over what follows it, without its own `skill:`: the `meta:`
 * stays as it is typed, and an editor, which offers an item only where its label matches what it
 * goes over, still offers `skill:Fire`.
 */
function overName(items: CompletionItem[], { text, offset }: Request, start: number) {
    const written = text.substring(start, offset);
    if (isOneWord(written)) {
        return items;
    }
    const typed = metaskillPrefixOf(written);
    const whole: CompletionItem[] = [];
    const afterTyped: CompletionItem[] = [];
    for (const item of items) {
        const own = typed && metaskillPrefixOf(item.label);
        if (own && own !== typed) {
            const insertText = (item.insertText ?? item.label).slice(own.length);
            afterTyped.push({ ...item, insertText });
        } else {
            whole.push(item);
        }
    }
    return [
        ...overWritten(whole, text, start, offset),
        ...overWritten(afterTyped, text, start + (typed?.length ?? 0), offset),
    ];
}

/**
 * The Object type of the lines that the cursor is on, if an entry of theirs is an object after the
 * dash, and not a whole sentence of them, as one of conditions is.
 */
function objectLines(here: MechanicLineHere | undefined): ObjectTypeId | undefined {
    return here?.lines === 'condition' ? undefined : here?.lines;
}

/**
 * After the dash of an entry, the objects of the list's type, or those that a list in a value
 * holds, over what is written of the name. Asked right after the dash, each puts a space before
 * itself.
 */
const objectsOfLine: Part = {
    triggers: ['-', ' '],
    offer(request) {
        const here = request.here;
        const lines = objectLines(here);
        if (!here || !lines) {
            return undefined;
        }
        const space = spaceAfterDash(request.row, request.before);
        if (
            space === undefined ||
            (request.trigger !== undefined && request.charsBefore(2) !== '- ')
        ) {
            return undefined;
        }
        const object = here.on === 'object' ? here.object : undefined;
        const items = objectsOf(object?.type ?? lines, request.nodes);
        if (space === '') {
            return overName(items, request, object?.start ?? request.offset);
        }
        const range = rangesOf(request.text)(request.offset, request.offset);
        return items.map((item) => ({
            ...item,
            textEdit: { range, newText: space + (item.insertText ?? item.label) },
        }));
    },
};

/** An item that writes a sign, or the rest of one, and asks for completions again. */
function signItem(label: string, { meaning }: Sign, detail?: string): CompletionItem {
    return {
        label,
        kind: CompletionItemKind.Function,
        detail,
        ...(meaning && { documentation: meaning }),
        command: retriggerCompletionsCommand,
    };
}

/** The signs that can start an object after the first of the entry that the cursor is in. */
function signsHere({ lines, list }: MechanicLineHere): Sign[] {
    const type = list?.type ?? lines;
    return type === undefined ? [] : datasetsInUse().objectTypes.signsThatFollow(type);
}

/**
 * The types of the Triggers that the key above the line runs on, by the `triggers` of its Option in
 * the Schema of the file: none when it runs on no Trigger.
 */
function triggerTypesHere({ here, fileType }: Request): string[] | undefined {
    if (here?.key === undefined || !fileType) {
        return undefined;
    }
    const found = new KeyNames(fileType.triggerTypes.keys()).find(here.key);
    return found && fileType.triggerTypes.get(found.name);
}

/**
 * After an object of a mechanic line and a space, the signs that can start the next one: each that
 * no shorter one of its type starts. A type that an entry has at most one of, as a targeter, is
 * offered until the entry has one, and only before an object of a type that it can have more of, as
 * a condition. A trigger is offered where the key above runs on Triggers.
 */
const nextOfLine: Part = {
    triggers: [' '],
    offer(request) {
        const here = request.here;
        if (!here?.lines || here.groupSign || request.charsBefore(1) !== ' ') {
            return undefined;
        }
        const objects = here.on === 'line' ? (here.objects ?? []) : [];
        if (objects.length === 0) {
            return undefined;
        }
        const { objectTypes } = datasetsInUse();
        const following = objects.flatMap(({ sign, groupSign }) => (sign ?? groupSign)?.type ?? []);
        const isOffered = (type: ObjectTypeId) =>
            (!objectTypes.isOnce(type) ||
                following.every((other) => objectTypes.isOnce(other) && other !== type)) &&
            (type !== 'trigger' || triggerTypesHere(request) !== undefined);
        const signs = signsHere(here).filter(({ type }) => isOffered(type));
        return signs
            .filter(
                ({ sign, type }) =>
                    !signs.some(
                        (other) =>
                            other.type === type &&
                            other.sign !== sign &&
                            sign.startsWith(other.sign)
                    )
            )
            .map((sign) =>
                signItem(
                    sign.sign,
                    sign,
                    `Add ${objectTypes.oneOf(sign.type)} to the ${objectTypes.titleOf(here.list?.type ?? here.lines!)} line`
                )
            );
    },
};

/**
 * The metaskills of the Nodes in use, each with the snippet text after its name. One with a blank
 * in its name is left out: MythicMobs would read the first word alone.
 */
function metaskills(after: string, nodes: NodesInUse): CompletionItem[] {
    return [...nodes.namedNodesOf('metaskill').keys()]
        .filter(hasNoBlank)
        .map((name) => snippet(name, name + after));
}

/**
 * The grammar of a line of conditions, such as `- incombat true && ( onground || inwater )`:
 * after the dash, a bracket or an operator, a condition or a bracket; after a condition, an
 * action or an operator; after an action, an operator, or the metaskill that it takes. An operator
 * goes in brackets alone: outside of them, MythicMobs drops it and all that follows.
 */
const conditionsOfLine: Part = {
    triggers: ['-', ' ', '(', '|', '&', ')'],
    offer(request) {
        if (request.here?.lines !== 'condition') {
            return undefined;
        }
        const charsBefore = request.charsBefore(2);
        if (charsBefore.length === 0 || charsBefore[1] === '{') {
            return undefined;
        }
        if (['- ', '( ', '| ', '& '].includes(charsBefore)) {
            return [...brackets(request.row), ...objectsOf('condition', request.nodes)];
        }
        return afterCondition(request);
    },
};

/**
 * The same grammar in a group after a sign on another line, such as `?(incombat && onground)`: also
 * right after a bracket, and over what is written of the name of a condition.
 */
const conditionsOfGroup: Part = {
    triggers: [' ', '('],
    offer(request) {
        const { here, offset, nodes } = request;
        if (!here?.groupSign || !here.lines || here.lines === 'condition') {
            return undefined;
        }
        if (here.on !== 'object' || !here.object) {
            return afterCondition(request);
        }
        const conditions = objectsOf(here.groupSign.type, nodes);
        return here.object.start < offset
            ? overName(conditions, request, here.object.start)
            : [...brackets(request.row), ...conditions];
    },
};

/**
 * After a condition and a space, the actions, and in open brackets the operators; after an action,
 * these, or the metaskill that it takes.
 */
function afterCondition({ before, here, nodes }: Request): CompletionItem[] | undefined {
    const word = lastWord(before);
    const { conditionActions } = datasetsInUse();
    const operators = here?.isInParentheses ? OPERATORS : [];
    if (conditionActions.has(word)) {
        return takesAnyMetaskill(conditionActions.argumentEnum(word))
            ? metaskills(' $0', nodes)
            : operators;
    }
    if (/[)}] $/.test(before) || endsWithCondition(before)) {
        return [
            ...conditionActions.names().map((action) => snippet(action, `${action} $0`)),
            ...operators,
        ];
    }
    return undefined;
}

/** The last word of a text, between blanks. */
function lastWord(text: string): string {
    const words = text.trim().split(/\s+/);
    return words[words.length - 1];
}

/**
 * Whether `text` ends with a condition and a space: a word, perhaps with braces after it. The
 * same texts as `/\w+(\{.*\})?\s$/`, in one pass where that regex rescans the text from every word.
 */
function endsWithCondition(text: string): boolean {
    return /\w\s$/.test(text) || (/\}\s$/.test(text) && /\w\{/.test(text.slice(0, -2)));
}

/** An open bracket, and a closing one if the row opens more than it closes. */
function brackets(row: string): CompletionItem[] {
    const items = [snippet('(', '( $0 )')];
    const count = (char: string) => row.split(char).length - 1;
    if (count('(') > count(')')) {
        items.push(snippet(')', ') $0'));
    }
    return items;
}

const OPERATORS = [snippet('&&', '&& $0'), snippet('||', '|| $0')];

/**
 * Whether the cursor is after one of the symbols: just after it when it was typed, else before the
 * word that follows it, looking up to `depth` rows above.
 */
function isAfter(request: Request, symbols: string[], depth = 0): boolean {
    return symbols.includes(symbolBefore(request.text, request.offset, request.trigger, depth));
}

/** The Triggers of the types that the key above runs on. */
function triggersHere(request: Request): CompletionItem[] | undefined {
    const types = triggerTypesHere(request);
    return (
        types &&
        datasetsInUse()
            .registries.of('trigger')
            ?.getMechanics()
            .filter((trigger) => trigger.implements?.some((type) => types.includes(type)))
            .flatMap((trigger) =>
                trigger.name.map((name) => ({
                    ...snippet(name, `${name} $0`),
                    detail: `${trigger.description}`,
                }))
            )
    );
}

/**
 * After a sign, such as `@`, the objects of its type, and the rest of each longer sign that starts
 * with it, as `~` after `?`: where the type can follow the first object of the entry, or where its
 * sign counts in a value. Each object goes over what is written of the name.
 */
const objectsOfSign: Part = {
    triggers: [...SIGN_CHARACTERS],
    offer(request) {
        const { here, offset } = request;
        const object = here?.on === 'object' ? here.object : undefined;
        if (!here?.lines || !object?.sign || offset < object.start) {
            return undefined;
        }
        const { sign, type } = object.sign;
        // `objects` is of an entry: a value has none.
        const signs = here.objects ? signsHere(here) : datasetsInUse().objectTypes.signsInValues();
        if (!signs.some((other) => other.sign === sign)) {
            return undefined;
        }
        const longer = signs
            .filter(
                (other) =>
                    offset === object.start && other.sign !== sign && other.sign.startsWith(sign)
            )
            .map((other) => ({
                ...signItem(other.sign.substring(sign.length), other),
                sortText: '0',
            }));
        const objects = type === 'trigger' ? triggersHere(request) : objectsOf(type, request.nodes);
        return objects && [...longer, ...overName(objects, request, object.start)];
    },
};

/** The item of a list in a value, by the Object type of its entries: `AI Goals` for an `AI goal`. */
function listItem(type: ObjectTypeId | undefined): { label: string; detail: string } {
    if (type === undefined || type === 'mechanic') {
        return INLINE_METASKILL;
    }
    const { objectTypes } = datasetsInUse();
    return {
        label: `${objectTypes.headingOf(type)}s`,
        detail: `Generate the syntax for a list of ${objectTypes.titleOf(type)}s`,
    };
}
const INLINE_METASKILL = {
    label: 'Inline Metaskill',
    detail: 'Generate the syntax for an inline metaskill',
};

/**
 * Whether the list at the cursor can hold objects. The list of an attribute that no Dataset knows,
 * and that of one with no Enum, as some that hold a metaskill are in the Datasets, can on a mechanic
 * line alone, not on an AI goal, AI target or consume effect.
 */
function canHoldObjects({ lines, list }: MechanicLineHere): boolean {
    if (list?.type && list.attribute) {
        return true;
    }
    return lines === 'mechanic' && !(list?.attribute?.enumName ?? list?.attribute?.enum);
}

/**
 * After `=[` on a mechanic line, the list that the attribute holds, such as an inline metaskill or
 * conditions, on rows of its own one level deeper by the editor's indent, and after the `[` of
 * `cast [` in a condition, an inline metaskill. The editor puts the rows after the first at the
 * indent of the row.
 */
const inlineList: Part = {
    triggers: ['['],
    offer(request) {
        const here = request.here;
        const opensCast = here?.list?.isCast && request.charsBefore(1) === '[';
        if (
            !here ||
            !objectLines(here) ||
            !(request.charsBefore(2) === '=[' || opensCast) ||
            !canHoldObjects(here)
        ) {
            return undefined;
        }
        const { label, detail } = listItem(here.list?.type);
        const indentation = ' '.repeat(request.indent);
        return [{ ...snippet(label, `\n${indentation}- $0\n${indentation}`), detail }];
    },
};

/** After `skill:` or `meta:` on a mechanic line, the metaskills. */
const metaskillsOfSkill: Part = {
    triggers: [':'],
    offer(request) {
        if (!request.before.endsWith(':')) {
            return undefined;
        }
        // `- skill:` alone on its row is a YAML key: the line is read without its `:`.
        const { text, offset } = request;
        const withoutColon = text.substring(0, offset - 1) + text.substring(offset);
        const here = readMechanicLine(
            withoutColon,
            offset - 1,
            linesOfKeys(request.fileType),
            request.nodes
        );
        const name = here?.on === 'object' ? here.object?.name : undefined;
        // The whole name before the `:` is the prefix: it names a metaskill yet to be written.
        const afterPrefix = name !== undefined && metaskillOf(`${name}:`) === '';
        return here?.lines === 'mechanic' && afterPrefix
            ? metaskills('{$0}', request.nodes)
            : undefined;
    },
};

/**
 * The name an attribute's completion inserts, and the names its label lists, by the setting
 * `attributeAliasUsedInCompletions`. Undefined for an attribute with no names.
 */
function attributeNames(
    names: string[],
    setting: attributeAliasUsedInCompletions | undefined
): { inserted: string; listed: string[] } | undefined {
    if (names.length === 0) {
        return undefined;
    }
    const pick =
        setting === 'shorter'
            ? (a: string, b: string) => (a.length < b.length ? a : b)
            : setting === 'longer'
              ? (a: string, b: string) => (a.length > b.length ? a : b)
              : undefined;
    if (!pick) {
        return { inserted: names[0], listed: [...names] };
    }
    const inserted = names.reduce((chosen, name) => pick(chosen, name), names[0]);
    return { inserted, listed: [inserted, ...names.filter((name) => name !== inserted)] };
}

/** After the brace of an object or a `;` in its braces, the attributes of the object. */
const attributes: Part = {
    triggers: ['{', ';'],
    offer(request) {
        if (!isAfter(request, ['{', ';'], 1) || isDoubledSemicolon(request)) {
            return undefined;
        }
        if (request.charsBefore(2) === '- ') {
            return undefined;
        }
        const here = request.here;
        const mechanic = here?.on === 'attribute' ? here.object?.mechanic : undefined;
        if (!mechanic) {
            return undefined;
        }
        const setting = getSettings().attributeAliasUsedInCompletions();
        return mechanic.getAttributes().flatMap((attribute, index) => {
            const names = attributeNames(attribute.name, setting);
            if (!names) {
                return [];
            }
            const item: CompletionItem = {
                label: names.listed.join(', '),
                kind: CompletionItemKind.Field,
                detail: `${attribute.description}`,
                insertText: `${names.inserted}=`,
                insertTextFormat: InsertTextFormat.Snippet,
                sortText: `${10000 + index}`,
            };
            if (attribute.enum) {
                item.command = retriggerCompletionsCommand;
            }
            return [item];
        });
    },
};

/**
 * Whether what is written from the start of a word to the offset can be of a value of an Enum: it
 * is after a `=`, a `,` or a quote just after one, and holds no character that ends a value.
 */
function isOfValue({ text, offset, quoteAround }: Request, start: number): boolean {
    const before = text.substring(rowStart(text, start), start);
    const opening = (['"', "'"] as const)
        .map((quote) => writtenQuote(quote, quoteAround))
        .find((quote) => before.endsWith(quote));
    const beforeQuote = opening ? before.slice(0, -opening.length) : before;
    // Between the two `'` of a quote, the word has yet to start.
    return start <= offset && /[=,]$/.test(beforeQuote) && endOfValue(text, start) >= offset;
}

/**
 * After the `=` of an attribute or a `,` in its value, the values of its Enum, over what is written
 * of the value.
 */
const attributeValues: Part = {
    triggers: ['=', ','],
    offer(request) {
        const { here, text, offset } = request;
        const values = here?.on === 'value' ? here.attribute?.attribute?.enum : undefined;
        const start = here?.valueWordStart ?? offset;
        if (!values || !isOfValue(request, start)) {
            return undefined;
        }
        const items = [...values.getDataset(request.nodes)].map(([value, { description }]) => ({
            label: value,
            kind: CompletionItemKind.Enum,
            detail: description,
        }));
        return overWritten(items, text, start, offset);
    },
};

/** Whether the cursor is after a second `;` in the braces of an object, or a `;` after the brace. */
function isDoubledSemicolon(request: Request): boolean {
    return (
        ['{;', ';;'].includes(request.charsBefore(2)) &&
        isAfter(request, [';'], 1) &&
        request.here?.on === 'attribute'
    );
}

/**
 * The `;` to delete before the completions answer, if the cursor is after a second `;` in the
 * braces of an object, or after a `;` just after the brace: the extension deletes it, then asks
 * for completions again.
 */
export function doubledSemicolonAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    trigger: string | undefined,
    nodes: NodesInUse
): Range | undefined {
    const request = new Request(text, offset, fileType, trigger, nodes);
    if (request.isOutside || !isDoubledSemicolon(request)) {
        return undefined;
    }
    return rangesOf(text)(offset - 1, offset);
}

const parts: Part[] = [
    objectsOfLine,
    conditionsOfLine,
    conditionsOfGroup,
    nextOfLine,
    objectsOfSign,
    inlineList,
    metaskillsOfSkill,
    attributes,
    attributeValues,
];

/** Every character whose typing asks for the completions of a Mechanic line. */
export const mechanicLineTriggerCharacters = [...new Set(parts.flatMap((part) => part.triggers))];

/**
 * What can be written at the offset of a Mechanic line of the text, in a file of the type: the
 * items of each kind of place that the typed character asks, or of all when the user asked.
 * Undefined when none answers.
 */
export function mechanicLineCompletionsAt(
    text: string,
    offset: number,
    fileType: FileTypeInfo | undefined,
    trigger: string | undefined,
    nodes: NodesInUse,
    place: { indent?: number } = {}
): CompletionItem[] | undefined {
    const request = new Request(text, offset, fileType, trigger, nodes, place.indent);
    if (request.isOutside) {
        return undefined;
    }
    let items: CompletionItem[] | undefined;
    for (const part of parts) {
        if (trigger !== undefined && !part.triggers.includes(trigger)) {
            continue;
        }
        const offered = part.offer(request);
        if (offered) {
            items = [...(items ?? []), ...offered];
        }
    }
    return items;
}
