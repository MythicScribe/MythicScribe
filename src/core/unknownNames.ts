/**
 * What the Findings of a name on a Mechanic line that no Dataset knows say: the title of its
 * Object type, and the known name that `unknown-name` suggests. `mythicnodes/readNodes.ts` finds
 * the names.
 */
import { type ObjectTypeId, oneOf, titleOf } from '@core/datasets/objectTypes';
import { lineCommentFor } from '@core/textPlaces';

/** The words, as `A`, `A and B` or `A, B and C`. */
function listOf(words: string[]): string {
    return words.length < 2
        ? words.join('')
        : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** The message of `disabled-plugin-name`: the name, and the disabled plugins that know it. */
export function disabledPluginMessage(type: ObjectTypeId, name: string, plugins: string[]): string {
    return (
        `\`${name}\` is ${oneOf(type)} of ${listOf(plugins)}, which ` +
        `${plugins.length === 1 ? 'is' : 'are'} disabled in \`MythicScribe.enabledPlugins\`.`
    );
}

/** The message of `unknown-name`: the name, and the one known name near it, if one is. */
export function unknownNameMessage(type: ObjectTypeId, name: string, known: string[]): string {
    const near = rememberedNearName(name, known);
    return [
        `Unknown ${titleOf(type)} \`${name}\`.`,
        ...(near ? [`Did you mean \`${near}\`?`] : []),
        'If the name is right, add a Custom dataset that has it, set the Check to "off",',
        `or write \`${lineCommentFor('unknown-name')}\` above the line.`,
    ].join(' ');
}

/**
 * How many lists of known names keep their suggestions: the Object types of one file alternate,
 * and each new set of Datasets, or Lambda Mechanic that comes or goes, makes new lists.
 */
const keptLists = 8;

/** The key of each list of known names that a caller has handed in: its names, one per row. */
const keysOfLists = new WeakMap<readonly string[], string>();

/**
 * The suggestion of each lower-cased name, by the key of the list of known names it was looked
 * up in, the most recently used list last. A list is known by its names, not by its array: each
 * file builds its own arrays, and the names can change between files.
 */
const suggestionsByList = new Map<string, Map<string, string | undefined>>();

/** `nearName`, remembered for the last few lists of known names. */
function rememberedNearName(name: string, known: readonly string[]): string | undefined {
    let key = keysOfLists.get(known);
    if (key === undefined) {
        key = known.join('\n');
        keysOfLists.set(known, key);
    }
    const suggestions = suggestionsByList.get(key) ?? new Map<string, string | undefined>();
    suggestionsByList.delete(key);
    suggestionsByList.set(key, suggestions);
    for (const oldest of suggestionsByList.keys()) {
        if (suggestionsByList.size <= keptLists) {
            break;
        }
        suggestionsByList.delete(oldest);
    }
    const lowerName = name.toLowerCase();
    if (!suggestions.has(lowerName)) {
        suggestions.set(lowerName, nearName(lowerName, known));
    }
    return suggestions.get(lowerName);
}

/** The one known name that is one or two letters away from the name, case ignored, if one is. */
function nearName(name: string, known: readonly string[]): string | undefined {
    const lowerName = name.toLowerCase();
    const near = new Map<string, string>();
    for (const other of known) {
        const lowerOther = other.toLowerCase();
        if (!near.has(lowerOther) && editDistance(lowerName, lowerOther, 2) <= 2) {
            near.set(lowerOther, other);
        }
    }
    return near.size === 1 ? [...near.values()][0] : undefined;
}

/**
 * The Levenshtein distance between two words, or more than `most` when it is more: words whose
 * lengths differ by more than `most` are not compared.
 */
function editDistance(a: string, b: string, most: number): number {
    if (Math.abs(a.length - b.length) > most) {
        return most + 1;
    }
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            const substitution = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
            current.push(Math.min(previous[j] + 1, current[j - 1] + 1, substitution));
        }
        previous = current;
    }
    return previous[b.length];
}
