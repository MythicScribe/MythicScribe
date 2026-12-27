/**
 * The quotes of a Mechanic line: which of its stretches are texts in quotes, and which quotes have no
 * partner. The Reader in `mechanicLine.ts` reads the lines by them, the layout leaves the texts as
 * written, and `droppedText.ts` says what a quote with no partner makes MythicMobs drop.
 */
import {
    indentOf,
    type Quote,
    quoteAround,
    rowEnd,
    startOfEntryText,
    startsEntryWithin,
    type TextOfEntry,
    textOfEntry,
    type TextOfLines,
    type TextPlace,
    writtenQuote,
} from './textPlaces';

/** A text in quotes on a Mechanic line, with its quotes, and what is between them. */
interface QuotedText extends TextPlace {
    inner: TextPlace;
}

/** The quotes of a Mechanic line. */
interface LineQuotes {
    /** The texts in quotes, in the order of the line: of one that holds another, the outer alone. */
    texts: QuotedText[];
    /** The quotes with no partner, in none of the texts. */
    lone: TextPlace[];
}

/** Those of the places that are in none of the texts, both in the order of the line. */
function outside<T extends TextPlace>(places: T[], texts: TextPlace[]): T[] {
    let next = 0;
    return places.filter(({ start }) => {
        while (next < texts.length && texts[next].end <= start) {
            next++;
        }
        return next === texts.length || start < texts[next].start;
    });
}

/** Each place of the line where it has the quote. */
function placesOf(line: string, quote: string): TextPlace[] {
    const places: TextPlace[] = [];
    for (let start = line.indexOf(quote); start !== -1;) {
        const end = start + quote.length;
        places.push({ start, end });
        start = line.indexOf(quote, end);
    }
    return places;
}

/**
 * Pairs up the quotes of one kind from the left, but for those in the texts that the line has by its
 * other quotes. Gives all its texts, and the quote of this kind that is left.
 */
function pairedUp(line: string, quote: string, others: QuotedText[]): LineQuotes {
    const quotes = outside(placesOf(line, quote), others);
    const found: QuotedText[] = [];
    for (let i = 1; i < quotes.length; i += 2) {
        const [opening, closing] = [quotes[i - 1], quotes[i]];
        const inner = { start: opening.end, end: closing.start };
        found.push({ start: opening.start, end: closing.end, inner });
    }
    return {
        texts:
            found.length === 0
                ? others
                : [...outside(others, found), ...found].sort((a, b) => a.start - b.start),
        lone: quotes.slice(found.length * 2),
    };
}

/**
 * The quotes of a Mechanic line as MythicMobs pairs them up over the whole line, wherever they are:
 * each `"` with the next one, then each `'` that is in none of those texts. What is after a `"` with no
 * partner is the text of that one, so a `'` there is no quote, and is the partner of none before it.
 * At most one of each kind has no partner. `around`: the quotes of YAML that the line is in.
 */
export function quotesOf(line: string, around?: Quote): LineQuotes {
    // In the `"` of YAML too: the `\` before each is no part of the line.
    const double = pairedUp(line, '"', []);
    const read = double.lone.length > 0 ? line.substring(0, double.lone[0].start) : line;
    const single = pairedUp(read, writtenQuote("'", around), double.texts);
    return { texts: single.texts, lone: [...single.lone, ...double.lone] };
}

/**
 * The texts in quotes of a Mechanic line, with their quotes, in its order, for its layout, which leaves
 * them as written. It takes a `"` with no partner for a letter, and leaves a text in backticks too,
 * which are letters to MythicMobs.
 */
export function quotedTexts(line: string): TextPlace[] {
    return ['"', "'", '`'].reduce<QuotedText[]>(
        (texts, quote) => pairedUp(line, quote, texts).texts,
        []
    );
}

/** The line, as long as it is, with letters in place of what its texts in quotes hold. */
export function textsHidden(line: string): string {
    let hidden = '';
    let from = 0;
    for (const { start, end } of quotedTexts(line)) {
        hidden += line.substring(from, start + 1) + 'x'.repeat(end - start - 2);
        from = end - 1;
    }
    return hidden + line.substring(from);
}

/** The value of an attribute without its quotes, as MythicMobs reads it: those of one text around it all. */
export function valueWithoutQuotes(value: string): string {
    if (!/^(["'])[^]*\1$/.test(value)) {
        return value;
    }
    const [{ end, inner }] = quotesOf(value).texts;
    return end === value.length ? value.substring(inner.start, inner.end) : value;
}

/** A quote with no partner that something follows on its line. */
export interface LoneQuote extends TextPlace {
    quote: Quote;
    /** Where the text of its entry starts, without the quotes of YAML around it, if it is in some. */
    entryStart: number;
    around?: Quote;
}

/** The quotes of the lines of a list. */
export interface ListQuotes {
    /**
     * The texts in quotes of the lines that have a `'`, by where their two quotes start. In any other
     * line, each `"` pairs up with the next one, which needs no search before the reading.
     */
    texts: ReadonlyMap<number, QuotedText>;
    /**
     * Where the `\` of each `\"` is in an entry in the `"` of YAML, which takes it away: it is no part
     * of the line.
     */
    escapes: ReadonlySet<number>;
    /** In the order of the text, the quotes with no partner: none if they are not asked for. */
    lone: readonly LoneQuote[];
}

const NO_QUOTES: ListQuotes = { texts: new Map(), escapes: new Set(), lone: [] };

/**
 * The quotes of the Mechanic lines from `start` to `end`, where no key is, found before they are read,
 * as only its partner makes a `'` a quote. A line is an entry with all its rows, as YAML gives it.
 *
 * Where the quotes of YAML around an entry close on a later row, or not at all, the Reader reads it
 * with them, and `texts` has those of that line: the `'` that it starts with is YAML's, and `''` is a
 * quote in it. `lone` has those of what YAML reads (`textOfEntry`).
 */
export function quotesOfList(
    text: TextOfLines,
    start: number,
    end: number,
    withLone: boolean
): ListQuotes {
    const { written, asRead } = text;
    const matters = withLone ? /["']/ : /'|\\"/;
    if (!matters.test(asRead.substring(start, end))) {
        return NO_QUOTES;
    }
    const texts = new Map<number, QuotedText>();
    const escapes = new Set<number>();
    const lone: LoneQuote[] = [];
    for (const line of linesIn(asRead, start, end)) {
        const rows = asRead.substring(line.start, line.end);
        if (!/["']/.test(rows)) {
            continue;
        }
        const entryText = startOfEntryText(written, line.start);
        const around = quoteAround(text, entryText);
        const isInSingle = written[entryText] === "'";
        const from = around || isInSingle ? entryText + 1 : entryText;
        const read = quotesOf(asRead.substring(from, line.end), isInSingle ? "'" : undefined);
        if (rows.includes("'")) {
            for (const found of read.texts) {
                const quoted = { ...moved(found, from), inner: moved(found.inner, from) };
                texts.set(quoted.start, quoted);
                texts.set(quoted.inner.end, quoted);
            }
        }
        if (around === '"') {
            placesOf(rows, '\\"').forEach((escape) => escapes.add(line.start + escape.start));
        }
        // The rows before the first dash are of no entry.
        if (withLone && asRead.substring(line.start, entryText).includes('-')) {
            const entry = textOfEntry(text, entryText, line.end);
            if (entry) {
                const isAsRead = entry.around === around;
                const quotes = isAsRead ? read : quotesOf(entry.line, entry.around);
                lone.push(...loneQuotesOf(entry, quotes.lone));
            }
        }
    }
    return { texts, escapes, lone };
}

/** Those of the quotes with no partner of an entry that something follows on its line. */
function loneQuotesOf({ line, start, around }: TextOfEntry, quotes: TextPlace[]): LoneQuote[] {
    return quotes
        .filter((quote) => /\S/.test(line.substring(quote.end)))
        .map((place) => ({
            ...moved(place, start),
            quote: line[place.start] === '"' ? '"' : "'",
            entryStart: start,
            around,
        }));
}

function moved({ start, end }: TextPlace, by: number): TextPlace {
    return { start: start + by, end: end + by };
}

/** The lines from `start` to `end`, where no key is: an entry with all its rows each, but the first. */
function linesIn(text: string, start: number, end: number): TextPlace[] {
    const lines: TextPlace[] = [];
    let from = start;
    let indent = Infinity;
    for (let at = rowEnd(text, start) + 1; at < end; at = rowEnd(text, at) + 1) {
        const row = text.substring(at, rowEnd(text, at));
        if (startsEntryWithin(row, indent)) {
            lines.push({ start: from, end: at });
            from = at;
            indent = indentOf(row);
        }
    }
    lines.push({ start: from, end });
    return lines;
}
