import { type FileType } from '../fileTypes';
import {
    getKeySchema,
    Schema,
    SchemaElement,
    SchemaElementSpecialKeys,
    SchemaElementTypes,
} from '../objectInfos';
import { getLogger } from '../log';
import { type BuiltInDatasets } from './publishedDatasets';
import { convertSchema, SchemaSources } from './schemaConversion';
import type { ScribeEnumHandlerImpl } from './ScribeEnum';
import type { ObjectTypeId, ObjectTypes } from './objectTypes';
import { SchemaDataset } from './types/Schema';

/**
 * The Schemas of a set of Datasets, each built new from its Dataset with the Enums and the Object
 * types of the set: what a section extends is looked up among them.
 */
export class Schemas {
    private readonly byName = new Map<string, Schema>();
    /** `<name>:<Object type>` -> the keys of the Schema that hold lines of the type. */
    private readonly lineKeysOf = new Map<string, string[]>();
    private readonly triggerTypesOf = new Map<string, Map<string, string[]>>();
    private readonly wholeFile = new WeakSet<Schema>();

    constructor(datasets: NamedSchema[], enums: ScribeEnumHandlerImpl, objectTypes: ObjectTypes) {
        const sources: SchemaSources = {
            getSchema: (name) => this.get(name),
            getEnum: (name, nodes) => enums.getEnum(name)?.getDataset(nodes),
            objectTypes,
        };
        for (const { name, data } of datasets) {
            try {
                this.byName.set(name, convertSchema(name, data, sources));
            } catch (error) {
                getLogger().error(error, `Failed to load the Schema ${name}`);
            }
        }
        this.findLineKeys(objectTypes.ids());
        getLogger().debug(`Loaded ${datasets.length} Schemas`);
    }

    /** A Schema by its name, such as `mob` or `config-mobs`: an empty one when the set has none. */
    get(name: string): Schema {
        return this.byName.get(name) ?? {};
    }

    /**
     * The Schema of a file type, or undefined if it has none: the Schema it names, or one of its
     * key, with its sections. The set keeps it, as the File types are built.
     */
    ofFileType(type: string, { schema: name, sections, wholeFile }: FileType): Schema | undefined {
        if (!name && !sections) {
            return undefined;
        }
        const key = name ?? type;
        let schema = this.byName.get(key);
        if (!schema) {
            schema = {};
            this.byName.set(key, schema);
        }
        for (const [section, entry] of Object.entries(sections ?? {})) {
            schema[section] = {
                type: SchemaElementTypes.KEY,
                description: '',
                keys: {
                    [SchemaElementSpecialKeys.WILDKEY]: {
                        type: SchemaElementTypes.KEY,
                        display: 'New Entry',
                        description: '',
                        keys: this.get(entry),
                    },
                },
            };
        }
        if (wholeFile) {
            this.wholeFile.add(schema);
        }
        return schema;
    }

    /** Whether the Schema is that of a whole file, not of each of its top-level keys. */
    isWholeFile(schema: Schema): boolean {
        return this.wholeFile.has(schema);
    }

    /** The keys of a Schema whose lines run on Triggers -> the types of those. */
    triggerTypes(name: string): Map<string, string[]> {
        return this.triggerTypesOf.get(name) ?? new Map();
    }

    /** The keys of a Schema that hold lines of an Object type, such as `Conditions`. */
    lineKeys(name: string, lines: ObjectTypeId): string[] {
        return this.lineKeysOf.get(`${name}:${lines}`) ?? [];
    }

    /** Finds the keys of lines in every Schema, some of which hold others. */
    private findLineKeys(objectTypeIds: ObjectTypeId[]): void {
        for (const [name, schema] of this.byName) {
            const found = flattenSchema(schema);
            for (const lines of objectTypeIds) {
                const keys = found.filter(([, element]) => element.lines === lines);
                this.lineKeysOf.set(`${name}:${lines}`, [...new Set(keys.map(([key]) => key))]);
            }
            const types = new Map<string, string[]>();
            for (const [key, { triggers }] of found) {
                if (triggers) {
                    types.set(key, [...(types.get(key) ?? []), ...triggers]);
                }
            }
            this.triggerTypesOf.set(name, types);
        }
    }
}

function flattenSchema(schema: Schema): [string, SchemaElement][] {
    return Object.entries(schema).flatMap(([key, element]): [string, SchemaElement][] => {
        // What a section extends is found where it is, and may lead back here.
        const keys = 'keys' in element && element.keys ? element.keys : {};
        const inner = typeof keys === 'function' ? [] : flattenSchema(getKeySchema(keys));
        return [[key, element], ...inner];
    });
}

/** A Schema Dataset, with its name. */
export interface NamedSchema {
    name: string;
    data: SchemaDataset;
}

/**
 * The Schemas with those of the Custom datasets merged in, by Option: a Custom option replaces
 * the whole built-in one of its key, and adds itself beside the others; a Schema of a new name is
 * added. A Custom option at the key of a built-in Alias is its own option, as a key of a section
 * wins over an Alias (`withAliases` in `schemaConversion.ts`).
 */
export function withCustomSchemas(
    builtIn: BuiltInDatasets['schemas'],
    custom: NamedSchema[]
): NamedSchema[] {
    const merged = new Map(Object.entries(builtIn));
    for (const { name, data } of custom) {
        merged.set(name, { ...merged.get(name), ...data });
    }
    return [...merged].map(([name, data]) => ({ name, data }));
}
