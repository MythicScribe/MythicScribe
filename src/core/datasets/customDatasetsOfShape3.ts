/**
 * Custom datasets of shape 3, the one that a Custom dataset is still written in: its Datasets are
 * under paths, which say what each one is, where the Published datasets have sections and names.
 * Nothing else knows those paths, but the messages of the log that name one. It goes, whole, once
 * Custom datasets take the shape of the Published datasets.
 */
import { type FileType } from '../fileTypes';
import { datasetName } from './legacyDatasets';
import { isObject } from './publishedDatasets';
import { type ComposedEnumPart } from './types/Enum';
import { lineObjectTypes, type SchemaDataset, type SchemaOption } from './types/Schema';

const CUSTOM_DATASET_SHAPE = 3;

/** The Object type of the Mechanics in each folder that has them. */
const OBJECT_TYPE_OF_FOLDER = {
    mechanics: 'mechanic',
    auracomponents: 'auracomponent',
    targeters: 'targeter',
    conditions: 'condition',
    triggers: 'trigger',
    aitargets: 'aitarget',
    aigoals: 'aigoal',
    consumeeffects: 'consumeeffect',
} as const;

type ObjectTypeOfFolder = (typeof OBJECT_TYPE_OF_FOLDER)[keyof typeof OBJECT_TYPE_OF_FOLDER];

/**
 * What the Dataset at a path of a Custom dataset is, as `$defs.DatasetsByPath` of the Dataset
 * shape maps it: the Mechanics of a registry, a Schema, the File types, a Composed Enum, an Enum
 * (of one Minecraft version, or of all), the Meta keywords, the Placeholders of a Plugin, or a
 * Dataset that the loader leaves out, saying why.
 */
type CustomDatasetKind =
    | { kind: 'mechanics'; registry: ObjectTypeOfFolder }
    | { kind: 'schema'; name: string }
    | { kind: 'file types' }
    | { kind: 'composed enum'; name: string }
    | { kind: 'enum'; identifier: string; minecraftVersion?: string }
    | { kind: 'metakeywords' }
    | { kind: 'placeholders'; plugin: string }
    | { kind: 'left out'; why: string };

/** What the Dataset at this path of a Custom dataset is: left out at a path of no kind. */
export function customDatasetKindOf(path: string): CustomDatasetKind {
    const [folder, file, ...below] = path.split('/');
    const name = datasetName(path);
    if (file && below.length === 0) {
        if (Object.hasOwn(OBJECT_TYPE_OF_FOLDER, folder)) {
            const registry = OBJECT_TYPE_OF_FOLDER[folder as keyof typeof OBJECT_TYPE_OF_FOLDER];
            return { kind: 'mechanics', registry };
        }
        if (folder === 'composed') {
            return { kind: 'composed enum', name };
        }
        if (path === 'placeholders/metakeywords.json') {
            return { kind: 'metakeywords' };
        }
        if (folder === 'placeholders') {
            return { kind: 'placeholders', plugin: file.replace(/\.json$/, '') };
        }
        if (path === 'meta/filetypes.json') {
            return { kind: 'file types' };
        }
    }
    if (folder === 'mythic') {
        return { kind: 'enum', identifier: name };
    }
    if (folder === 'versions' && file && below.length > 0) {
        return { kind: 'enum', identifier: name, minecraftVersion: file };
    }
    if (folder === 'schemas' && file) {
        return { kind: 'schema', name: withoutFolder(path).replace(/\.json$/, '') };
    }
    if (folder === 'meta') {
        return { kind: 'left out', why: 'a Custom dataset cannot add to the lists of meta/' };
    }
    return { kind: 'left out', why: 'no kind of Dataset is at this path' };
}

/** Each Dataset under its path, `.json` included. */
type DatasetsByPath = Record<string, unknown>;

/**
 * The Datasets of a Custom dataset file, `{ "shape": 3, "datasets": { … } }`, by their paths. It
 * throws, saying why, for a file of another shape, or without an object of Datasets.
 */
export function parseCustomDatasets(file: unknown): DatasetsByPath {
    if (!isObject(file)) {
        throw new Error('it is not a JSON object');
    }
    if (!isObject(file.datasets)) {
        throw new Error('it has no object of Datasets');
    }
    if (file.shape !== CUSTOM_DATASET_SHAPE) {
        throw new Error(`its shape is ${JSON.stringify(file.shape)}, not ${CUSTOM_DATASET_SHAPE}`);
    }
    return file.datasets;
}

/**
 * A new Custom dataset, as "Add Custom Dataset" starts one: of this shape, with one example
 * Mechanic whose empty fields are written out, so that the author sees each field to fill in.
 */
export function startedCustomDataset(): { shape: number; datasets: DatasetsByPath } {
    return {
        shape: CUSTOM_DATASET_SHAPE,
        datasets: {
            'mechanics/MyPlugin.json': [
                {
                    plugin: 'MyPlugin',
                    class: 'MyMechanic',
                    name: ['mymechanic'],
                    description: null,
                    link: '',
                    attributes: [],
                },
            ],
        },
    };
}

// What the Datasets themselves say otherwise in shape 3, turned into the shape of today.

/** A Schema's name without the folder that shape 3 lets it have, such as `config/`. */
function withoutFolder(schema: string): string {
    return schema.slice(schema.lastIndexOf('/') + 1);
}

/** The options of a Schema: the Object type of a list's lines is in `lines`, and not in `of`. */
export function schemaOfToday(schema: SchemaDataset): SchemaDataset {
    return Object.fromEntries(
        Object.entries(schema).map(([key, option]) => [key, optionOfToday(option)])
    );
}

function optionOfToday({ of, ...option }: SchemaOption): SchemaOption {
    const isLines = (lineObjectTypes as readonly unknown[]).includes(of);
    return {
        ...option,
        ...(of === undefined ? {} : isLines ? { lines: of } : { of }),
        // A folder is before the Schema's name alone: no section of an `extends` has one.
        ...(option.extends ? { extends: option.extends.replace(/^[^.]*\//, '') } : {}),
        ...(option.keys ? { keys: schemaOfToday(option.keys) } : {}),
        ...(option.parts ? { parts: option.parts.map(optionOfToday) } : {}),
    };
}

/** The File types, with the names of their Schemas without a folder. */
export function fileTypesOfToday(fileTypes: Record<string, FileType>): Record<string, FileType> {
    return Object.fromEntries(
        Object.entries(fileTypes).map(([key, { schema, sections, ...fileType }]) => [
            key,
            {
                ...fileType,
                ...(schema ? { schema: withoutFolder(schema) } : {}),
                ...(sections
                    ? {
                          sections: Object.fromEntries(
                              Object.entries(sections).map(([section, name]) => [
                                  section,
                                  withoutFolder(name),
                              ])
                          ),
                      }
                    : {}),
            },
        ])
    );
}

/** A part of a Composed Enum: it names an Object type, and not the folder of its Mechanics. */
export function partOfToday(part: ComposedEnumPart): ComposedEnumPart {
    if (part.source === 'options') {
        return { ...part, schema: withoutFolder(part.schema) };
    }
    if (part.source === 'objects' && Object.hasOwn(OBJECT_TYPE_OF_FOLDER, part.objectType)) {
        const folder = part.objectType as keyof typeof OBJECT_TYPE_OF_FOLDER;
        return { ...part, objectType: OBJECT_TYPE_OF_FOLDER[folder] };
    }
    return part;
}
