/**
 * Where a Mechanic line breaks into rows, and how deep each row is: each attribute that holds a
 * list, each entry of the list or of the inline skill that a condition casts, each case of a
 * `switch`, and each attribute after a space gets its own row. A value that holds no brackets stays
 * on one row, whatever it is.
 */
import { quotedTexts, textsHidden } from '@core/lineQuotes';
import { COMMENTS_OUT, type LinePart, partsOfLine } from '@core/mechanicLine';
import type { NodesInUse } from '@core/mythicnodes/nodesInUse';
import type { ObjectTypeId } from '@core/datasets/objectTypes';
import { rowsOf } from '@core/textPlaces';

/** A row of a value: its text, and how many indents deeper than the value's key it is. */
export interface LineRow {
    text: string;
    depth: number;
}

/** A stretch of a line that a row break takes the place of, or nothing. */
interface Cut {
    start: number;
    end: number;
    breaks: boolean;
    /** The blank rows after the break. */
    blankRows?: number;
}

/** The name of an attribute, and one after one space. */
const NAME = /^\s*[\w-]+$/;
const SPACED_NAME = /^ [\w-]+$/;

/** How a value such as ` One, Two, Three` starts and ends. */
const FIRST_OF_NAMES = /^ [\w-]+,/;
const LAST_OF_NAMES = / [\w-]+ *$/;

/** The attribute of a `switch` that holds its cases, and how each starts: `case A=[ ... ]`. */
const CASES = 'cases';
const CASE = 'case ';
const EACH_CASE = new RegExp(CASE, 'g');

/** What can be next to a blank that is only layout: a row break there adds no blank to a text. */
const BESIDE_LAYOUT = /[{}[\];]/;

/** The rows of a plain value, as written over one row or several. */
export function rowsOfValue(written: string, nodes: NodesInUse, lines?: ObjectTypeId): LineRow[] {
    const { line, blankRows } = onOneRow(written);
    // Read with a space in place of each row break: one in a text in quotes, or a blank row.
    const shape = textsHidden(rowsOf(line).join(' '));
    const parts = /[{[]/.test(shape) ? partsOfLine(shape, nodes, lines) : [];
    return splitAt(line, merged([...blankRows, ...new LineCuts(shape, parts).cuts]), parts);
}

/**
 * A plain value on one row, as YAML reads it: a row break is a space, and each blank row a row
 * break. A text in quotes in it, such as the message of a `message`, keeps its rows as written.
 */
function onOneRow(written: string): { line: string; blankRows: Cut[] } {
    const blankRows: Cut[] = [];
    if (rowsOf(written).length === 1) {
        return { line: written, blankRows };
    }
    let line = '';
    const addFolded = (rows: string[]) => {
        const last = rows.length - 1;
        let blanks = 0;
        rows.forEach((row, index) => {
            const start = index === 0 ? 0 : blanksAfter(row, 0);
            const end = index === last ? row.length : blanksBefore(row, row.length);
            const text = row.substring(start, Math.max(start, end));
            if (index === 0) {
                line += text;
            } else if (text === '' && index < last) {
                blanks++;
            } else if (blanks > 0) {
                const at = line.length;
                blankRows.push({ start: at, end: at + blanks, breaks: true, blankRows: blanks });
                line += '\n'.repeat(blanks) + text;
                blanks = 0;
            } else {
                line += ` ${text}`;
            }
        });
    };
    let at = 0;
    for (const { start, end } of quotedTexts(written)) {
        addFolded(rowsOf(written.substring(at, start)));
        line += rowsOf(written.substring(start, end)).join('\n');
        at = end;
    }
    addFolded(rowsOf(written.substring(at)));
    return { line, blankRows };
}

/** Finds what to cut from a line whose texts in quotes are hidden, from its parts. */
class LineCuts {
    readonly cuts: Cut[] = [];

    constructor(
        private readonly line: string,
        private readonly parts: LinePart[]
    ) {
        parts.forEach(({ char, at, of }, index) => {
            if (of === 'text') {
                return;
            }
            if (char === '-') {
                this.cutEntry(index);
            } else if (of === 'cast') {
                this.cutCast(index);
            } else if (char === '[') {
                this.cutListStart(index);
            } else if (char === ']') {
                this.cutListEnd(index);
                this.cutCases(index);
            } else if (char === '=') {
                this.cutNames(index);
                if (line.substring(this.nameStart(index), at).trim() === CASES) {
                    this.cutCases(index);
                }
            } else {
                this.cutAttribute(index);
            }
        });
        this.cutLastSemicolons();
    }

    private cut(start: number, end: number, breaks = true): void {
        this.cuts.push({ start, end, breaks });
    }

    /**
     * An entry gets its own row. A dash right after a text, as in `( day )- night`, starts none: a
     * row break there would be a blank that nobody wrote. Nor does one after a `<#>` and a tab: the
     * tab keeps it from commenting out the entry, and a row break would not.
     */
    private cutEntry(index: number): void {
        const { line, parts } = this;
        const { at } = parts[index];
        const start = blanksBefore(line, at);
        const isAfterSign = line.startsWith(COMMENTS_OUT, start - COMMENTS_OUT.length);
        if (isAfterSign && line.substring(start, at).includes('\t')) {
            return;
        }
        if (start < at || BESIDE_LAYOUT.test(line[at - 1])) {
            this.cut(start, at);
        }
    }

    /** An attribute that holds a list gets its own row, and so does the first entry of the list. */
    private cutListStart(index: number): void {
        const { line, parts } = this;
        const { at } = parts[index];
        const last = parts[index - 1];
        const attribute = last.char === '=' ? this.nameStart(index - 1) : last.at + 1;
        // Not a list later in the value, such as those of `cases= case A=[ ... ]`.
        if (!/\s/.test(line.substring(attribute, at).trim())) {
            this.cut(attribute, blanksAfter(line, attribute));
            this.cut(blanksBefore(line, at), at, false);
            this.cut(at + 1, blanksAfter(line, at + 1));
        }
    }

    /** The skill that a condition casts keeps the space before it, without which it is none. */
    private cutCast(index: number): void {
        const { line } = this;
        const { char, at } = this.parts[index];
        if (char === '[') {
            this.cut(at + 1, blanksAfter(line, at + 1));
        } else {
            this.cut(blanksBefore(line, at), at);
        }
    }

    private cutListEnd(index: number): void {
        const { line } = this;
        const { at } = this.parts[index];
        const after = blanksAfter(line, at + 1);
        if (line[after] === ';' || line[after] === '}') {
            this.cut(blanksBefore(line, at), at);
            this.cut(at + 1, after, false);
        } else if (after > at + 1 && line.startsWith(CASE, after)) {
            this.cut(blanksBefore(line, at), at);
        }
    }

    /** Each case after the `=` of the cases, or after the list of another case, gets its own row. */
    private cutCases(index: number): void {
        const { line, parts } = this;
        const from = parts[index].at + 1;
        const text = line.substring(from, parts[index + 1]?.at);
        for (const { index: start } of text.matchAll(EACH_CASE)) {
            const at = from + start;
            if (isBlank(line[at - 1])) {
                this.cut(blanksBefore(line, at), at);
            }
        }
    }

    /** A `{`, `;` or `}`: the blanks around it become row breaks. */
    private cutAttribute(index: number): void {
        const { line, parts } = this;
        const { char, at } = parts[index];
        const before = blanksBefore(line, at);
        const last = parts[index - 1];
        // The blanks between a list and what follows it are gone already.
        const isAfterList = last?.of === 'list' && last.at + 1 === before;
        if (char !== '{' && before < at && !isAfterList) {
            this.cut(before, at);
        }
        if (char === '}') {
            return;
        }
        const next = parts[index + 1];
        if (next?.char === '=' && SPACED_NAME.test(line.substring(at + 1, next.at))) {
            this.cut(at + 1, at + 2);
        }
    }

    /** Where the name of the attribute starts, with the blanks before it, from its `=`. */
    private nameStart(index: number): number {
        return this.parts[index - 1].at + 1;
    }

    /**
     * In a value such as `skills= One, Two, Three`, each name gets its own row: a break takes the
     * place of the space after the `=`, and of the one after each `,`.
     */
    private cutNames(index: number): void {
        const { line, parts } = this;
        const { at } = parts[index];
        const value = line.substring(at + 1, parts[index + 1]?.at);
        if (
            NAME.test(line.substring(this.nameStart(index), at)) &&
            FIRST_OF_NAMES.test(value) &&
            LAST_OF_NAMES.test(value)
        ) {
            this.cut(at + 1, at + 2);
            for (const { index: comma } of value.matchAll(/, /g)) {
                this.cut(at + comma + 2, at + comma + 3);
            }
        }
    }

    /** The `;` before a `}` goes, when a blank or a row break follows, or nothing. */
    private cutLastSemicolons(): void {
        const { line, parts } = this;
        const breaks = new Set(this.cuts.filter((cut) => cut.breaks).map(({ start }) => start));
        for (const { char, at, of } of parts) {
            const after = at + 1;
            const isLast = after === line.length || isBlank(line[after]) || breaks.has(after);
            if (char === '}' && of === 'attributes' && isLast) {
                this.cut(semicolonsBefore(line, at), at, false);
            }
        }
    }
}

/** The cuts in the order of the line, those that touch as one. */
function merged(cuts: Cut[]): Cut[] {
    const found: Cut[] = [];
    for (const next of cuts.sort((a, b) => a.start - b.start)) {
        const last = found.at(-1);
        if (last && next.start <= last.end) {
            last.end = Math.max(last.end, next.end);
            last.breaks ||= next.breaks;
            last.blankRows ??= next.blankRows;
        } else if (next.breaks || next.start < next.end) {
            found.push(next);
        }
    }
    return found;
}

/** A blank as YAML knows it. Another one, such as a no-break space, is a letter of a text. */
function isBlank(char: string): boolean {
    return char === ' ' || char === '\t' || char === '\n';
}

function blanksBefore(line: string, at: number): number {
    let start = at;
    while (start > 0 && isBlank(line[start - 1])) {
        start--;
    }
    return start;
}

function blanksAfter(line: string, at: number): number {
    let end = at;
    while (end < line.length && isBlank(line[end])) {
        end++;
    }
    return end;
}

function semicolonsBefore(line: string, at: number): number {
    let start = at;
    while (line[start - 1] === ';') {
        start--;
    }
    return start;
}

/** The rows of the line between its cuts, with the depth that its parts give each. */
function splitAt(line: string, cuts: Cut[], parts: LinePart[]): LineRow[] {
    const rows: LineRow[] = [];
    let text = '';
    let from = 0;
    let part = 0;
    let depth = 0;
    const endRow = (end: number) => {
        // A list is one indent deeper than its attribute, and attributes two deeper than their
        // object, as is the skill that a condition casts. What a row closes counts for it, what it
        // opens for the next.
        let lists = 0;
        let braces = 0;
        for (; part < parts.length && parts[part].at < end; part++) {
            const { char, of } = parts[part];
            lists += (of === 'cast' ? 2 : 1) * (Number(char === '[') - Number(char === ']'));
            braces += Number(char === '{') - Number(char === '}');
        }
        const row = text.substring(0, blanksBefore(text, text.length));
        rows.push({ text: row, depth: depth + Math.min(lists, 0) });
        depth += lists + 2 * braces;
        text = '';
    };
    for (const { start, end, breaks, blankRows = 0 } of cuts) {
        text += line.substring(from, start);
        from = end;
        if (breaks) {
            endRow(end);
            for (let i = 0; i < blankRows; i++) {
                rows.push({ text: '', depth });
            }
        }
    }
    text += line.substring(from);
    endRow(line.length);
    return rows;
}
