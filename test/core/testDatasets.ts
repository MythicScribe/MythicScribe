import {
    type BuiltInDatasets,
    builtInDatasets,
    type Datasets,
    type PublishedDatasets,
} from '../../src/core/datasets/publishedDatasets';
import {
    type Enum,
    type EnumDatasetValue,
    type EnumValues,
} from '../../src/core/datasets/types/Enum';
import { type SchemaDataset, type SchemaOption } from '../../src/core/datasets/types/Schema';

// The one place that knows how the files of Datasets are written: a test gives each Dataset by its
// kind and its name, as the Dataset shape has them, whatever the file is. It uses nothing of Node:
// the web tests make their files with it too.

/** These Datasets in a set: each in place of the one that the set has of its kind and name. */
function withDatasets(datasets: BuiltInDatasets, added: Datasets): BuiltInDatasets {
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

// Custom datasets are still written in shape 3, with a path for each Dataset. What follows writes
// the sections and the names that a test gives as those paths.

const FOLDER_OF_OBJECT_TYPE: Record<string, string> = {
    mechanic: 'mechanics',
    auracomponent: 'auracomponents',
    targeter: 'targeters',
    condition: 'conditions',
    trigger: 'triggers',
    aitarget: 'aitargets',
    aigoal: 'aigoals',
    consumeeffect: 'consumeeffects',
};

/** The sections that the Dataset shape has. */
const SECTIONS = new Set(Object.keys(builtInDatasets()));

/**
 * The content of a Custom dataset file with these Datasets. A test of data that cannot be read
 * casts it to `Datasets`.
 */
export function customDatasetFile(datasets: Datasets, shape = 3): object {
    return { shape, datasets: datasetsByPath(datasets) };
}

/** What the log calls the one Dataset of these, in a Custom dataset file. */
export function nameInLog(datasets: Datasets): string {
    return Object.keys(datasetsByPath(datasets))[0];
}

function datasetsByPath(datasets: Datasets): Record<string, unknown> {
    const byPath: Record<string, unknown> = {};
    const { plugins, minecraftVersions, fileTypes, metaKeywords } = datasets;
    for (const [objectType, byPlugin] of Object.entries(datasets.objects ?? {})) {
        for (const [plugin, mechanics] of Object.entries(byPlugin)) {
            byPath[`${FOLDER_OF_OBJECT_TYPE[objectType]}/${plugin}.json`] = Array.isArray(mechanics)
                ? mechanics.map((mechanic) => mechanic && { plugin, ...mechanic })
                : mechanics;
        }
    }
    for (const [name, { values, parts, description = '' }] of Object.entries(
        datasets.enums ?? {}
    )) {
        if (parts) {
            byPath[`composed/${name}.json`] = { description, parts: parts.map(partOfShape3) };
        }
        for (const [folder, listed] of Object.entries(valuesByFolder(values ?? {}))) {
            byPath[`${folder}/${name}.json`] = listed;
        }
    }
    for (const [name, schema] of Object.entries(datasets.schemas ?? {})) {
        byPath[`schemas/${name}.json`] = schemaOfShape3(schema);
    }
    for (const [plugin, placeholders] of Object.entries(datasets.placeholders ?? {})) {
        byPath[`placeholders/${plugin}.json`] = placeholders;
    }
    for (const [section, named] of Object.entries(datasets)) {
        if (!SECTIONS.has(section)) {
            for (const [name, dataset] of Object.entries(named)) {
                byPath[`${section}/${name}.json`] = dataset;
            }
        }
    }
    const lists = {
        'placeholders/metakeywords.json': metaKeywords,
        'meta/filetypes.json': fileTypes,
        'meta/plugins.json': plugins,
        'meta/minecraftversions.json': minecraftVersions,
    };
    return { ...byPath, ...Object.fromEntries(Object.entries(lists).filter(([, list]) => list)) };
}

/** The values of an Enum by the folder they are in: that of each Minecraft version, or of all. */
function valuesByFolder(values: NonNullable<Enum['values']>): Record<string, EnumValues> {
    const folders: Record<string, EnumValues> = {};
    for (const [key, variants] of Object.entries(values)) {
        for (const value of [variants].flat() as (EnumDatasetValue | null)[]) {
            const { versions, ...about } = value ?? {};
            for (const folder of versions?.map((version) => `versions/${version}/paper`) ?? [
                'mythic',
            ]) {
                folders[folder] = { ...folders[folder], [key]: value && about } as EnumValues;
            }
        }
    }
    return folders;
}

function partOfShape3(part: NonNullable<Enum['parts']>[number]) {
    return part?.source === 'objects'
        ? { ...part, objectType: FOLDER_OF_OBJECT_TYPE[part.objectType] }
        : part;
}

function schemaOfShape3(schema: SchemaDataset): SchemaDataset {
    return Object.fromEntries(
        Object.entries(schema).map(([key, option]) => [key, option && optionOfShape3(option)])
    );
}

function optionOfShape3({ lines, ...option }: SchemaOption): SchemaOption {
    return {
        ...option,
        ...(lines ? { of: lines } : {}),
        ...(option.keys ? { keys: schemaOfShape3(option.keys) } : {}),
        ...(option.parts
            ? { parts: option.parts.map((part) => part && optionOfShape3(part)) }
            : {}),
    };
}
