import { type SpecialCharacterDataset } from './types/generated';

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
 * The Special characters of a set of Datasets, by tag: the built-in ones, then those of the Custom
 * datasets, in their order (ADR 0004). A later dataset's Special character takes the place of an
 * earlier one's of the same tag.
 */
export class SpecialCharacters {
    private readonly byTag: ReadonlyMap<string, string>;

    constructor(builtIn: SpecialCharacterDataset = {}, custom: SpecialCharacterDataset[] = []) {
        this.byTag = new Map([builtIn, ...custom].flatMap((dataset) => Object.entries(dataset)));
    }

    /**
     * The text with each Special character turned back into its character, as MythicMobs reads it:
     * in one pass from the left, with what a tag gives not read again, so `<^dot2>` gives `<^dot>`.
     * A tag that no Special character has stays as written.
     */
    turnedBack(text: string): string {
        return text.replace(new RegExp(TAG, 'g'), (tag) => this.byTag.get(tag) ?? tag);
    }
}
