import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import { datasetsInUse } from '../../src/core/datasets/datasetsInUse';
import {
    type BuiltInDatasets,
    parsePublishedDatasets,
    type PublishedDatasets,
    PUBLISHED_DATASETS_FILE,
} from '../../src/core/datasets/publishedDatasets';
import { type ObjectTypeId } from '../../src/core/datasets/objectTypes';
import { type Enum } from '../../src/core/datasets/types/Enum';
import { type NodeKind } from '../../src/core/fileType';
import { type FileType } from '../../src/core/fileTypes';

/**
 * The root of this checkout: the folder of the extension. The tests run from `test/` under `tsx`,
 * and from `dist/` in VS Code, so it is the nearest folder up that holds a `package.json`.
 */
export function checkoutRoot(): string {
    let folder = __dirname;
    while (!fs.existsSync(path.join(folder, 'package.json'))) {
        const parent = path.dirname(folder);
        if (parent === folder) {
            throw new Error(`No package.json above ${__dirname}`);
        }
        folder = parent;
    }
    return folder;
}

/** The shipped Published datasets, read and parsed once per process: the file is 2.5 MB. */
let shippedFile: PublishedDatasets | undefined;

/**
 * The Published datasets that the extension ships: the Bundled copy of this checkout. CI runs the
 * tests on the newest one, so a test checks only what new data will not change. Every test shares
 * them, so they are frozen: a test that changes a part takes a `structuredClone` of it first.
 */
export function readShippedFile(): PublishedDatasets {
    if (!shippedFile) {
        const text = fs.readFileSync(path.join(checkoutRoot(), PUBLISHED_DATASETS_FILE), 'utf8');
        shippedFile = deepFreeze(parsePublishedDatasets(text));
    }
    return shippedFile;
}

/** Freezes a value, and each object and array in it. */
function deepFreeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const part of Object.values(value)) {
            deepFreeze(part);
        }
    }
    return value;
}

/** The Datasets that the extension ships. */
export function shippedDatasets(): BuiltInDatasets {
    return readShippedFile().datasets;
}

/** The file types that the extension ships. */
export function shippedFileTypes(): Record<string, FileType> {
    return shippedDatasets().fileTypes;
}

/** Each sign of an Object type that the extension ships: the data can add one. */
export function shippedSigns(type: ObjectTypeId): string[] {
    const signs = Object.keys(shippedDatasets().objectTypes[type].signs ?? {});
    assert.ok(signs.length > 0, `the shipped Object type ${type} has signs`);
    return signs;
}

/**
 * The Enum of a kind's Built-in names, as the code finds it: through `builtInNamesOf`, so once the
 * shipped File types are in use. A test names that Enum through this, as the data can rename it.
 */
export function shippedBuiltInNames(kind: NodeKind): string {
    const names = datasetsInUse().fileTypes.builtInNamesOf(kind);
    assert.ok(names, `the shipped File type ${kind} has Built-in names`);
    return names;
}

/**
 * The parts of each Composed Enum that the extension ships whose name `isAdded` takes, as Enums by
 * their names: a test puts them in use with its own Datasets (`useDatasets`), as an Enum draws from
 * Nodes, and its words are Links, while the Datasets in use say so.
 */
export function shippedComposedEnums(
    isAdded: (name: string) => boolean = () => true
): Record<string, Pick<Enum, 'parts'>> {
    return Object.fromEntries(
        Object.entries(shippedDatasets().enums).flatMap(([name, { parts }]) =>
            parts && isAdded(name) ? [[name, { parts }]] : []
        )
    );
}

/**
 * A shipped File type with `nodes` and a folder, of a Plugin other than MythicMobs, with its key:
 * a test turns off its Plugin without turning off the mobs, whose Nodes it checks too.
 */
export function shippedNodeFileTypeOfOtherPlugin(): [
    kind: string,
    type: FileType & { folder: string },
] {
    const found = Object.entries(shippedFileTypes()).find(
        ([, type]) => type.nodes && type.plugin !== 'MythicMobs' && type.folder
    );
    assert.ok(
        found,
        'a shipped File type with nodes and a folder, of another Plugin than MythicMobs'
    );
    return found as [string, FileType & { folder: string }];
}
