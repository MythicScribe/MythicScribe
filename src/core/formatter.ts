/**
 * The formatter: from the text of a config file to the same file laid out, from its YAML tokens.
 * It puts each key and entry in the column of its section, leaves one blank row where there were
 * several, breaks each Mechanic line into its rows (`mechanicLineLayout.ts`), writes right what the
 * Check `style` reports, and keeps each comment, plain key and text in quotes as written.
 */
import type { CST } from 'yaml';
import type { FileTypeInfo } from '@core/fileType';
import type { ObjectTypeId } from '@core/datasets/objectTypes';
import { blanks, FlowRows, Spacing } from '@core/flowRows';
import type { PlacedBadStyle } from '@core/badStyle';
import { silencedRows } from '@core/checks';
import { fileTextOf, linesOfKeys, type LinesOfKey } from '@core/mechanicLine';
import { rowsOfValue } from '@core/mechanicLineLayout';
import type { NodesInUse } from '@core/mythicnodes/nodesInUse';
import { isParsingOff, rangesOf, rowsOf, rowStart, unquoted } from '@core/textPlaces';
import { formattedSafely, type YamlReading } from '@core/whatFileSays';

/** What the formatter is told of a file besides its text. */
export interface FormatOptions {
    /** Names the file in the log. */
    uri: string;
    /** The columns of one indent. */
    indent: number;
    fileType?: Pick<FileTypeInfo, 'schema' | 'lineKeys'> | null;
    nodes: NodesInUse;
}

/**
 * The text of a config file, formatted. It is the text as it was, with a line in the log, when the
 * server cannot load the file, when `readYaml` cannot read all of it, or when the formatted one
 * would say something else.
 */
export function formattedText(text: string, options: FormatOptions): string {
    const formatted = formattedSafely(
        text,
        options.uri,
        (reading) => new Layout(reading, options).formatted(),
        (formatted) => reportedStyles(formatted, options)
    );
    return formatted ?? text;
}

/** What the Check `style` reports in a file, on or off: nothing where a comment silences it. */
function reportedStyles(text: string, { fileType, nodes }: FormatOptions): PlacedBadStyle[] {
    if (!fileType || isParsingOff(text)) {
        return [];
    }
    const { badStyles } = fileTextOf(text, fileType, nodes);
    const silenced = silencedRows(text);
    const range = rangesOf(text);
    const rowOf = ({ start, end }: PlacedBadStyle) => range(start, end).start.line;
    return badStyles.filter((badStyle) => !silenced.get(rowOf(badStyle))?.has('style'));
}

/** A section or a list of the file: its column as written, and as formatted. */
interface Section {
    written: number;
    column: number;
    /** The section that it is in. */
    parent?: Section;
}

/** A row of the formatted file. */
interface Row {
    kind: 'said' | 'comment' | 'blank';
    /** Without its indent. A text over several rows has its other rows here, with theirs. */
    text: string;
    /** Its column as written, and as formatted: `placeComments` gives a comment row this one. */
    written: number;
    column: number;
    /** The section whose key or entry it starts with, and the one of the last key or entry in it. */
    starts?: Section;
    ends?: Section;
}

type Item = CST.CollectionItem;

/** Where a value goes. */
interface ValuePlace {
    /** The column of its key, or of the dash before it. */
    key: number;
    /** The column of its rows, when it does not start on the row of the key or the dash. */
    column: number;
    /** The column of its key as written, or of the dash before it. */
    written: number;
    /** Whether a dash is before it: the first row of a section is then on the row of the dash. */
    isEntry?: boolean;
    /** Whether it is itself a key, after a `?`. */
    isKey?: boolean;
    /** What the entries of a list here are, if they are Mechanic lines. */
    lines?: ObjectTypeId;
}

/** Lays out the tokens of a file, in their order, as rows. */
class Layout {
    private readonly rows: Row[] = [];
    private readonly step: number;
    private readonly nodes: NodesInUse;
    private readonly linesOf: LinesOfKey;
    private section?: Section;
    /** What goes between the last row and what comes next on it: nothing when that starts a row. */
    private glue?: string;
    /** Whether a row above holds more than a comment. */
    private hasText = false;
    /** Whether a blank row does not go after the last text: a key with no value, or a `|+`. */
    private keepsEnd = false;
    /** Whether the last row ends with a row break. */
    private endsLastRow = true;
    /** As after a row break: the file starts a row. */
    private readonly spacing = new Spacing(1);

    constructor(
        private readonly reading: YamlReading,
        { indent, fileType, nodes }: FormatOptions
    ) {
        this.step = Math.max(indent, 1);
        this.nodes = nodes;
        this.linesOf = linesOfKeys(fileType);
    }

    formatted(): string {
        for (const token of this.reading.tokens) {
            this.addToken(token);
        }
        this.placeComments();
        const text = this.rows
            .map(({ text, column }) => (text === '' ? '' : blanks(column) + text))
            .join('\n');
        const eol = this.reading.text.includes('\r\n') ? '\r\n' : '\n';
        return text === '' ? '' : rowsOf(this.endsLastRow ? `${text}\n` : text).join(eol);
    }

    /** Adds a token of the stream, outside of any section. */
    private addToken(token: CST.Token): void {
        if (token.type === 'document') {
            this.addValue(token.start, token.value, { key: 0, column: 0, written: 0 });
            this.addTrivia(token.end);
        } else if (token.type === 'directive' || token.type === 'doc-end') {
            this.startRow(token.source, 0, token.offset);
            this.addTrivia('end' in token ? token.end : undefined);
        } else {
            this.addTrivia([token as CST.SourceToken]);
        }
    }

    // --- Rows, blanks and comments ---

    private columnOf(offset: number): number {
        return offset - rowStart(this.reading.text, offset);
    }

    /** Adds a text to the row of the last one, or in a row of its own at the column. */
    private addText(text: string, column: number, offset: number): void {
        if (this.glue === undefined) {
            this.startRow(text, column, offset);
            return;
        }
        const row = this.rows[this.rows.length - 1];
        row.text += this.glue + text;
        row.ends = this.section;
        this.textAdded();
    }

    private startRow(text: string, column: number, offset: number): void {
        this.addBlankRow();
        this.rows.push({
            kind: 'said',
            text,
            column,
            written: this.columnOf(offset),
            starts: this.section,
            ends: this.section,
        });
        this.hasText = true;
        this.textAdded();
    }

    private textAdded(): void {
        this.glue = undefined;
        this.spacing.reset();
    }

    /**
     * One blank row for all those since the last text or comment. Below a comment row, all of them
     * stay, unless it is of the comments that start the file.
     */
    private addBlankRow(): void {
        if (this.spacing.breaks > 1 && this.rows.length > 0) {
            const isBelowComment = this.hasText && this.rows.at(-1)!.kind === 'comment';
            const count = isBelowComment ? this.spacing.breaks - 1 : 1;
            for (let i = 0; i < count; i++) {
                this.rows.push(BLANK_ROW);
            }
        }
    }

    /**
     * Counts the blanks and row breaks of the tokens, and adds their comments, and the anchor and
     * the tag among them, for what comes next. Says whether there is one of these two.
     */
    private addTrivia(tokens: CST.SourceToken[] = [], column = 0): boolean {
        let hasProperties = false;
        for (const token of tokens) {
            const { type, source, offset } = token;
            this.spacing.count(token);
            if (type === 'comment') {
                this.addComment(source.trimEnd(), offset);
            } else if (type === 'anchor' || type === 'tag') {
                this.addText(source, column, offset);
                this.glue = ' ';
                hasProperties = true;
            } else if (type === 'doc-start') {
                this.startRow(source, 0, offset);
            }
        }
        return hasProperties;
    }

    private addComment(text: string, offset: number): void {
        if (this.spacing.breaks === 0) {
            this.rows[this.rows.length - 1].text += this.spacing.blanks + text;
        } else {
            this.addBlankRow();
            const written = this.columnOf(offset);
            this.rows.push({ kind: 'comment', text, written, column: written });
        }
        this.textAdded();
    }

    // --- Sections and values ---

    /** Adds the value of a key or of an entry, or of the whole file, after the tokens before it. */
    private addValue(
        before: CST.SourceToken[],
        token: CST.Token | null | undefined,
        place: ValuePlace
    ): void {
        const hasProperties = this.addTrivia(before, place.column);
        this.keepsEnd = !token;
        switch (token?.type) {
            case 'block-map':
            case 'block-seq':
                // A section starts on the row of the dash before it, but not after an anchor.
                if (!place.isEntry || hasProperties) {
                    this.glue = undefined;
                }
                this.addCollection(token, place);
                break;
            case 'flow-collection':
                this.addText(this.flowText(token, place.key), place.column, token.offset);
                this.addTrivia(token.end.slice(1));
                break;
            case 'block-scalar':
                this.addBlockScalar(token, place);
                break;
            case 'alias':
            case 'scalar':
            case 'single-quoted-scalar':
            case 'double-quoted-scalar':
                this.addText(this.scalarText(token, place), place.column, token.offset);
                this.addTrivia(token.end);
        }
        this.glue = undefined;
    }

    private addCollection(token: CST.BlockMap | CST.BlockSequence, place: ValuePlace): void {
        const isList = token.type === 'block-seq';
        // A list of values is level with its key; one that holds sections is one indent deeper.
        const isLevel =
            isList && !place.isEntry && !token.items.some(({ value }) => isSection(value));
        const column = isLevel ? place.key : place.column;
        const outer = this.section;
        this.section = { written: this.columnOf(startOf(token)), column, parent: outer };
        for (const item of token.items) {
            if (isList) {
                this.addEntry(item, column, place.lines);
            } else {
                this.addPair(item, column);
            }
        }
        this.section = outer;
    }

    private addEntry({ start, value }: Item, column: number, lines?: ObjectTypeId): void {
        this.addAfterSign('-', start, value, column, lines);
    }

    /**
     * Adds a value after the sign of an entry (`-`), or of a key or a value with a sign of its own
     * (`?`, `:`). Without the sign in the tokens, they are the blanks and comments at the end.
     */
    private addAfterSign(
        sign: '-' | '?' | ':',
        tokens: CST.SourceToken[],
        value: CST.Token | null | undefined,
        column: number,
        lines?: ObjectTypeId
    ): void {
        const at = tokens.findIndex(({ type }) => type === SIGN_TYPES[sign]);
        this.addTrivia(tokens.slice(0, at === -1 ? tokens.length : at));
        if (at === -1) {
            return;
        }
        const { offset } = tokens[at];
        this.addText(sign, column, offset);
        this.glue = ' ';
        const written = this.columnOf(offset);
        this.addValue(tokens.slice(at + 1), value, {
            key: column,
            column: column + 2,
            written,
            isEntry: true,
            isKey: sign === '?',
            lines,
        });
    }

    private addPair({ start, key, sep, value }: Item, column: number): void {
        if (start.some(({ type }) => type === 'explicit-key-ind')) {
            this.addAfterSign('?', start, key, column);
            this.addAfterSign(':', sep ?? [], value, column);
            return;
        }
        this.addTrivia(start, column);
        if (!key && !sep?.length) {
            return;
        }
        const name = key ? this.keyText(key, column) : '';
        const offset = key?.offset ?? sep![0].offset;
        this.addText(`${name}:`, column, offset);
        this.glue = ' ';
        const place = {
            key: column,
            column: column + this.step,
            written: this.section!.written,
            // With no other spellings of the key given: under a key that is not read, as `skills`
            // beside `Skills`, the lines are laid out as under the one that is.
            lines: this.linesOf(unquoted(name)),
        };
        this.addValue(sep ?? [], value, place);
    }

    private keyText(key: CST.Token, column: number): string {
        const text =
            key.type === 'flow-collection'
                ? this.flowText(key, column)
                : this.scalarText(key as CST.FlowScalar, { key: column, isKey: true });
        // The name of an alias can end with a `:`.
        return key.type === 'alias' ? `${text} ` : text;
    }

    /** The text of a part of a collection in brackets, whose key is in the column. */
    private inlineText(token: CST.Token, column: number): string {
        return token.type === 'flow-collection'
            ? this.flowText(token, column)
            : this.scalarText(token as CST.FlowScalar, { key: column });
    }

    /** A text in quotes and a key stay as written: a change of layout would change the key. */
    private scalarText(
        { type, source }: CST.FlowScalar,
        { key, isKey, lines }: Pick<ValuePlace, 'key' | 'isKey' | 'lines'>
    ): string {
        const written = rowsOf(source).join('\n');
        if (type !== 'scalar') {
            return written;
        }
        if (isKey) {
            return movedRightOf(key, written, this.step);
        }
        return rowsOfValue(source, this.nodes, lines)
            .map(({ text, depth }, index) =>
                index === 0 || text === ''
                    ? text
                    : blanks(key + Math.max(depth, 1) * this.step) + text
            )
            .map((text) => movedRightOf(key, text, this.step))
            .join('\n');
    }

    /** A text after `|` or `>`: its rows as written, moved together. */
    private addBlockScalar({ props, source, offset }: CST.BlockScalar, place: ValuePlace): void {
        const header = props.find(({ type }) => type === 'block-scalar-header') as CST.SourceToken;
        this.addText(header.source, place.column, offset);
        this.addTrivia(props.filter((token) => token !== header) as CST.SourceToken[]);
        const rows = rowsOf(source);
        // A row break after a text that ends the file without one would be part of the text.
        this.endsLastRow = header.source.includes('-') || columnsOf(rows.slice(-1)).length === 0;
        if (rows.at(-1) === '') {
            rows.pop();
        }
        // The header can say how much deeper than its key the text is.
        const given = Number(/[1-9]/.exec(header.source)?.[0] ?? 0);
        const written = given ? place.written + given : (columnsOf(rows)[0] ?? 0);
        const column = given ? place.key + given : place.column;
        const row = this.rows[this.rows.length - 1];
        for (const text of rows) {
            row.text += `\n${text.length > written ? blanks(column) + text.substring(written) : ''}`;
        }
        this.spacing.breaks = 1;
        this.keepsEnd = header.source.includes('+');
    }

    // --- Collections in brackets ---

    /**
     * A collection in `[ ]` or `{ }`: on one row with its blanks as written, unless it holds a text
     * over several rows, a comment or a blank row. Then each item is one indent deeper than the key,
     * on its own row, and the closing bracket level with the key.
     */
    private flowText(token: CST.FlowCollection, key: number): string {
        const column = key + this.step;
        const flow = new FlowRows(token, this.reading.text);
        for (const { start, key: name, sep, value } of token.items) {
            flow.addTrivia(start);
            if (name) {
                flow.addPart(this.inlineText(name, column), name);
            }
            flow.addTrivia(sep ?? []);
            if (value) {
                flow.addPart(this.inlineText(value, column), value);
            }
            flow.endItem();
            flow.addTrivia(value?.type === 'flow-collection' ? value.end.slice(1) : endOf(value));
        }
        return flow.text(key, column);
    }

    // --- Where comments go ---

    /**
     * Puts each comment row in the column of the next row of its section, or, after the last one,
     * of the row before it. A comment in the first column stays there.
     */
    private placeComments(): void {
        const { rows } = this;
        let next: Row | undefined;
        const nexts = rows
            .map((_, index) => rows[rows.length - 1 - index])
            .map((row) => (next = row.kind === 'said' ? row : next))
            .reverse();
        let before: Row | undefined;
        rows.forEach((row, index) => {
            if (row.kind === 'said') {
                before = row;
            } else if (row.kind === 'comment' && row.written > 0) {
                row.column = columnOfComment(row.written, before, nexts[index]);
            }
        });
        // A blank row is before the comments that end the file.
        const after = before ? rows.lastIndexOf(before) + 1 : 0;
        if (after > 0 && rows[after]?.kind === 'comment' && !this.keepsEnd) {
            rows.splice(after, 0, BLANK_ROW);
        }
    }
}

const SIGN_TYPES = { '-': 'seq-item-ind', '?': 'explicit-key-ind', ':': 'map-value-ind' };

const BLANK_ROW: Row = { kind: 'blank', text: '', written: 0, column: 0 };

/**
 * A text whose other rows stay as written, as in quotes or in a key, unless one of them is not
 * deeper than the key: YAML would then end the text there. All of them move together.
 */
function movedRightOf(key: number, text: string, step: number): string {
    const [first, ...others] = rowsOf(text);
    const missing = key - Math.min(...columnsOf(others));
    if (missing < 0) {
        return text;
    }
    return [first, ...others.map((row) => blanks(missing + step) + row)].join('\n');
}

/** The column of each row that is not blank, which YAML counts in spaces alone. */
function columnsOf(rows: string[]): number[] {
    return rows.map((row) => row.search(/[^ ]/)).filter((column) => column !== -1);
}

/** Whether a value is a section or a list on rows of its own. */
function isSection(value: CST.Token | undefined): boolean {
    return value?.type === 'block-map' || value?.type === 'block-seq';
}

function endOf(token: CST.Token | undefined): CST.SourceToken[] {
    return (token && 'end' in token && token.end) || [];
}

/** Where the first key or entry of a section starts. */
function startOf({ items: [first], offset }: CST.BlockMap | CST.BlockSequence): number {
    const { start, key, sep } = first;
    const said = start.find(({ type }) => !['space', 'newline', 'comment'].includes(type));
    return (said ?? key ?? sep?.[0])?.offset ?? offset;
}

/**
 * The column of a comment that is written after the first column, between two rows. It is of the
 * deepest section that ends before the next row and that it is not left of. So one level with the
 * entries of a list and with the key after the list is of the list. When it is left of them all, it
 * is of the first of them if it is deeper than the next row, or else of the section of that row.
 */
function columnOfComment(written: number, before?: Row, next?: Row): number {
    const following = new Set<Section>();
    for (let section = next?.starts; section; section = section.parent) {
        following.add(section);
    }
    const nextWritten = next?.written ?? 0;
    let column = next?.column ?? 0;
    for (let section = before?.ends; section; section = section.parent) {
        // The section with no parent is that of the whole file, which nothing ends.
        if (!section.parent || following.has(section) || section.written < nextWritten) {
            break;
        }
        if (section.written <= written) {
            return section.column;
        }
        if (written > nextWritten) {
            column = section.column;
        }
    }
    return column;
}
