import { URI, Utils } from 'vscode-uri';

import { type CustomObjectTypes } from './objectTypes';
import type { Registries } from './ScribeMechanic';
import { type ScribeEnumHandlerImpl } from './ScribeEnum';
import { addEnumDataset } from './composedEnums';
import { type CustomPlaceholders } from './ScribePlaceholder';
import {
    parseCustomEnum,
    parseCustomMechanics,
    readEnumDataset,
    readFileTypeDataset,
    readMechanicDataset,
    readObjectTypeDataset,
    readSchemaDataset,
    readMetaKeywordDataset,
    readPlaceholderDataset,
    readExternalToolDataset,
    readSpecialCharacterDataset,
    readWikiSourceDataset,
} from './customDatasetParser';
import {
    deleteUnusedCopies,
    type ReadText,
    readUrlDataset,
    type UnreadPart,
    type UrlDatasetReading,
} from './customDatasetCopies';
import { type DatasetHost } from './datasetHost';
import { getLogger } from '../log';
import { CustomDatasetElementType, CustomDatasetSource } from '../packageData';
import { type CustomDataset, getSettings } from '../settings';
import { datasetName } from './legacyDatasets';
import { DATASET_SHAPE, type Datasets, isObject, sectionsOfFile } from './publishedDatasets';
import { type NamedSchema } from './schemaDatasets';
import { type FileType } from '../fileTypes';
import { type Enum } from './types/Enum';
import {
    type ExternalTool,
    type ObjectType,
    type SpecialCharacterDataset,
    type WikiSource,
} from './types/generated';
import { type Mechanic } from './types/Mechanic';
import { type SchemaDataset, type SchemaOption } from './types/Schema';
import { type MetaKeyword, type PlaceholderDataset } from './types/Placeholder';

/**
 * The host's `files` read the Custom datasets of paths, and its `fetch` those of URLs, whose
 * stored copies are in its `storageFolder`.
 */
type CustomDatasetReading = Pick<DatasetHost, 'files'> & UrlDatasetReading;

/** Where a Dataset of a Custom dataset comes from. */
interface DatasetOrigin {
    /** The path or URL of its file. */
    source: string;
    /**
     * Its place in that file, which the log names: its section and the names below it, such as
     * `enums.mymode`. None in a file of the old format, which holds one Dataset.
     */
    place?: string;
}

/** A Dataset of a Custom dataset, read. */
export type DatasetOfCustom = DatasetOrigin &
    (
        | { kind: 'mechanics'; objectType: string; mechanics: Mechanic[] }
        | { kind: 'enum'; name: string; data: Enum }
        | { kind: 'schema'; name: string; data: SchemaDataset }
        | { kind: 'file type'; key: string; fileType: FileType }
        | { kind: 'object type'; id: string; objectType: ObjectType }
        | { kind: 'metakeywords'; metaKeywords: MetaKeyword[] }
        | { kind: 'placeholders'; plugin: string; placeholders: PlaceholderDataset }
        | { kind: 'wiki sources'; wikiSources: WikiSource[] }
        | { kind: 'external tools'; externalTools: ExternalTool[] }
        | { kind: 'special characters'; specialCharacters: SpecialCharacterDataset }
    );
type DatasetOfKind<Kind extends DatasetOfCustom['kind']> = Extract<DatasetOfCustom, { kind: Kind }>;

/**
 * The Datasets of the Custom datasets of the settings, in their order, those of a Bundle in its
 * place. A file that cannot be read is left out, and its error goes to the log. Then it deletes
 * the stored copies of URLs that no load has used for 30 days.
 */
export async function readCustomDatasets(
    reading: CustomDatasetReading
): Promise<DatasetOfCustom[]> {
    const customDatasets = await getSettings().customDatasets();
    const files = await Promise.all(
        customDatasets.map((entry) => readCustomDatasetEntry(reading, entry))
    );
    await deleteUnusedCopies(reading);
    return files.flat();
}

/**
 * The Datasets of an entry of the settings or of a Bundle. One with an `elementType` but `Bundle`
 * is a file of the old format; one without is read by its content. `stack`: the Bundles that led
 * to it, from the settings: the label `MythicScribe`, then the URI of each Bundle (never equal to the
 * label, which has no scheme).
 */
async function readCustomDatasetEntry(
    reading: CustomDatasetReading,
    entry: CustomDataset,
    stack: string[] = ['MythicScribe']
): Promise<DatasetOfCustom[]> {
    getLogger().debug('Reading custom dataset entry:', entry.pathOrUrl);
    const { elementType, pathOrUrl: source } = entry;
    if (elementType === undefined || elementType === 'Bundle') {
        return readEntryByContent(reading, entry, stack);
    }
    if (elementType === 'Enum') {
        const name = datasetName(source);
        return loadEntry(reading, entry, readWhole(parseCustomEnum), (values) => [
            { kind: 'enum', source, name, data: { values } },
        ]);
    }
    // The setting names the Object type, such as `AIGoal`.
    const objectType = elementType.toLowerCase();
    return loadEntry(reading, entry, readWhole(parseCustomMechanics), (mechanics) => [
        { kind: 'mechanics', source, objectType, mechanics },
    ]);
}

/**
 * The Datasets of an entry: `read` reads its JSON, and `datasetsOf` makes them of what it read.
 * When either throws, there are none, and the error goes to the log; so does the error of each
 * Dataset that `read` could not read.
 */
async function loadEntry<T>(
    reading: CustomDatasetReading,
    entry: CustomDataset,
    read: (content: unknown) => ReadText<T>,
    datasetsOf: (content: T) => DatasetOfCustom[] | Promise<DatasetOfCustom[]>
): Promise<DatasetOfCustom[]> {
    const source = entry.pathOrUrl;
    try {
        const { content, unread } = await readCustomDatasetJson(reading, entry, read);
        for (const { part, error } of unread) {
            getLogger().error(error, `Couldn't load ${part} of the custom dataset ${source}`);
        }
        return await datasetsOf(content);
    } catch (error) {
        getLogger().error(error, `Couldn't load the custom dataset ${source}`);
        return [];
    }
}

/** A reader that reads its content whole, or throws. */
function readWhole<T>(read: (content: unknown) => T): (content: unknown) => ReadText<T> {
    return (content) => ({ content: read(content), unread: [] });
}

/** What a file without `elementType` holds: a Bundle, or the Datasets of a Custom dataset. */
type EntryContent = { bundle: CustomDataset[] } | { datasets: DatasetOfCustom[] };

/**
 * A Bundle, or a file of the Dataset shape, which an entry without `elementType` can be: a list
 * is a Bundle, an object with `shape` a Custom dataset, with each of its Datasets read. It throws
 * for anything else.
 */
function readContent(source: string, content: unknown): ReadText<EntryContent> {
    if (Array.isArray(content)) {
        return { content: { bundle: bundleEntries(content) }, unread: [] };
    }
    if (typeof content === 'object' && content !== null && 'shape' in content) {
        const { content: datasets, unread } = datasetsOfFile(source, sectionsOfFile(content));
        return { content: { datasets }, unread };
    }
    throw new Error(
        'It is neither a Bundle (a list) nor a Custom dataset (an object with a shape): a file of the old format needs its elementType'
    );
}

/** The Datasets of a Bundle, or of a file of the Dataset shape. */
async function readEntryByContent(
    reading: CustomDatasetReading,
    entry: CustomDataset,
    stack: string[]
): Promise<DatasetOfCustom[]> {
    const uri = customDatasetUri(entry.pathOrUrl);
    if (stack.includes(uri)) {
        const cycle = [...stack, uri];
        getLogger().trace('Circular reference detected in Bundle:\n', cycle.join(' -> '));
        getLogger().error(
            cycle.map((value) => value.split(/[\\/]/).pop()).join(' -> '),
            'Circular reference detected in Bundle:\n'
        );
        return [];
    }
    const read =
        entry.elementType === 'Bundle'
            ? readWhole((json): EntryContent => ({ bundle: bundleEntries(json) }))
            : (json: unknown) => readContent(entry.pathOrUrl, json);
    return loadEntry(reading, entry, read, (content) => {
        if ('bundle' in content) {
            const inside = [...stack, uri];
            return readBundleEntries(reading, entry, content.bundle, inside);
        }
        return content.datasets;
    });
}

/**
 * The Datasets in the sections of a file of the Dataset shape. One that cannot be read is among
 * the unread parts, by its place; one that the loader leaves out is not, and the log says why.
 */
function datasetsOfFile(
    source: string,
    sections: Record<string, unknown>
): ReadText<DatasetOfCustom[]> {
    const content: DatasetOfCustom[] = [];
    const unread: UnreadPart[] = [];
    /** Reads what is at a place of the file: what throws is an unread part of it. */
    const readAt = (place: string, read: () => void) => {
        try {
            read();
        } catch (error) {
            unread.push({ part: place, error });
        }
    };
    /** Reads each thing of an object by its name, which is the next of its place. */
    const readEach = (
        place: string,
        data: unknown,
        read: (data: unknown, name: string, origin: Required<DatasetOrigin>) => void
    ) =>
        readAt(place, () => {
            if (!isObject(data)) {
                throw new Error('It is not an object of Datasets by their names');
            }
            for (const [name, named] of Object.entries(data)) {
                const at = `${place}.${name}`;
                readAt(at, () => read(named, name, { source, place: at }));
            }
        });

    for (const [section, data] of Object.entries(sections)) {
        const origin = { source, place: section };
        switch (section) {
            case 'objectTypes':
                readEach(section, data, (dataset, id, from) => {
                    const objectType = readObjectTypeDataset(dataset);
                    content.push({ kind: 'object type', ...from, id, objectType });
                });
                break;
            case 'objects':
                readEach(section, data, (plugins, objectType, { place }) =>
                    readEach(place, plugins, (dataset, plugin, from) => {
                        const mechanics = readMechanicDataset(dataset, plugin);
                        content.push({ kind: 'mechanics', ...from, objectType, mechanics });
                    })
                );
                break;
            case 'schemas':
                readEach(section, data, (dataset, name, from) =>
                    content.push({
                        kind: 'schema',
                        ...from,
                        name,
                        data: readSchemaDataset(dataset),
                    })
                );
                break;
            case 'fileTypes':
                readEach(section, data, (dataset, key, from) => {
                    const fileType = readFileTypeDataset(dataset);
                    content.push({ kind: 'file type', ...from, key, fileType });
                });
                break;
            case 'enums':
                readEach(section, data, (dataset, name, from) =>
                    content.push({ kind: 'enum', ...from, name, data: readEnumDataset(dataset) })
                );
                break;
            case 'placeholders':
                readEach(section, data, (dataset, plugin, from) => {
                    const placeholders = readPlaceholderDataset(dataset);
                    content.push({ kind: 'placeholders', ...from, plugin, placeholders });
                });
                break;
            case 'metaKeywords':
                readAt(section, () => {
                    const metaKeywords = readMetaKeywordDataset(data);
                    content.push({ kind: 'metakeywords', ...origin, metaKeywords });
                });
                break;
            case 'wikiSources':
                readAt(section, () => {
                    const wikiSources = readWikiSourceDataset(data);
                    content.push({ kind: 'wiki sources', ...origin, wikiSources });
                });
                break;
            case 'externalTools':
                readAt(section, () => {
                    const externalTools = readExternalToolDataset(data);
                    content.push({ kind: 'external tools', ...origin, externalTools });
                });
                break;
            case 'specialCharacters':
                readAt(section, () => {
                    const specialCharacters = readSpecialCharacterDataset(data);
                    content.push({ kind: 'special characters', ...origin, specialCharacters });
                });
                break;
            case 'plugins':
            case 'minecraftVersions':
                logLeftOut(origin, 'only the built-in Datasets have this list');
                break;
            default:
                logLeftOut(origin, 'no section of Datasets has this name');
        }
    }
    return { content, unread };
}

/**
 * The Datasets of the content of a file of the Dataset shape, as the loader reads one from its
 * source: the log names each that cannot be read, or the file when none can.
 */
export function datasetsOfCustomFile(source: string, content: unknown): DatasetOfCustom[] {
    try {
        const { content: datasets, unread } = datasetsOfFile(source, sectionsOfFile(content));
        for (const { part, error } of unread) {
            getLogger().error(error, `Couldn't load ${part} of the custom dataset ${source}`);
        }
        return datasets;
    } catch (error) {
        getLogger().error(error, `Couldn't load the custom dataset ${source}`);
        return [];
    }
}

/** Says in the log, with no message, that a Dataset which can be read is not used, and why. */
function logLeftOut({ source, place }: DatasetOrigin, why: string): void {
    getLogger().warn(`The custom dataset ${source} has ${place}, which is left out: ${why}`, {
        silent: true,
    });
}

/**
 * A new Custom dataset, as "Add Custom Dataset" starts one: with one example Mechanic whose empty
 * fields are written out, so that the author sees each field to fill in.
 */
export function startedCustomDataset(): { shape: number; datasets: Datasets } {
    return {
        shape: DATASET_SHAPE,
        datasets: {
            objects: {
                mechanic: {
                    MyPlugin: [
                        {
                            class: 'MyMechanic',
                            name: ['mymechanic'],
                            description: null,
                            link: '',
                            attributes: [],
                        },
                    ],
                },
            },
        },
    };
}

/**
 * What `read` makes of the JSON of a Custom dataset's file. It throws when it cannot read it.
 * The file at a URL is downloaded through its stored copy: `read` decides what can be read.
 */
async function readCustomDatasetJson<T>(
    reading: CustomDatasetReading,
    entry: CustomDataset,
    read: (content: unknown) => ReadText<T>
): Promise<ReadText<T>> {
    if (isFileSource(entry.source)) {
        const content = await reading.files.readFile(customDatasetUri(entry.pathOrUrl));
        if (content === undefined) {
            throw new Error(`There is no file at ${entry.pathOrUrl}`);
        }
        return read(JSON.parse(content));
    }
    return readUrlDataset(reading, entry.pathOrUrl, (text) => read(JSON.parse(text)));
}

/**
 * Adds the Enums of the Custom datasets after the built-in ones, in their order, each with its
 * values for the Minecraft version, or those of every version without one: a later value wins. One
 * that cannot be added is left out, and its error goes to the log.
 */
export function addCustomEnums(
    handler: ScribeEnumHandlerImpl,
    files: DatasetOfCustom[],
    minecraftVersion?: string
): void {
    addEach(files, 'enum', ({ name, data }) =>
        addEnumDataset(handler, name, data, minecraftVersion)
    );
}

/**
 * Adds the Mechanics of the Custom datasets to the registries. Added after the built-in ones, a
 * name of theirs wins over a built-in one, a Shared name too. A Dataset with a Mechanic that cannot
 * be added is left out, and its error goes to the log, which also names one of an Object type that
 * no Dataset has.
 */
export function addCustomMechanics(registries: Registries, files: DatasetOfCustom[]) {
    addEach(files, 'mechanics', ({ objectType, mechanics, ...origin }) => {
        const registry = registries.of(objectType);
        if (registry) {
            registry.addCustomMechanic(...mechanics);
        } else {
            logLeftOut(origin, `no Object type is called ${objectType}`);
        }
    });
}

/** The Object types of the Custom datasets, in their order, with what logs what is left out. */
export function customObjectTypes(files: DatasetOfCustom[]): CustomObjectTypes[] {
    return ofKind(files, 'object type').map(({ source, id, objectType }) => ({
        objectTypes: { [id]: objectType },
        leaveOut: (below, why) => logLeftOut({ source, place: `objectTypes${below}` }, why),
    }));
}

/** The Schemas of the Custom datasets, in their order. */
export function customSchemas(files: DatasetOfCustom[]): NamedSchema[] {
    return ofKind(files, 'schema').map(({ name, data }) => ({ name, data }));
}

/**
 * The File types of the Custom datasets, by key: of two at the same key, the later one, whole.
 */
export function customFileTypes(files: DatasetOfCustom[]): Record<string, FileType> {
    return Object.fromEntries(
        ofKind(files, 'file type').map(({ key, fileType }) => [key, fileType])
    );
}

/**
 * The Placeholder Datasets and the Meta keywords of the Custom datasets, in their order: the
 * placeholders use them after the built-in ones, so that theirs win.
 */
export function customPlaceholders(files: DatasetOfCustom[]): CustomPlaceholders {
    return {
        datasets: ofKind(files, 'placeholders').map(({ plugin, placeholders }) => ({
            plugin,
            dataset: placeholders,
        })),
        metaKeywords: ofKind(files, 'metakeywords').flatMap(({ metaKeywords }) => metaKeywords),
    };
}

/** The Wiki sources of the Custom datasets, in their order: they merge after the built-in ones. */
export function customWikiSources(files: DatasetOfCustom[]): WikiSource[] {
    return ofKind(files, 'wiki sources').flatMap(({ wikiSources }) => wikiSources);
}

/** The External tools of the Custom datasets, in their order: they merge after the built-in ones. */
export function customExternalTools(files: DatasetOfCustom[]): ExternalTool[] {
    return ofKind(files, 'external tools').flatMap(({ externalTools }) => externalTools);
}

/** The Special characters of the Custom datasets, in their order: they merge after the built-in ones. */
export function customSpecialCharacters(files: DatasetOfCustom[]): SpecialCharacterDataset[] {
    return ofKind(files, 'special characters').map(({ specialCharacters }) => specialCharacters);
}

/**
 * The Plugins of the Mechanics, the Placeholder Datasets, the File types and the Schemas' Options of
 * the Custom datasets, in their order, as they write them: a Plugin may come more than once. One
 * that a Custom dataset leaves out, as a File type or a Mechanic of the old format can, is none.
 */
export function customPlugins(files: DatasetOfCustom[]): string[] {
    const plugins: unknown[] = files.flatMap((file) => {
        switch (file.kind) {
            case 'mechanics':
                return file.mechanics.map(({ plugin }) => plugin);
            case 'placeholders':
                return [file.plugin];
            case 'file type':
                return [file.fileType.plugin];
            case 'schema':
                return pluginsOfOptions(file.data);
            default:
                return [];
        }
    });
    return plugins.filter((plugin) => typeof plugin === 'string');
}

/**
 * The Plugin of each Option of a Schema, then those of the Options of its section and of its parts,
 * as written: a Schema hides an Option of any of them whose Plugin is off.
 */
function pluginsOfOptions(options: SchemaDataset): unknown[] {
    const pluginsOf = (option: SchemaOption): unknown[] => [
        option.plugin,
        ...pluginsOfOptions(option.keys ?? {}),
        ...(option.parts ?? []).flatMap(pluginsOf),
    ];
    return Object.values(options).flatMap(pluginsOf);
}

/** Those of a kind, in their order. */
function ofKind<Kind extends DatasetOfCustom['kind']>(
    files: DatasetOfCustom[],
    kind: Kind
): DatasetOfKind<Kind>[] {
    return files.filter((file): file is DatasetOfKind<Kind> => file.kind === kind);
}

/** Adds each of a kind: one that cannot be added is left out, and its error goes to the log. */
function addEach<Kind extends DatasetOfCustom['kind']>(
    files: DatasetOfCustom[],
    kind: Kind,
    add: (file: DatasetOfKind<Kind>) => void
): void {
    for (const file of ofKind(files, kind)) {
        try {
            add(file);
        } catch (error) {
            const where = file.place ? `${file.place} of ` : '';
            getLogger().error(error, `Couldn't load ${where}the custom dataset ${file.source}`);
        }
    }
}

/**
 * The Datasets of the entries of a Bundle, in their order. A relative path is relative to the
 * Bundle, and takes its source.
 */
async function readBundleEntries(
    reading: CustomDatasetReading,
    bundle: CustomDataset,
    entries: CustomDataset[],
    stack: string[]
): Promise<DatasetOfCustom[]> {
    getLogger().debug('Loading bundle dataset:', bundle.pathOrUrl);
    const bundleFolder = Utils.dirname(URI.parse(customDatasetUri(bundle.pathOrUrl)));
    const files: DatasetOfCustom[] = [];
    for (const entry of entries) {
        if (isRelativePath(entry.pathOrUrl)) {
            entry.pathOrUrl = Utils.joinPath(bundleFolder, entry.pathOrUrl).toString();
            entry.source = bundle.source;
            getLogger().debug('Resolved relative path:', entry.pathOrUrl);
        }
        files.push(...(await readCustomDatasetEntry(reading, entry, stack)));
    }
    return files;
}

/**
 * The entries of a Bundle: a list, or none for `null`. It throws for anything else, and for an
 * entry that is not as the setting's entries are: an object with its `pathOrUrl`, and a `source`
 * and an `elementType` of the setting's values, if it has them.
 */
function bundleEntries(content: unknown): CustomDataset[] {
    if (content === null) {
        return [];
    }
    if (!Array.isArray(content)) {
        throw new Error('A Bundle is a list of Custom datasets');
    }
    for (const entry of content) {
        if (!isBundleEntry(entry)) {
            throw new Error(
                `The Bundle lists ${JSON.stringify(entry)}, which is no Custom dataset`
            );
        }
    }
    return content as CustomDataset[];
}

function isBundleEntry(entry: unknown): entry is CustomDataset {
    const isOneOf = (values: readonly string[], value: unknown) =>
        value === undefined || values.includes(value as string);
    return (
        isObject(entry) &&
        typeof entry.pathOrUrl === 'string' &&
        isOneOf(CustomDatasetSource, entry.source) &&
        isOneOf(CustomDatasetElementType, entry.elementType)
    );
}

function isFileSource(source?: CustomDatasetSource) {
    return source === 'File';
}

function isRelativePath(path: string) {
    return path.startsWith('.');
}

/** A Windows path from its drive, such as `C:/datasets` or `C:\datasets`. */
const WINDOWS_DRIVE_PATH = /^[a-z]:[\\/]/i;

/**
 * The URI of the `pathOrUrl` of a Custom dataset, on every system: a Windows drive path is a file
 * path, with `\` or `/`, and anything else a URI, a POSIX absolute path among them.
 */
export function customDatasetUri(pathOrUrl: string): string {
    if (WINDOWS_DRIVE_PATH.test(pathOrUrl)) {
        return URI.file(pathOrUrl.replaceAll('\\', '/')).toString();
    }
    return URI.parse(pathOrUrl).toString();
}
