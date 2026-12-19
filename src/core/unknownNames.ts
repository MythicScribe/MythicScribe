/**
 * What the Findings of a name on a Mechanic line that no Dataset knows say: the title of its
 * Object type, and the known name that `unknown-name` suggests. `mythicnodes/readNodes.ts` finds
 * the names.
 */
import { type ObjectTypeId } from '@core/datasets/objectTypes';
import { lineCommentFor } from '@core/textPlaces';
import { datasetsInUse } from '@core/datasets/datasetsInUse';

/** The words, as `A`, `A and B` or `A, B and C`. */
function listOf(words: string[]): string {
    return words.length < 2
        ? words.join('')
        : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** The message of `disabled-plugin-name`: the name, and the disabled plugins that know it. */
export function disabledPluginMessage(type: ObjectTypeId, name: string, plugins: string[]): string {
    return (
        `\`${name}\` is ${datasetsInUse().objectTypes.oneOf(type)} of ${listOf(plugins)}, which ` +
        `${plugins.length === 1 ? 'is' : 'are'} disabled in \`MythicScribe.enabledPlugins\`.`
    );
}

/** The message of `unknown-name`: the name, and the one known name near it, if one is. */
export function unknownNameMessage(type: ObjectTypeId, name: string, known: string[]): string {
    const near = rememberedNearName(name, known);
    return [
        `Unknown ${datasetsInUse().objectTypes.titleOf(type)} \`${name}\`.`,
        ...(near ? [`Did you mean \`${near}\`?`] : []),
        'If the name is right, add a Custom dataset that has it, set the Check to "off",',
        `or write \`${lineCommentFor('unknown-name')}\` above the line.`,
    ].join(' ');
}

/**
 * How many lists of known names keep their suggestions: the Object types of one file alternate,
 * and each new set of Datasets, or Lambda Mechanic that comes or goes, makes new lists.
 */
const maxKeptLists = 8;

/**
 * How many names each list keeps the suggestion of. Typing a name makes a new unknown name at
 * each letter, so without a bound a list would keep every name typed while its Datasets last.
 */
const maxKeptNames = 1000;

/**
 * The remembered suggestions. A list of known names is known by its names, not by its array: each
 * file builds its own arrays, and the names can change between files.
 */
const remembered = {
    /** The key of each list that a caller has handed in: its names, one per row. */
    keys: new WeakMap<readonly string[], string>(),
    /**
     * The suggestion of each lower-cased name, by the key of the list it was looked up in, the
     * most recently used list last.
     */
    byKey: new Map<string, Map<string, string | undefined>>(),

    /** The suggestions of a list, which becomes the most recently used; the oldest list goes. */
    of(known: readonly string[]): Map<string, string | undefined> {
        let key = this.keys.get(known);
        if (key === undefined) {
            key = known.join('\n');
            this.keys.set(known, key);
        }
        const suggestions = this.byKey.get(key) ?? new Map<string, string | undefined>();
        this.byKey.delete(key);
        this.byKey.set(key, suggestions);
        for (const oldest of this.byKey.keys()) {
            if (this.byKey.size <= maxKeptLists) {
                break;
            }
            this.byKey.delete(oldest);
        }
        return suggestions;
    },
};

/** `nearName`, remembered for the last few lists of known names. */
function rememberedNearName(name: string, known: readonly string[]): string | undefined {
    const suggestions = remembered.of(known);
    const lowerName = name.toLowerCase();
    if (suggestions.has(lowerName)) {
        return suggestions.get(lowerName);
    }
    if (suggestions.size >= maxKeptNames) {
        // The name remembered first goes: a Map keeps the order its keys were set in.
        suggestions.delete(suggestions.keys().next().value!);
    }
    const near = nearName(lowerName, known);
    suggestions.set(lowerName, near);
    return near;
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
