/**
 * The Datasets in use: one value, which {@link putInUse} builds new from the files of a set of
 * Datasets and puts in use in one step, in place of the old one ([ADR 0007]). Each part of it, and
 * each view made of the parts (the condition actions of their Enum, one registry for each Object
 * type, the File types with their Schemas), is of that set alone. Before the first set, an empty one
 * is in use.
 *
 * The functions after {@link putInUse} each hand on a part of the set in use, or ask it, so that its
 * callers need not name the set: their homes are the modules of the parts.
 *
 * [ADR 0007]: ../../../docs/adr/0007-the-nodes-in-use-are-passed-the-datasets-in-use-are-one-holder.md
 */
import type { CompletionItem } from 'vscode-languageserver-types';

import { type FileTypeInfo, FileTypes, type NodeKind } from '../fileType';
import { getLogger } from '../log';
import type { NodeInUse, NodesInUse } from '../mythicnodes/nodesInUse';
import type { Schema } from '../objectInfos';
import { getSettings, onSettingsChange } from '../settings';
import {
    addEnumDataset,
    composedEnumHolds as composedEnumHoldsOf,
    composedEnumHoldsWord as composedEnumHoldsWordOf,
    drawsFromEveryNodeOf as drawsFromEveryNodeOfIn,
    drawsFromNodes as drawsFromNodesIn,
    type NodeSource,
    nodeSourcesOf as nodeSourcesIn,
    optionsAskedOf as optionsAskedIn,
} from './composedEnums';
import { ConditionActions } from './conditionActions';
import {
    addCustomEnums,
    addCustomMechanics,
    customExternalTools,
    customFileTypes,
    customObjectTypes,
    customPlaceholders,
    customPlugins,
    customSchemas,
    customSpecialCharacters,
    customWikiSources,
    type DatasetOfCustom,
} from './customDatasets';
import { externalToolsOf } from './externalTools';
import { type ObjectTypeId, ObjectTypes, type Sign } from './objectTypes';
import { type BuiltInDatasets, builtInDatasets } from './publishedDatasets';
import { ScribeEnumHandlerImpl } from './ScribeEnum';
import { Registries, type ScribeMechanicRegistry } from './ScribeMechanic';
import { type PlaceholderSegmentAt, Placeholders, placeholdersOf } from './ScribePlaceholder';
import { Schemas, withCustomSchemas } from './schemaDatasets';
import { SpecialCharacters } from './specialCharacters';
import type { ExternalTool } from './types/generated';
import { WikiSources } from './wikiSources';

/** The built-in Datasets of one Published datasets file. */
export interface BuiltInFile {
    /** The build number of the Published datasets: none when they cannot be read. */
    build: number | undefined;
    /** The Minecraft version whose Enums are in use, of those the Published datasets have. */
    minecraftVersion: string | undefined;
    /** Whether the version of `MythicScribe.minecraftVersion` was not among them. */
    minecraftVersionNotFound: boolean;
    datasets: BuiltInDatasets;
}

/** The files of a whole set of Datasets, read: the built-in Datasets and the Custom datasets. */
export interface DatasetFiles {
    builtIn: BuiltInFile;
    custom: DatasetOfCustom[];
}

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

/**
 * The built-in Datasets of a file of build `build`, with their Enums for the Minecraft version of
 * the settings, chosen now ({@link minecraftVersionOf}).
 */
export function builtInFileOf(datasets: BuiltInDatasets, build?: number): BuiltInFile {
    return {
        build,
        ...minecraftVersionOf(getSettings().minecraftVersion(), datasets.minecraftVersions),
        datasets,
    };
}

/**
 * The Minecraft version of the setting, of the versions that the Datasets have, newest first:
 * `latest`, or no setting, is the newest of them, and so is a version that they lack, which the
 * extension then resets. When they list none, the setting is kept, for the next load.
 */
function minecraftVersionOf(
    setting: string | undefined,
    versions: readonly string[]
): Pick<BuiltInFile, 'minecraftVersion' | 'minecraftVersionNotFound'> {
    if (setting === undefined || setting === 'latest') {
        return { minecraftVersion: versions[0], minecraftVersionNotFound: false };
    }
    if (versions.length === 0 || versions.includes(setting)) {
        return { minecraftVersion: setting, minecraftVersionNotFound: false };
    }
    return { minecraftVersion: versions[0], minecraftVersionNotFound: true };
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
export function putInUse(files: DatasetFiles): LoadReport {
    inUse = built(files);
    return reportOf(files);
}

/** What putting a set of Datasets in use tells the extension, which writes the settings. */
export interface LoadReport {
    /**
     * Each Plugin that its Datasets name, once, in their order: those that the built-in Datasets
     * list (`plugins`), then the Plugins of the Custom datasets' Mechanics, Placeholders and File
     * types, whether or not `MythicScribe.enabledPlugins` turns them off.
     */
    plugins: string[];
    /**
     * Whether `MythicScribe.minecraftVersion` named a version that the built-in Datasets lack, so
     * that the newest of theirs is in use: the extension resets the setting.
     */
    minecraftVersionNotFound: boolean;
}

/** The report of these files. */
function reportOf({ builtIn, custom }: DatasetFiles): LoadReport {
    return {
        plugins: [...new Set([...builtIn.datasets.plugins, ...customPlugins(custom)])],
        minecraftVersionNotFound: builtIn.minecraftVersionNotFound,
    };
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

    const later: { registries?: Registries; schemas?: Schemas; fileTypes?: FileTypes } = {};
    const enums = new ScribeEnumHandlerImpl({
        schema: (name) => later.schemas?.get(name) ?? {},
        mechanicsOf: (objectType, nodes) =>
            later.registries?.of(objectType)?.mechanicsWith(nodes) ?? [],
        isNodeKind: (name) => later.fileTypes?.isNodeKind(name) ?? false,
    });
    addBuiltInEnums(enums, builtIn);
    enums.initializeFormatEnums();
    addCustomEnums(enums, custom, minecraftVersion);

    const registries = new Registries(objectTypes, enums);
    later.registries = registries;
    addBuiltInMechanics(registries, datasets);
    addCustomMechanics(registries, custom);
    registries.inheritAttributes();

    const schemas = new Schemas(
        withCustomSchemas(datasets.schemas, customSchemas(custom)),
        enums,
        objectTypes
    );
    later.schemas = schemas;
    const conditionActions = new ConditionActions(enums);
    const placeholders = placeholdersOrNone(datasets, custom, enums);
    const wikiSources = new WikiSources(datasets.wikiSources, customWikiSources(custom));
    const externalTools = externalToolsOf(datasets.externalTools, customExternalTools(custom));
    const specialCharacters = new SpecialCharacters(
        datasets.specialCharacters,
        customSpecialCharacters(custom)
    );
    const fileTypes = new FileTypes({ ...datasets.fileTypes, ...customFileTypes(custom) }, schemas);
    later.fileTypes = fileTypes;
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

// --- The parts of the set in use, and what they answer ---

/** See {@link ObjectTypes.titleOf}, of the Object types in use. */
export function titleOf(type: ObjectTypeId): string {
    return inUse.objectTypes.titleOf(type);
}

/** See {@link ObjectTypes.headingOf}, of the Object types in use. */
export function headingOf(type: ObjectTypeId): string {
    return inUse.objectTypes.headingOf(type);
}

/** See {@link ObjectTypes.oneOf}, of the Object types in use. */
export function oneOf(type: ObjectTypeId): string {
    return inUse.objectTypes.oneOf(type);
}

/** See {@link ObjectTypes.isOnce}, of the Object types in use. */
export function isOnce(type: ObjectTypeId): boolean {
    return inUse.objectTypes.isOnce(type);
}

/** See {@link ObjectTypes.signsThatFollow}, of the Object types in use. */
export function signsThatFollow(type: ObjectTypeId): Sign[] {
    return inUse.objectTypes.signsThatFollow(type);
}

/** See {@link ObjectTypes.signsInEntry}, of the Object types in use. */
export function signsInEntry(type: ObjectTypeId | undefined): readonly Sign[] {
    return inUse.objectTypes.signsInEntry(type);
}

/** See {@link ObjectTypes.signsInValues}, of the Object types in use. */
export function signsInValues(): readonly Sign[] {
    return inUse.objectTypes.signsInValues();
}

/** See `nodeSourcesOf` in `composedEnums.ts`, of the Enums in use. */
export function nodeSourcesOf(identifier: string): NodeSource[] {
    return nodeSourcesIn(inUse.enums, identifier);
}

/** See `drawsFromNodes` in `composedEnums.ts`, of the Enums in use. */
export function drawsFromNodes(identifier: string | undefined): boolean {
    return drawsFromNodesIn(inUse.enums, identifier);
}

/** See `drawsFromEveryNodeOf` in `composedEnums.ts`, of the Enums in use. */
export function drawsFromEveryNodeOf(identifier: string, kind: NodeKind): boolean {
    return drawsFromEveryNodeOfIn(inUse.enums, identifier, kind);
}

/** See `optionsAskedOf` in `composedEnums.ts`, of the Enums in use. */
export function optionsAskedOf(kind: NodeKind): string[] {
    return optionsAskedIn(inUse.enums, kind);
}

/** See `composedEnumHolds` in `composedEnums.ts`, of the Enums in use. */
export function composedEnumHolds(enumName: string, node: NodeInUse, nodes: NodesInUse): boolean {
    return composedEnumHoldsOf(inUse.enums, enumName, node, nodes);
}

/** See `composedEnumHoldsWord` in `composedEnums.ts`, of the Enums in use. */
export function composedEnumHoldsWord(
    identifier: string,
    word: string,
    nodes: NodesInUse
): boolean | undefined {
    return composedEnumHoldsWordOf(inUse.enums, identifier, word, nodes);
}

/** The registry of an Object type in use: none for a name that is no Object type in use. */
export function registryOf(objectType: string): ScribeMechanicRegistry | undefined {
    return inUse.registries.of(objectType);
}

/** See {@link Schemas.isWholeFile}, of the Schemas in use. */
export function isWholeFile(schema: Schema): boolean {
    return inUse.schemas.isWholeFile(schema);
}

/** Whether a word is a condition action in use, in any case. */
export function isConditionAction(word: string): boolean {
    return inUse.conditionActions.has(word);
}

/** See {@link ConditionActions.argumentEnum}, of the condition actions in use. */
export function getArgumentEnum(action: string): string | undefined {
    return inUse.conditionActions.argumentEnum(action);
}

/** See {@link Placeholders.parseWritten}, of the placeholders in use. */
export function parseWrittenPlaceholder(
    text: string,
    nodes: NodesInUse
): { segments: PlaceholderSegmentAt[]; parsed: boolean } {
    return inUse.placeholders.parseWritten(text, nodes);
}

/** See {@link Placeholders.nodeNamesIn}, of the placeholders in use. */
export function nodeNamesInPlaceholder(
    text: string,
    canBeNodeName: (segment: string) => boolean,
    nodes: NodesInUse
): PlaceholderSegmentAt[] {
    return inUse.placeholders.nodeNamesIn(text, canBeNodeName, nodes);
}

/** See {@link Placeholders.completionsAt}, of the placeholders in use. */
export function placeholderCompletionsAt(
    row: string,
    column: number,
    nodes: NodesInUse
): CompletionItem[] | undefined {
    return inUse.placeholders.completionsAt(row, column, nodes);
}

/** See {@link WikiSources.onChosen}, of the Wiki sources in use. */
export function onChosenWikiSource(link: string): string {
    return inUse.wikiSources.onChosen(link);
}

/** See {@link SpecialCharacters.turnedBack}, with the Special characters in use. */
export function withSpecialCharactersTurnedBack(text: string): string {
    return inUse.specialCharacters.turnedBack(text);
}

/** See {@link FileTypes.isNodeKind}, of the File types in use. */
export function isNodeKind(name: string): boolean {
    return inUse.fileTypes.isNodeKind(name);
}

/** See {@link FileTypes.builtInNamesOf}, of the File types in use. */
export function builtInNamesOf(kind: NodeKind): string | undefined {
    return inUse.fileTypes.builtInNamesOf(kind);
}

/** See {@link FileTypes.lookedUpName}, of the File types in use. */
export function lookedUpName(kind: NodeKind, name: string): string {
    return inUse.fileTypes.lookedUpName(kind, name);
}

/** The kinds of Node in use, in the order of their list of File types. */
export function nodeKinds(): NodeKind[] {
    return inUse.fileTypes.nodeKinds();
}

/** See {@link FileTypes.isMythicFile}, with the File types in use. */
export function isMythicFile(uri: string): boolean {
    return inUse.fileTypes.isMythicFile(uri);
}

/** See {@link FileTypes.getFileType}, of the File types in use. */
export function getFileType(uri: string): FileTypeInfo | undefined {
    return inUse.fileTypes.getFileType(uri);
}

/** See {@link FileTypes.getNodeFileType}, of the File types in use. */
export function getNodeFileType(uri: string): (FileTypeInfo & { kind: NodeKind }) | undefined {
    return inUse.fileTypes.getNodeFileType(uri);
}
