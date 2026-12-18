import { type SpecialCharacterDataset } from './types/generated';

/** The Special characters in use, by tag: the built-in ones, with the Custom datasets' merged in. */
let inUse = new Map<string, string>();

/**
 * What a tag of a Special character is, as the Dataset shape says: a `<`, then no `<`, `>` or
 * space, then a `>`, as `<&co>`. No two can overlap, and none starts inside another.
 */
const TAG = '<[^<>\\s]+>';

/** Whether the text is a tag that a Special character can have, such as `<&co>`. */
export function isSpecialCharacterTag(text: string): boolean {
    return new RegExp(`^${TAG}$`).test(text);
}

/**
 * Puts the Special characters in use: the built-in ones, then those of the Custom datasets, in
 * their order (ADR 0004). A later dataset's Special character takes the place of an earlier
 * one's of the same tag.
 */
export function setSpecialCharacters(
    builtIn: SpecialCharacterDataset,
    custom: SpecialCharacterDataset[] = []
): void {
    inUse = new Map([builtIn, ...custom].flatMap((dataset) => Object.entries(dataset)));
}

/**
 * The text with each Special character in use turned back into its character, as MythicMobs reads
 * it: in one pass from the left, with what a tag gives not read again, so `<^dot2>` gives `<^dot>`.
 * A tag that no Special character has stays as written.
 */
export function withSpecialCharactersTurnedBack(text: string): string {
    return text.replace(new RegExp(TAG, 'g'), (tag) => inUse.get(tag) ?? tag);
}
