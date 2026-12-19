/**
 * The Datasets in use: one value, which {@link putInUse} builds new from the files of a set of
 * Datasets and puts in use in one step, in place of the old one ([ADR 0007]). Each part of it, and
 * each view made of the parts (the condition actions of their Enum, one registry for each Object
 * type, the File types with their Schemas), is of that set alone. Before the first set, an empty one
 * is in use. Readers take the part they need from {@link datasetsInUse}.
 *
 * [ADR 0007]: ../../../docs/adr/0007-the-nodes-in-use-are-passed-the-datasets-in-use-are-one-holder.md
 */
import { FileTypes } from '../fileType';
import { getLogger } from '../log';
import { onSettingsChange } from '../settings';
import { addEnumDataset } from './composedEnums';
import { ConditionActions } from './conditionActions';
import {
    addCustomEnums,
    addCustomMechanics,
    customExternalTools,
    customFileTypes,
    customObjectTypes,
    customPlaceholders,
    customSchemas,
    customSpecialCharacters,
    customWikiSources,
    type DatasetOfCustom,
} from './customDatasets';
import type { BuiltInFile, DatasetFiles } from './datasetFiles';
import { externalToolsOf } from './externalTools';
import { ObjectTypes } from './objectTypes';
import { type BuiltInDatasets, builtInDatasets } from './publishedDatasets';
import { ScribeEnumHandlerImpl } from './ScribeEnum';
import { Registries } from './ScribeMechanic';
import { Placeholders, placeholdersOf } from './ScribePlaceholder';
import { Schemas, withCustomSchemas } from './schemaDatasets';
import { SpecialCharacters } from './specialCharacters';
import type { ExternalTool } from './types/generated';
import { WikiSources } from './wikiSources';

/** A set of Datasets, built: each part, and the views made of them. */
export interface DatasetsInUse {
    /** The files that it was built from: none for the empty set in use before the first. */
    readonly files: DatasetFiles | undefined;
    readonly objectTypes: ObjectTypes;
    readonly enums: ScribeEnumHandlerImpl;
    readonly registries: Registries;
    readonly schemas: Schemas;
    readonly conditionActions: ConditionActions;
    readonly placeholders: Placeholders;
    readonly wikiSources: WikiSources;
    readonly externalTools: readonly ExternalTool[];
    readonly specialCharacters: SpecialCharacters;
    readonly fileTypes: FileTypes;
}

let inUse = built(undefined);

onSettingsChange(() => inUse.fileTypes.forgetKnown());

/** The set of Datasets in use. */
export function datasetsInUse(): DatasetsInUse {
    return inUse;
}

/**
 * Builds a set of Datasets into new objects and puts it in use, in one step: until it is built,
 * the set before stays in use, and stays when the build throws. The Object types come first, as
 * each has its registry and the Schemas name them, then the Enums, as the Mechanics, the Schemas
 * and the placeholders use them, then the Mechanics, then the Schemas and the rest (the condition
 * actions of their Enum, the Wiki sources among them), the File types last, as they use the
 * Schemas. The Composed Enums read each part that comes after them once it is built. The Custom
 * datasets come after the built-in ones, so that theirs win.
 */
export function putInUse(files: DatasetFiles): void {
    inUse = built(files);
}

/** The set of these files: an empty one for none. */
function built(files: DatasetFiles | undefined): DatasetsInUse {
    const { builtIn, custom } = files ?? {
        builtIn: {
            build: undefined,
            minecraftVersion: undefined,
            minecraftVersionNotFound: false,
            datasets: builtInDatasets(),
        },
        custom: [],
    };
    const { datasets, minecraftVersion } = builtIn;
    const objectTypes = new ObjectTypes(datasets.objectTypes, customObjectTypes(custom));

    // The parts that the Composed Enums read, which are built after the Enums: none until then.
    const readByEnums: { registries?: Registries; schemas?: Schemas; fileTypes?: FileTypes } = {};
    const enums = new ScribeEnumHandlerImpl({
        schema: (name) => readByEnums.schemas?.get(name) ?? {},
        mechanicsOf: (objectType, nodes) =>
            readByEnums.registries?.of(objectType)?.mechanicsWith(nodes) ?? [],
        isNodeKind: (name) => readByEnums.fileTypes?.isNodeKind(name) ?? false,
    });
    addBuiltInEnums(enums, builtIn);
    enums.initializeFormatEnums();
    addCustomEnums(enums, custom, minecraftVersion);

    const registries = new Registries(objectTypes, enums);
    readByEnums.registries = registries;
    addBuiltInMechanics(registries, datasets);
    addCustomMechanics(registries, custom);
    registries.inheritAttributes();

    const schemas = new Schemas(
        withCustomSchemas(datasets.schemas, customSchemas(custom)),
        enums,
        objectTypes
    );
    readByEnums.schemas = schemas;
    const conditionActions = new ConditionActions(enums);
    const placeholders = placeholdersOrNone(datasets, custom, enums);
    const wikiSources = new WikiSources(datasets.wikiSources, customWikiSources(custom));
    const externalTools = externalToolsOf(datasets.externalTools, customExternalTools(custom));
    const specialCharacters = new SpecialCharacters(
        datasets.specialCharacters,
        customSpecialCharacters(custom)
    );
    const fileTypes = new FileTypes({ ...datasets.fileTypes, ...customFileTypes(custom) }, schemas);
    readByEnums.fileTypes = fileTypes;
    return {
        files,
        objectTypes,
        enums,
        registries,
        schemas,
        conditionActions,
        placeholders,
        wikiSources,
        externalTools,
        specialCharacters,
        fileTypes,
    };
}

/** Adds the built-in Enums, each with its values for the Minecraft version. */
function addBuiltInEnums(
    enums: ScribeEnumHandlerImpl,
    { datasets, minecraftVersion }: BuiltInFile
): void {
    for (const [name, data] of Object.entries(datasets.enums)) {
        try {
            addEnumDataset(enums, name, data, minecraftVersion);
        } catch (error) {
            getLogger().error(error, `Couldn't load the Enum ${name}`);
        }
    }
}

/** Adds the built-in Mechanics to the registries, each with the Plugin that its Dataset is of. */
function addBuiltInMechanics(registries: Registries, { objects }: BuiltInDatasets): void {
    for (const [objectType, plugins] of Object.entries(objects)) {
        const registry = registries.of(objectType);
        if (!registry) {
            getLogger().warn(`No registry is of the Object type ${objectType}: left out`);
            continue;
        }
        for (const [plugin, mechanics] of Object.entries(plugins)) {
            try {
                registry.addMechanic(...mechanics.map((mechanic) => ({ ...mechanic, plugin })));
            } catch (error) {
                getLogger().error(error, `Failed to load the ${objectType} Dataset of ${plugin}`);
            }
        }
    }
}

/** The placeholders of the set: none when they cannot be built, which the log says. */
function placeholdersOrNone(
    datasets: BuiltInDatasets,
    custom: DatasetOfCustom[],
    enums: ScribeEnumHandlerImpl
): Placeholders {
    try {
        return placeholdersOf(datasets, customPlaceholders(custom), enums);
    } catch (error) {
        getLogger().error(error, 'Error while loading placeholders');
        return new Placeholders(enums);
    }
}
