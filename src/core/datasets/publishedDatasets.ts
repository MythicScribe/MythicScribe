// Uses nothing of VS Code: the build scripts read the Published datasets with it too.

import type { Datasets, PublishedDatasets as PublishedDatasetsFile } from './types/generated';

export type { Datasets } from './types/generated';

/** The shape of the Datasets, built-in and Custom, that this version of the extension reads. */
export const DATASET_SHAPE = 4;

/** The Published datasets file: the Bundled copy is at the root of the extension. */
export const PUBLISHED_DATASETS_FILE = `datasets-v${DATASET_SHAPE}.json`;

/** The Dataset shape: the JSON Schema of the Published datasets, which MythicChecker writes here. */
export const DATASET_SHAPE_FILE = `json-schemas/datasets-v${DATASET_SHAPE}.shape.json`;

/** Where MythicChecker publishes the newest Published datasets. */
export const PUBLISHED_DATASETS_URL = `https://raw.githubusercontent.com/MythicScribe/MythicScribe-Data/published/${PUBLISHED_DATASETS_FILE}`;

/**
 * The same file through jsDelivr, asked when raw fails: jsDelivr keeps a branch for up to 12 hours,
 * so its copy can be older.
 */
export const PUBLISHED_DATASETS_FALLBACK_URL = `https://cdn.jsdelivr.net/gh/MythicScribe/MythicScribe-Data@published/${PUBLISHED_DATASETS_FILE}`;

/**
 * The built-in Datasets of one Published datasets file, in one section for each kind, each by its
 * name: MythicChecker owns the sections (its ADR 0004). Every section is there.
 */
export type BuiltInDatasets = Required<Datasets>;

export interface PublishedDatasets extends PublishedDatasetsFile {
    datasets: BuiltInDatasets;
}

/** Whether a value of JSON is an object, and not `null` or a list. */
export function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The sections of Datasets of a file of the Dataset shape, whatever is in them. It throws, saying
 * why, for a file of another shape, or without an object of Datasets.
 */
export function sectionsOfFile(file: unknown): Record<string, unknown> {
    if (!isObject(file)) {
        throw new Error('it is not a JSON object');
    }
    if (file.shape !== DATASET_SHAPE) {
        throw new Error(
            `its shape is ${JSON.stringify(file.shape)}, and the one that is read is ${DATASET_SHAPE}`
        );
    }
    if (!isObject(file.datasets)) {
        throw new Error('it has no object of Datasets');
    }
    return file.datasets;
}

/**
 * The Published datasets in this text. It throws, saying why, when the text is not whole, valid
 * JSON of the shape this version reads, with a build number: such a file counts as unreadable.
 */
export function parsePublishedDatasets(text: string): PublishedDatasets {
    const file = JSON.parse(text) as PublishedDatasetsFile;
    const datasets = builtInDatasets(sectionsOfFile(file));
    if (!Number.isInteger(file.build)) {
        throw new Error(`its build number is ${JSON.stringify(file.build)}, not a whole number`);
    }
    return { ...file, datasets };
}

/**
 * Every section of these Datasets. A section, or a Dataset of one, that is missing or of another
 * kind than the Dataset shape says reads as an empty one.
 */
export function builtInDatasets(datasets: Datasets = {}): BuiltInDatasets {
    return {
        plugins: listOf(datasets.plugins),
        minecraftVersions: listOf(datasets.minecraftVersions),
        objectTypes: objectsIn(datasets.objectTypes),
        objects: mapValues(objectsIn(datasets.objects), (plugins) =>
            mapValues(plugins, (mechanics) => listOf(mechanics))
        ),
        schemas: objectsIn(datasets.schemas),
        fileTypes: objectsIn(datasets.fileTypes),
        enums: objectsIn(datasets.enums),
        placeholders: objectsIn(datasets.placeholders),
        metaKeywords: listOf(datasets.metaKeywords),
        wikiSources: listOf(datasets.wikiSources),
        externalTools: listOf(datasets.externalTools),
        specialCharacters: textsIn(datasets.specialCharacters),
    };
}

function listOf<T>(dataset: T[] | undefined): T[] {
    return Array.isArray(dataset) ? dataset : [];
}

/** A section of texts by their keys, with only the values that are texts. */
function textsIn(section: Record<string, string> | undefined): Record<string, string> {
    const texts = isObject(section) ? section : {};
    return Object.fromEntries(Object.entries(texts).filter(([, text]) => typeof text === 'string'));
}

/** A section of objects by their names, with an empty object in place of anything else. */
function objectsIn<T extends object>(section: Record<string, T> | undefined): Record<string, T> {
    const objects = isObject(section) ? (section as Record<string, T>) : {};
    return mapValues(objects, (dataset) => (isObject(dataset) ? dataset : ({} as T)));
}

/** The object with what `map` makes of each of its values. */
export function mapValues<T, R>(
    object: Record<string, T>,
    map: (value: T, key: string) => R
): Record<string, R> {
    return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, map(value, key)]));
}
