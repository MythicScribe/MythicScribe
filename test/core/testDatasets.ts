import {
    type BuiltInDatasets,
    type Datasets,
    type PublishedDatasets,
} from '../../src/core/datasets/publishedDatasets';

// The one place that knows how the files of Datasets are written: a test gives each Dataset by its
// kind and its name, as the Dataset shape has them, whatever the file is. It uses nothing of Node:
// the web tests make their files with it too.

/** These Datasets in a set: each in place of the one that the set has of its kind and name. */
export function withDatasets(datasets: BuiltInDatasets, added: Datasets): BuiltInDatasets {
    const objects = { ...datasets.objects };
    for (const [objectType, plugins] of Object.entries(added.objects ?? {})) {
        objects[objectType] = { ...objects[objectType], ...plugins };
    }
    return {
        plugins: added.plugins ?? datasets.plugins,
        minecraftVersions: added.minecraftVersions ?? datasets.minecraftVersions,
        objectTypes: { ...datasets.objectTypes, ...added.objectTypes },
        objects,
        schemas: { ...datasets.schemas, ...added.schemas },
        fileTypes: { ...datasets.fileTypes, ...added.fileTypes },
        enums: { ...datasets.enums, ...added.enums },
        placeholders: { ...datasets.placeholders, ...added.placeholders },
        metaKeywords: added.metaKeywords ?? datasets.metaKeywords,
        wikiSources: added.wikiSources ?? datasets.wikiSources,
        externalTools: added.externalTools ?? datasets.externalTools,
        specialCharacters: { ...datasets.specialCharacters, ...added.specialCharacters },
    };
}

/** The text of a Published datasets file with these Datasets alone. */
export function publishedText(datasets: Datasets, build = 0): string {
    return JSON.stringify({ shape: 4, build, datasets });
}

/** The text of a Published datasets file, with these Datasets in it and this build number. */
export function changedText(
    published: PublishedDatasets,
    datasets: Datasets,
    build = published.build
): string {
    return publishedText(withDatasets(published.datasets, datasets), build);
}

/**
 * The content of a Custom dataset file with these Datasets. A test of data that cannot be read
 * casts it to `Datasets`.
 */
export function customDatasetFile(datasets: Datasets, shape = 4): object {
    return { shape, datasets };
}

/** How many names lead to a Dataset below its section: none to one that is the whole section. */
const NAMES_OF_SECTION: Record<string, number> = {
    objectTypes: 1,
    objects: 2,
    schemas: 1,
    fileTypes: 1,
    enums: 1,
    placeholders: 1,
};

/** What the log calls the first Dataset of these, in a Custom dataset file: `enums.mymode`. */
export function nameInLog(datasets: Datasets): string {
    const [section] = Object.keys(datasets);
    const place = [section];
    let below = (datasets as Record<string, unknown>)[section];
    for (let count = NAMES_OF_SECTION[section] ?? 0; count > 0; count--) {
        const [[name, named]] = Object.entries(below as object);
        place.push(name);
        below = named;
    }
    return place.join('.');
}
