/**
 * What MythicMobs drops of a Mechanic line or a line of conditions with no error, and what the
 * Finding of it says. `mechanicLine.ts` reads the lines, and hands on the words and parentheses of
 * each.
 *
 * MythicMobs splits a line at each space that is in no braces and in no parentheses, and counts
 * every parenthesis of the line, also those in braces and in quotes. After one with no partner it
 * splits at no space, so the words there go.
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

/** The words and parentheses of one line: an entry, on its own or of an inline list. */
export class WordsOfLine {
    /** Where each word outside its braces starts. */
    private readonly words: number[] = [];
    private readonly parentheses: { parenthesis: Parenthesis; inBraces: boolean }[] = [];

    constructor(
        private readonly text: string,
        private readonly type: ObjectTypeId | undefined,
        /** The signs that count in the line. */
        private readonly signs: readonly Sign[]
    ) {}

    addWord(start: number): void {
        this.words.push(start);
    }

    /** `inBraces`: also in quotes, or in anything else that hides its blanks. */
    addParenthesis(parenthesis: Parenthesis, inBraces: boolean): void {
        this.parentheses.push({ parenthesis, inBraces });
    }

    /** Ends the line: gives each parenthesis with no partner in it the words that it loses. */
    end(): void {
        const groups = this.groups();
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
            const word = groups.some(([{ at }, closer]) => at < start && start < closer.at)
                ? undefined
                : this.wordThatSays(start, index, groups);
            if (word) {
                open.forEach(({ lost }) => lost.push(word));
            }
        });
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

    /**
     * The word at the offset, without its braces, if it says something to the line: after a
     * mechanic, one with a sign, a chance or a health; after a condition, its value, its action or
     * the value of that.
     */
    private wordThatSays(
        start: number,
        index: number,
        groups: [Parenthesis, Parenthesis][]
    ): Word | undefined {
        const written = /^[^\s'"\]]*/.exec(this.text.substring(start))![0];
        const sign = this.signs.find(({ sign }) => written.startsWith(sign))?.sign;
        const says =
            this.type === 'condition'
                ? !OPERATOR.test(written) &&
                  !BEFORE_NAME.test(this.text.substring(this.words[index - 1], start))
                : sign !== undefined || HEALTH_OR_CHANCE.test(written);
        if (!says) {
            return undefined;
        }
        const group = sign && groups.find(([{ at }]) => at === start + sign.length);
        const text = group
            ? this.text.substring(start, group[1].at + 1).replace(/\s+/g, ' ')
            : /^[^{}[()]*/.exec(written)![0];
        return text === '' ? undefined : { text, start };
    }
}
