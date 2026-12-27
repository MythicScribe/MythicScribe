/**
 * What MythicMobs drops of a Mechanic line or a line of conditions with no error, and what the
 * Finding of it says. `mechanicLine.ts` reads the lines, and hands on the words and parentheses of
 * each.
 *
 * MythicMobs splits a line at each space that is in no braces and in no parentheses, and counts
 * every parenthesis of the line, also those in braces and in quotes. After one with no partner it
 * splits at no space, so the words there go. So does a word with no space before it, and so do the
 * braces that a blank parts from their mechanic. It cuts an inline list at each `-` outside braces
 * and quotes, and reads `&&` and `||` in parentheses only.
 */
import type { ObjectTypeId, Sign } from './datasets/objectTypes';
import type { TextPlace, Word } from './textPlaces';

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
export function droppedFor(parentheses: readonly Parenthesis[]): DroppedText[] {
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

/** A health, such as `>50%`, or a chance. A `<` with a `>` at its end is a placeholder. */
const HEALTH_OR_CHANCE = /^(?:[=>]|<(?!.*>$)|(?:\d*\.)?\d+$)/;

/** What joins two conditions, and the end of a text after which a condition is named. */
const OPERATOR = /^(?:&&|\|\|)/;
const BEFORE_NAME = /(?:&&|\|\||\()\s*$/;

/** What a word that says something to a condition starts with: its value or its action. */
const VALUE_OR_ACTION = /^[\w<>=.]/;

/** A name that braces can belong to: one with none, and in no group. */
const NAME = /^[^{}()[\]"]+$/;

/** The words and parentheses of one line: an entry, on its own or of an inline list. */
export class WordsOfLine {
    /** Where each word outside its braces starts. */
    private readonly words: number[] = [];
    /** Where a word starts after a tab, a `}` or a `)`: MythicMobs reads it as part of the last. */
    private readonly unsplit: number[] = [];
    private readonly parentheses: { parenthesis: Parenthesis; inBraces: boolean }[] = [];
    /** How many `(` outside braces are not closed yet. */
    private open = 0;
    /** Where the `&&` or `||` is that MythicMobs drops the rest of the line from. */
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
     * Reads the start of a word outside braces, or a sign there. `afterSpace`: whether MythicMobs
     * splits the line before it.
     */
    addWord(start: number, afterSpace: boolean): void {
        if (this.isCut) {
            return;
        }
        if (this.words.length > 0 && this.cutsAt(start)) {
            this.cutAt = start;
        } else if (afterSpace || this.words.length === 0) {
            this.words.push(start);
        } else if (/[})\t]/.test(this.text[start - 1])) {
            this.unsplit.push(start);
        }
    }

    /** Whether an operator that joins two conditions is there, in no parentheses. */
    private cutsAt(at: number): boolean {
        return (
            this.type === 'condition' &&
            this.open === 0 &&
            OPERATOR.test(this.text.substring(at, at + 2))
        );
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
        if (this.type !== 'mechanic' || last === undefined) {
            return;
        }
        const name = this.text.substring(last, start).trim();
        if (NAME.test(name) && (last === this.words[0] || this.signOf(name))) {
            this.dropped({
                start,
                end,
                message:
                    'There is a blank before these braces, so MythicMobs drops them and ' +
                    `\`${name}\` has no attributes. Write no blank before the \`{\`.`,
            });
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
            const isNamed =
                this.type === 'condition' &&
                BEFORE_NAME.test(this.text.substring(this.words[index - 1], start));
            const word = isNamed ? undefined : this.wordThatSays(start, groups);
            if (word) {
                open.forEach(({ lost }) => lost.push({ text: word.text, start }));
            }
        });
    }

    /** Drops what is from the operator in no parentheses to the end of the line. */
    private dropRest(end: number): void {
        if (this.cutAt === undefined) {
            return;
        }
        const operator = this.text.substring(this.cutAt, this.cutAt + 2);
        this.dropped({
            start: this.cutAt,
            end: this.cutAt + this.text.substring(this.cutAt, end).trimEnd().length,
            message:
                'MythicMobs joins conditions only in parentheses, so it drops all from this ' +
                `\`${operator}\` on. Write parentheses around it all, as in ` +
                `\`(day ${operator} night)\`.`,
        });
    }

    /** Drops each word that has no space before it. */
    private dropUnsplit(groups: [Parenthesis, Parenthesis][]): void {
        for (const start of this.unsplit) {
            const word = this.wordThatSays(start, groups);
            if (!word || (this.type === 'condition' && !VALUE_OR_ACTION.test(word.text))) {
                continue;
            }
            const [why, repair] =
                this.text[start - 1] === '\t'
                    ? ['a tab and no space', 'a space in place of the tab']
                    : ['no space', 'a space there'];
            this.dropped({
                start,
                end: word.end,
                message:
                    `\`${word.text}\` has ${why} before it, so MythicMobs drops it. ` +
                    `Write ${repair}.`,
            });
        }
    }

    /** Each `(` outside braces with the `)` there that closes it, as in `?(day && night)`. */
    private groups(): [Parenthesis, Parenthesis][] {
        const groups: [Parenthesis, Parenthesis][] = [];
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

    /**
     * The word at the offset, in no group, if it says something to the line, and where it ends
     * without its braces: after a mechanic, one with a sign, a chance or a health; after a
     * condition, its value, its action or the value of that.
     */
    private wordThatSays(
        start: number,
        groups: [Parenthesis, Parenthesis][]
    ): { text: string; end: number } | undefined {
        if (groups.some(([{ at }, closer]) => at < start && start < closer.at)) {
            return undefined;
        }
        const written = /^[^\s'"\]]*/.exec(this.text.substring(start))![0];
        const sign = this.signOf(written);
        const says =
            this.type === 'condition'
                ? !OPERATOR.test(written)
                : sign !== undefined || HEALTH_OR_CHANCE.test(written);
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
