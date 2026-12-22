// The build scripts read this file too, so it uses nothing of VS Code.
import type { FileType } from './datasets/types/generated';

/** A type of config file, generated from `json-schemas/datasets-v4.shape.json`, the Dataset shape. */
export type { FileType };

const SEPARATOR = '[\\\\\\/]';
const EXTENSION = '\\.(yaml|yml|txt)$';

/**
 * The regex that the path of a file of this type matches. What the type says of its files are names,
 * so a character of theirs that means something in a regex stands for itself.
 */
export function getFileRegex({ folder, file, identifiers }: FileType): string {
    const places: string[] = [];
    if (folder) {
        const path = folder.split('/').map((name) => anyCase(escaped(name)));
        places.push(SEPARATOR + path.join(SEPARATOR) + SEPARATOR);
    }
    if (file) {
        const path = escaped(file.replace(/\.\w+$/, '')).replaceAll('/', SEPARATOR);
        places.push(SEPARATOR + path + EXTENSION);
    }
    if (identifiers) {
        const names = identifiers.map((name) => ignoreCase(escaped(name))).join('|');
        places.push(`${SEPARATOR}[Ff]iles${SEPARATOR}.*\\.(${names})${EXTENSION}`);
    }
    return places.join('|');
}

/** A name as a regex that matches it alone. */
function escaped(name: string): string {
    return name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}

/** A name in any case. */
function ignoreCase(name: string): string {
    return name.replace(/[a-z]/gi, (letter) => `[${letter.toUpperCase()}${letter.toLowerCase()}]`);
}

/** A name whose words can start with a capital or not, such as `[Dd]rop[Tt]ables`. */
function anyCase(name: string): string {
    return name.replace(
        /^[a-z]|[A-Z]/g,
        (letter) => `[${letter.toUpperCase()}${letter.toLowerCase()}]`
    );
}
