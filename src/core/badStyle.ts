/**
 * The spellings that MythicMobs accepts but that are bad practice: what the Finding of each says,
 * and what is right in its place. What reads a file finds where they are: `mechanicLine.ts` those of
 * its lines, and `schemas/schemaElement.ts` its keys.
 */
import type { TextPlace } from './textPlaces';

/** A stretch of a text that is bad practice, for the Check `style` to report. */
export interface BadStyle extends TextPlace {
    message: string;
    /**
     * What to write in its place: the file then says the same to MythicMobs, but for a key in a
     * file whose plugin reads the exact key alone, which it reads only then.
     */
    right: string;
}

/** A bad style of a file, with where it is in the sections of the file. */
export interface PlacedBadStyle extends BadStyle {
    /**
     * Where each key that it is under starts, from the top of the file, as its rows are read: a row
     * of a text in quotes can look like a key, and only the YAML of the file tells that it is none.
     */
    under: readonly number[];
}

/** A dash with no blank after it, which starts an entry of an inline list all the same. */
export function dashWithNoBlank(at: number): BadStyle {
    return { start: at, end: at + 1, message: 'Write a space after the `-`', right: '- ' };
}

/** Blanks before the braces of a condition, which holds the attributes in them all the same. */
export function blanksBeforeBraces(start: number, end: number): BadStyle {
    return { start, end, message: 'Write no space before the `{`', right: '' };
}

/** A key of an Option, or of an Alias, in another case than the Schema has it: its name, in `quote`s. */
export function keyInAnotherCase(
    start: number,
    end: number,
    name: string,
    quote: string
): BadStyle {
    return { start, end, message: `Write \`${name}\``, right: quote + name + quote };
}
