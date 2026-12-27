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

/** A row of a collection: an item with the comment after it, a comment or a blank row. */
interface FlowRow {
    text: string;
    comment: string;
    isItem: boolean;
    /** The blanks of an item on the row of the others: after the bracket or `,` before it. */
    before: string;
    /** Those before the `,` after it. */
    after: string;
}

/** What no blank is needed before, or after, where two rows of a collection are joined. */
const ENDS: ReadonlySet<CST.Token['type']> = new Set([
    'comma',
    'map-value-ind',
    'flow-seq-end',
    'flow-map-end',
]);
const STARTS: ReadonlySet<CST.Token['type']> = new Set(['flow-seq-start', 'flow-map-start']);

/** The rows of a collection in brackets, as they are read. */
export class FlowRows {
    private readonly rows: FlowRow[] = [];
    private readonly opening: { text: string; comment: string };
    private readonly spacing = new Spacing();
    /** The item that is read, once it has a part. */
    private item?: FlowRow;
    /** The row breaks up to the last part of the item that is read. */
    private breaks = 0;
    /** The last bracket, `,` or part of an item, and where it ends. */
    private last: CST.Token['type'];
    private end: number;
    /** Whether an item, a comment or a blank row asks for a row each. */
    private isSpread = false;

    constructor(
        private readonly token: CST.FlowCollection,
        private readonly fileText: string
    ) {
        const { start } = token;
        this.opening = { text: start.source, comment: '' };
        this.last = start.type;
        this.end = endOfToken(start);
    }

    /** Adds a part of an item, such as its key or its value, laid out. */
    addPart(text: string, token: CST.Token): void {
        const gap = this.blanksTo(token);
        if (this.item) {
            this.item.text += gap + text;
        } else {
            this.item = { text, comment: '', isItem: true, before: gap, after: '' };
        }
        this.last = token.type;
        this.end = endOfToken(token);
        this.joinBreaks();
    }

    endItem(): void {
        if (!this.item) {
            return;
        }
        this.joinBreaks();
        this.addBlankRow();
        this.rows.push(this.item);
        this.isSpread ||= rowsOf(this.item.text).length > 1;
        this.item = undefined;
        this.resetSpacing();
    }

    /** Two row breaks are a blank row only with no part of the item between them. */
    private joinBreaks(): void {
        this.spacing.breaks = Math.max(this.breaks, this.spacing.breaks - this.breaks);
        this.breaks = this.spacing.breaks;
    }

    private resetSpacing(): void {
        this.spacing.reset();
        this.breaks = 0;
    }

    /**
     * Counts the blanks and row breaks of the tokens, and adds their comments, and the signs, the
     * anchor and the tag among them, which are parts of the item.
     */
    addTrivia(tokens: CST.SourceToken[]): void {
        for (const token of tokens) {
            const { type, source } = token;
            this.spacing.count(token);
            if (type === 'comment') {
                this.addComment(source.trimEnd());
            } else if (type === 'comma') {
                this.addComma(token);
            } else if (type !== 'space' && type !== 'newline') {
                this.addPart(source, token);
            }
        }
    }

    private addComma(token: CST.SourceToken): void {
        const row = this.rows.at(-1);
        if (row) {
            row.after = this.blanksTo(token);
        }
        this.last = token.type;
        this.end = endOfToken(token);
    }

    /**
     * The blanks between the last text and a token, as written. A row break is one blank between two
     * texts, and none beside a bracket or before a `,` or a `:`.
     */
    private blanksTo({ type, offset }: CST.Token): string {
        const written = this.fileText.substring(this.end, offset);
        if (rowsOf(written).length === 1) {
            return written;
        }
        // The name of an alias can end with a `:`.
        const isNameOfAlias = this.last === 'alias' && type === 'map-value-ind';
        return STARTS.has(this.last) || (ENDS.has(type) && !isNameOfAlias) ? '' : ' ';
    }

    private addComment(text: string): void {
        const row = this.rows.at(-1) ?? this.opening;
        if (this.spacing.breaks === 0 && row.comment === '') {
            row.comment = this.spacing.blanks + text;
        } else {
            this.addBlankRow();
            this.addRow(text);
        }
        this.isSpread = true;
        this.resetSpacing();
    }

    private addBlankRow(): void {
        if (this.spacing.breaks > 1) {
            this.addRow('');
            this.isSpread = true;
        }
    }

    private addRow(text: string): void {
        this.rows.push({ text, comment: '', isItem: false, before: '', after: '' });
    }

    /** The collection, once its items are added. Its key and its items go to these columns. */
    text(key: number, column: number): string {
        const [closing] = this.token.end;
        const { text, comment } = this.opening;
        const last = this.rows.map(({ isItem }) => isItem).lastIndexOf(true);
        if (!this.isSpread) {
            const items = this.rows.map(
                ({ text, before, after }, index) =>
                    before + text + (index < last ? `${after},` : '')
            );
            return text + items.join('') + this.blanksTo(closing) + closing.source;
        }
        const rows = this.rows.map(({ text, comment, isItem }, index) => {
            const row = text + (isItem && index < last ? ',' : '') + comment;
            return row === '' ? '' : blanks(column) + row;
        });
        return [text + comment, ...rows, blanks(key) + closing.source].join('\n');
    }
}

/** Where a token of a collection in brackets ends. */
function endOfToken(token: CST.Token): number {
    return token.type === 'flow-collection'
        ? endOfToken(token.end[0])
        : token.offset + (token as CST.SourceToken | CST.FlowScalar).source.length;
}
