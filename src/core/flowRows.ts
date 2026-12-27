/**
 * The rows of a collection in `[ ]` or `{ }` as the formatter lays it out, and the count of the blanks
 * and row breaks between two texts, which the rows of the whole file go by too.
 */
import type { CST } from 'yaml';
import { rowsOf } from '@core/textPlaces';

/** The blanks and row breaks of a file since its last text or comment, from its YAML tokens. */
export class Spacing {
    /** The row breaks since the last text or comment. */
    breaks: number;
    /** The blanks since the last text, comment or row break. */
    private gap = 0;

    constructor(breaks = 0) {
        this.breaks = breaks;
    }

    /** Counts a token, if it is a row break or blanks. */
    count({ type, source }: CST.SourceToken): void {
        if (type === 'newline') {
            this.breaks++;
            this.gap = 0;
        } else if (type === 'space') {
            this.gap = source.length;
        }
    }

    /** What is between the last text and a comment on its row. */
    get blanks(): string {
        return blanks(this.gap);
    }

    /** Starts over, after a text or a comment. */
    reset(): void {
        this.breaks = 0;
        this.gap = 0;
    }
}

export function blanks(count: number): string {
    return ' '.repeat(count);
}

/** The rows of a collection in brackets, as they are read. */
export class FlowRows {
    /** Each item and comment on a row of its own, an item with the comment after it. */
    private readonly rows: { text: string; comment: string; isItem: boolean }[] = [];
    private readonly opening: { text: string; comment: string };
    private readonly spacing = new Spacing();
    /** Whether an item, a comment or a blank row asks for a row each. */
    private isSpread = false;

    constructor(bracket: string) {
        this.opening = { text: bracket, comment: '' };
    }

    addItem(text: string): void {
        this.addBlankRow();
        this.rows.push({ text, comment: '', isItem: true });
        this.isSpread ||= rowsOf(text).length > 1;
        this.spacing.reset();
    }

    /**
     * Counts the blanks and row breaks of the tokens, and adds their comments. Gives the anchor and
     * the tag among them.
     */
    addTrivia(tokens: CST.SourceToken[]): string {
        const properties: string[] = [];
        for (const token of tokens) {
            const { type, source } = token;
            this.spacing.count(token);
            if (type === 'comment') {
                this.addComment(source.trimEnd());
            } else if (type === 'anchor' || type === 'tag') {
                properties.push(source);
            }
        }
        return properties.join(' ');
    }

    private addComment(text: string): void {
        const row = this.rows.at(-1) ?? this.opening;
        if (this.spacing.breaks === 0 && row.comment === '') {
            row.comment = this.spacing.blanks + text;
        } else {
            this.addBlankRow();
            this.rows.push({ text, comment: '', isItem: false });
        }
        this.isSpread = true;
        this.spacing.reset();
    }

    private addBlankRow(): void {
        if (this.spacing.breaks > 1) {
            this.rows.push({ text: '', comment: '', isItem: false });
            this.isSpread = true;
        }
    }

    text(closing: string, key: number, column: number): string {
        const last = this.rows.map(({ isItem }) => isItem).lastIndexOf(true);
        const written = this.rows.map(({ text, comment, isItem }, index) => {
            return text + (isItem && index < last ? ',' : '') + comment;
        });
        const opening = this.opening.text + this.opening.comment;
        if (!this.isSpread) {
            return written.length === 0
                ? opening + closing
                : `${opening} ${written.join(' ')} ${closing}`;
        }
        const rows = written.map((text) => (text === '' ? '' : blanks(column) + text));
        return [opening, ...rows, blanks(key) + closing].join('\n');
    }
}
