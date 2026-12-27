/**
 * What MythicMobs drops of a Mechanic line or a line of conditions with no error, and what the
 * Finding of it says. `mechanicLine.ts` reads the lines, and hands on the words and parentheses of
 * each.
 *
 * MythicMobs splits a line at each space that is in no braces and in no parentheses, and counts
 * every parenthesis of the line, also those in braces and in quotes. After one with no partner it
 * splits at no space, so the words there go. So does a word with no space before it, and so do the
 * braces that a blank parts from their mechanic. It cuts an inline list at each `-` outside braces
 * and quotes, and reads `&&` and `||` in parentheses only: one with none ends a line of conditions,
 * and is a word that says nothing on a Mechanic line, as is a condition after it. Before all that it
 * pairs up the quotes of the line, and takes all that is after one with no partner for a text.
 */
import type { ObjectTypeId, Sign } from './datasets/objectTypes';
import type { LoneQuote } from './lineQuotes';
import {
    blanksReadBefore,
    commentAfter,
    type Quote,
    rowEnd,
    type TextOfLines,
    type TextPlace,
    type Word,
    writtenQuote,
} from './textPlaces';

/** A stretch of a line that MythicMobs drops, or that makes it drop others, and why. */
export interface DroppedText extends TextPlace {
    message: string;
}

/**
 * A parenthesis, and the words that MythicMobs drops for it: of the line it is in, and of each line
 * around that, as the one that an inline skill is written in.
 */
export interface Parenthesis {
    char: '(' | ')';
    at: number;
    lost: Word[];
}

/** The Object types whose lines MythicMobs splits outside parentheses: any other, at each space. */
export function countsParentheses(type: ObjectTypeId | undefined): boolean {
    return type === 'mechanic' || type === 'condition';
}

/** The parentheses that make MythicMobs drop a word, in the order of the text. */
export function droppedByParentheses(parentheses: readonly Parenthesis[]): DroppedText[] {
    return parentheses
        .filter(({ lost }) => lost.length > 0)
        .map(({ char, at, lost }) => {
            const words = [...lost].sort((a, b) => a.start - b.start);
            const repair = char === '(' ? 'Write a `)` after it' : 'Write a `(` before it';
            return {
                start: at,
                end: at + 1,
                message:
                    `This \`${char}\` has no partner, so MythicMobs drops what comes after it: ` +
                    `${words.map(({ text }) => `\`${text}\``).join(', ')}. ` +
                    `${repair}, or remove it: quotes do not help.`,
            };
        });
}

/** The Object types whose lines MythicMobs pairs up the quotes of: to any other, one is a letter. */
export function pairsQuotes(type: ObjectTypeId | undefined): boolean {
    return countsParentheses(type) || type === 'aigoal' || type === 'aitarget';
}

/** What a quote with no partner makes MythicMobs drop, on a line of the text. */
export function droppedByQuote(text: TextOfLines, lone: LoneQuote): DroppedText {
    const { start, end, quote, around } = lone;
    const cutEntry = entryCutAfter(text, lone);
    const [why, repair] =
        cutEntry === undefined
            ? [
                  '',
                  quote === '"'
                      ? 'Close it, or write `<&dq>`.'
                      : `Put the text in \`${writtenQuote('"', around)}\`, or write \`<&sq>\`.`,
              ]
            : [
                  'as the ` #` after it starts a comment, ',
                  `Put the whole entry in ${otherQuotes(quote, cutEntry)}, or write no blank ` +
                      'before the `#`.',
              ];
    return {
        start,
        end,
        message:
            `This \`${quote}\` has no partner, ${why}so MythicMobs reads the rest of the line as a ` +
            `text. ${repair}`,
    };
}

/**
 * The entry of a quote with no partner up to the end of its row, if a comment on that row has the
 * partner: the author takes the ` #` for a part of the text. Not after a `}`, where the text has ended,
 * nor in an entry in the quotes of YAML, where the comment is after them.
 */
function entryCutAfter(
    text: TextOfLines,
    { end: from, quote, around, entryStart }: LoneQuote
): string | undefined {
    const comment = around ? undefined : commentAfter(text, from);
    const end = rowEnd(text.written, from);
    return comment !== undefined &&
        !text.written.substring(from, comment).includes('}') &&
        text.written.substring(comment, end).includes(quote)
        ? text.written.substring(entryStart, end)
        : undefined;
}

/** The quotes of YAML to put around an entry that has the quote, and how to write those it has. */
function otherQuotes(quote: Quote, entry: string): string {
    const other = quote === '"' ? "'" : '"';
    const inside = entry.includes(other)
        ? `, with \`${writtenQuote(other, other)}\` for each \`${other}\` in it`
        : '';
    return `\`${other}\`${inside}`;
}

/** A health, such as `>50%`, or a chance. A `<` with a `>` at its end is a placeholder. */
const HEALTH_OR_CHANCE = /^(?:[=>]|<(?!.*>$)|(?:\d*\.)?\d+$)/;

/** What joins two conditions, and the end of a text after which a condition is named. */
const OPERATOR = /^(?:&&|\|\|)/;
const BEFORE_NAME = /(?:&&|\|\||\()\s*$/;

/** What a word that says something to a condition starts with: its value or its action. */
const VALUE_OR_ACTION = /^[\w<>=.]/;

/** A name that braces can belong to: one with none, and in no group. */
const NAME = /^[^{}()[\]"]+$/;

/** A `(` outside braces and the `)` that closes it. */
type Group = [opener: Parenthesis, closer: Parenthesis];

function isIn([opener, closer]: Group, at: number): boolean {
    return opener.at < at && at < closer.at;
}

/**
 * Those of the open parentheses in the braces of a group that drop a condition of it: MythicMobs
 * splits the group at no `&&` or `||` until their partner in other braces. With no partner there,
 * it reads no group at all, and says so.
 */
function loneOnesOf(
    group: Group,
    open: readonly Parenthesis[],
    lone: readonly Parenthesis[]
): Parenthesis[] {
    const chars = lone.filter(({ at }) => isIn(group, at)).map(({ char }) => char);
    const isEven = chars.filter((char) => char === '(').length * 2 === chars.length;
    return isEven ? open.filter(({ at }) => isIn(group, at)) : [];
}

/**
 * Why braces are not of the name before them, from the blanks between the two, as YAML reads them:
 * to MythicMobs, only a space ends a name.
 */
function whyLoose(name: string, blanks: string): string {
    if (blanks.startsWith(' ')) {
        return (
            'There is a blank before these braces, so MythicMobs drops them and ' +
            `\`${name}\` has no attributes.`
        );
    }
    const [blank, article] = blanks.startsWith('\n') ? ['empty row', 'an'] : ['tab', 'a'];
    return (
        `To MythicMobs, the ${blank} before these braces is a part of the name, and it knows ` +
        `no \`${name}\` with ${article} ${blank}.`
    );
}

/** The name of a condition in a group, after each `(` that is just before it. */
const NAME_IN_GROUP = /^(\(*)([^\s{}[()]*)/;

/** The words and parentheses of one line: an entry, on its own or of an inline list. */
export class WordsOfLine {
    /** Where each word outside its braces starts. */
    private readonly words: number[] = [];
    /**
     * Where a word starts after a tab, a blank row, a `}` or a `)`, and the blanks before it:
     * MythicMobs reads it as part of the last.
     */
    private readonly unsplit: { start: number; blanks: string }[] = [];
    private readonly parentheses: { parenthesis: Parenthesis; inBraces: boolean }[] = [];
    /** How many `(` outside braces are not closed yet. */
    private open = 0;
    /** Where the `&&` or `||` is that MythicMobs drops what is read from. */
    private cutAt?: number;

    constructor(
        private readonly text: string,
        private readonly type: ObjectTypeId | undefined,
        /** The signs that count in the line. */
        private readonly signs: readonly Sign[],
        /** Takes what the line drops by itself: what a parenthesis drops is in its `lost`. */
        private readonly dropped: (dropped: DroppedText) => void
    ) {}

    /** Whether MythicMobs drops what is read now: what is after an operator in no parentheses. */
    get isCut(): boolean {
        return this.cutAt !== undefined;
    }

    /**
     * Reads the start of a word outside braces, or a sign there. `blanks`: those before it, as
     * `blanksReadBefore` gives them. MythicMobs splits the line at each space.
     */
    addWord(start: number, blanks: string): void {
        const isSplit = blanks.endsWith(' ');
        if (this.isCut) {
            if (!isSplit || !this.goesOnAt(start)) {
                return;
            }
            this.dropRest(start);
            this.cutAt = undefined;
        }
        if (this.words.length > 0 && this.cutsAt(start, blanks)) {
            this.cutAt = start;
        } else if (isSplit || this.words.length === 0) {
            this.words.push(start);
        } else if (blanks !== '' || /[})]/.test(this.text[start - 1])) {
            this.unsplit.push({ start, blanks });
        }
    }

    /**
     * Whether an operator that joins two conditions is there, in no parentheses. On a Mechanic line,
     * one with no blank before it is after a word with a sign: not in the argument of a `delay`.
     */
    private cutsAt(at: number, blanks: string): boolean {
        return (
            this.open === 0 &&
            OPERATOR.test(this.text.substring(at, at + 2)) &&
            (this.type === 'condition' ||
                blanks !== '' ||
                this.signOf(this.writtenAt(this.words.at(-1)!)) !== undefined)
        );
    }

    /** Whether the word there says something to a Mechanic line, after an operator too. */
    private goesOnAt(start: number): boolean {
        const word = this.writtenAt(start);
        return this.type === 'mechanic' && this.open === 0 && this.saysToMechanic(word);
    }

    /** `inBraces`: also in quotes, or in anything else that hides its blanks. */
    addParenthesis(parenthesis: Parenthesis, inBraces: boolean): void {
        this.parentheses.push({ parenthesis, inBraces });
        if (!inBraces) {
            this.open = parenthesis.char === '(' ? this.open + 1 : Math.max(0, this.open - 1);
        }
    }

    /**
     * Reads braces that are of no object, as a blank is before them. MythicMobs drops those after a
     * mechanic or after a word with a sign. Those after a condition in a list of them are its own,
     * and are not read here.
     */
    addLooseBraces(start: number, end: number): void {
        const last = this.words.filter((word) => word < start).at(-1);
        if (this.type !== 'mechanic' || this.isCut || last === undefined) {
            return;
        }
        const name = this.text.substring(last, start).trim();
        if (NAME.test(name) && (last === this.words[0] || this.signOf(name))) {
            const why = whyLoose(name, blanksReadBefore(this.text, start));
            this.dropped({ start, end, message: `${why} Write no blank before the \`{\`.` });
        }
    }

    /**
     * Reads a word of an inline list, up to its braces. A `-` in it starts an entry to MythicMobs:
     * one at its start or its end is not in a name or an argument, and one in `'` does not count.
     */
    addWordOfList({ text, start }: Word): void {
        const cut = /^[^']*?[^'-](?=-+[^-])/.exec(text);
        if (this.isCut || !cut || text.startsWith('<#>')) {
            return;
        }
        const entries = text
            .split('-')
            .filter((entry) => entry !== '')
            .map((entry) => `\`${entry}\``);
        const last = entries.pop();
        const otherwise =
            this.type === 'mechanic'
                ? ', also as the name of a metaskill, or write the entry in a metaskill and call ' +
                  'that one here'
                : '';
        const at = start + cut[0].length;
        this.dropped({
            start: at,
            end: at + 1,
            message:
                'MythicMobs starts an entry of an inline list at each `-` outside braces, so it ' +
                `cuts \`${text}\` into ${entries.join(', ')} and ${last}. ` +
                `Write it with no \`-\`${otherwise}.`,
        });
    }

    /** Ends the line there, and gives each parenthesis with no partner the words that it loses. */
    end(at: number): void {
        const groups = this.groups();
        this.dropRest(at);
        this.dropUnsplit(groups);
        const inGroups = new Set([...groups].flat());
        const lone = this.parentheses
            .map(({ parenthesis }) => parenthesis)
            .filter((parenthesis) => !inGroups.has(parenthesis));
        /** Those that no later one has made up for: MythicMobs only counts them. */
        const open: Parenthesis[] = [];
        let next = 0;
        this.words.forEach((start, index) => {
            for (; next < lone.length && lone[next].at < start; next++) {
                if (open.length > 0 && open[0].char !== lone[next].char) {
                    open.pop();
                } else {
                    open.push(lone[next]);
                }
            }
            if (open.length === 0) {
                return;
            }
            const isNamed = BEFORE_NAME.test(this.text.substring(this.words[index - 1], start));
            // A group ends after those in it: the last is around them all.
            const group = isNamed && groups.filter((group) => isIn(group, start)).at(-1);
            if (group) {
                const [, opening, name] = NAME_IN_GROUP.exec(this.text.substring(start))!;
                if (name !== '') {
                    const lost = { text: name, start: start + opening.length };
                    loneOnesOf(group, open, lone).forEach((parenthesis) =>
                        parenthesis.lost.push(lost)
                    );
                }
                return;
            }
            const word =
                isNamed && this.type === 'condition' ? undefined : this.wordThatSays(start, groups);
            if (word) {
                open.forEach(({ lost }) => lost.push({ text: word.text, start }));
            }
        });
    }

    /**
     * Drops what is from the operator in no parentheses to there: the rest of a line of conditions,
     * or a condition with no sign on a Mechanic line, where an operator alone does no harm.
     */
    private dropRest(end: number): void {
        if (this.cutAt === undefined) {
            return;
        }
        const operator = this.text.substring(this.cutAt, this.cutAt + 2);
        const rest = this.text.substring(this.cutAt, end).trimEnd();
        const isOfConditions = this.type === 'condition';
        if (!isOfConditions && /^[&|\s]*$/.test(rest)) {
            return;
        }
        this.dropped({
            start: this.cutAt,
            end: this.cutAt + rest.length,
            message: isOfConditions
                ? 'MythicMobs joins conditions only in parentheses, so it drops all from this ' +
                  `\`${operator}\` on. Write parentheses around it all, as in ` +
                  `\`(day ${operator} night)\`.`
                : 'MythicMobs joins conditions only in parentheses, so it drops ' +
                  `\`${rest.replace(/\s+/g, ' ')}\`. Write parentheses around them all, after the ` +
                  `sign, as in \`?(day ${operator} night)\`.`,
        });
    }

    /** Drops each word that has no space before it. */
    private dropUnsplit(groups: Group[]): void {
        for (const { start, blanks } of this.unsplit) {
            const word = this.wordThatSays(start, groups);
            if (!word || (this.type === 'condition' && !VALUE_OR_ACTION.test(word.text))) {
                continue;
            }
            const [why, repair] = blanks.endsWith('\t')
                ? ['a tab and no space', 'Write a space in place of the tab']
                : blanks === ''
                  ? ['no space', 'Write a space there']
                  : ['an empty row', 'Remove that row'];
            this.dropped({
                start,
                end: word.end,
                message:
                    `\`${word.text}\` has ${why} before it, so MythicMobs drops it. ` +
                    `${repair}.`,
            });
        }
    }

    /** Each `(` outside braces with the `)` there that closes it, as in `?(day && night)`. */
    private groups(): Group[] {
        const groups: Group[] = [];
        const open: Parenthesis[] = [];
        for (const { parenthesis, inBraces } of this.parentheses) {
            if (inBraces) {
                continue;
            }
            if (parenthesis.char === '(') {
                open.push(parenthesis);
            } else if (open.length > 0) {
                groups.push([open.pop()!, parenthesis]);
            }
        }
        return groups;
    }

    private signOf(word: string): string | undefined {
        return this.signs.find(({ sign }) => word.startsWith(sign))?.sign;
    }

    /** The word at the offset, up to a blank, a quote, also one written `\\"`, or a `]`. */
    private writtenAt(start: number): string {
        return /^(?:[^\s'"\]\\]|\\(?!"))*/.exec(this.text.substring(start))![0];
    }

    private saysToMechanic(word: string): boolean {
        return this.signOf(word) !== undefined || HEALTH_OR_CHANCE.test(word);
    }

    /**
     * The word at the offset, in no group, if it says something to the line, and where it ends
     * without its braces: after a mechanic, one with a sign, a chance or a health; after a
     * condition, its value, its action or the value of that.
     */
    private wordThatSays(
        start: number,
        groups: Group[]
    ): { text: string; end: number } | undefined {
        if (groups.some((group) => isIn(group, start))) {
            return undefined;
        }
        const written = this.writtenAt(start);
        const sign = this.signOf(written);
        const says =
            this.type === 'condition' ? !OPERATOR.test(written) : this.saysToMechanic(written);
        if (!says) {
            return undefined;
        }
        const group = sign && groups.find(([{ at }]) => at === start + sign.length);
        const word = group
            ? this.text.substring(start, group[1].at + 1)
            : /^[^{}[()]*/.exec(written)![0];
        return word === ''
            ? undefined
            : { text: word.replace(/\s+/g, ' '), end: start + word.length };
    }
}
