import { setFileTypes } from '../fileType';
import { getLogger } from '../log';
import { getSettings } from '../settings';
import { noNodesInUse } from '../mythicnodes/nodesInUse';
import { timeCounter } from '../utils/timeUtils';
import { addEnumDataset } from './composedEnums';
import { CONDITION_ACTIONS_ENUM, setConditionActions } from './conditionActions';
import {
    addCustomEnums,
    addCustomMechanics,
    type DatasetOfCustom,
    customFileTypes,
    customObjectTypes,
    customSchemas,
    customPlaceholders,
    customExternalTools,
    customSpecialCharacters,
    customWikiSources,
    readCustomDatasets,
} from './customDatasets';
import { readPublishedDatasets } from './datasetCopies';
import { type DatasetHost } from './datasetHost';
import { setObjectTypes } from './objectTypes';
import { type BuiltInDatasets, builtInDatasets, type PublishedDatasets } from './publishedDatasets';
import { ScribeEnumHandlerImpl, setScribeEnumHandler } from './ScribeEnum';
import { registryOf, ScribeMechanicHandler } from './ScribeMechanic';
import { setPlaceholders } from './ScribePlaceholder';
import { setSchemaDatasets, withCustomSchemas } from './schemaDatasets';
import { setExternalTools } from './externalTools';
import { setSpecialCharacters } from './specialCharacters';
import { setWikiSources } from './wikiSources';

/** The built-in Datasets of one Published datasets file. */
interface BuiltInFile {
    /** The build number of the Published datasets: none when they cannot be read. */
    build: number | undefined;
    /** The Minecraft version whose Enums are in use, of those the Published datasets have. */
    minecraftVersion: string | undefined;
    datasets: BuiltInDatasets;
}

/** The files of a whole set of Datasets, read: nothing of them is in use yet. */
interface DatasetFiles {
    builtIn: BuiltInFile;
    custom: DatasetOfCustom[];
}

let latestLoad = 0;
/** The files of the set of Datasets in use: none before the first set is. */
let inUse: DatasetFiles | undefined;
let markLoaded: () => void;
const loaded = new Promise<void>((resolve) => (markLoaded = resolve));
/** What runs each time a set of Datasets is put in use. */
const putInUseListeners = new Set<() => void>();

/**
 * Calls `listener` each time a set of Datasets is put in use, once it is: the store reads its
 * documents again. It gives what stops it.
 */
export function onDidPutInUse(listener: () => void): () => void {
    putInUseListeners.add(listener);
    return () => putInUseListeners.delete(listener);
}

/** Settles once the first set of Datasets is in use: the one signal that the Datasets are ready. */
export function whenDatasetsLoaded(): Promise<void> {
    return loaded;
}

/** The build number of the Published datasets in use: none when they could not be read. */
export function builtInBuild(): number | undefined {
    return inUse?.builtIn.build;
}

/**
 * Reads a whole new set of Datasets, the built-in ones and the Custom datasets, then puts it in
 * use at once, in place of the old one, and tells the {@link onDidPutInUse} listeners: the
 * documents are not scanned again. Until then the old set stays in use, and nothing of it stays
 * after. It is false when a later load started meanwhile, whose set is put in use instead.
 * When no Published datasets can be read, the built-in Datasets in use stay, with the new Custom
 * datasets: broken data never replaces working data.
 * The host gives the copies of the Published datasets, and reads the files of the Custom datasets.
 */
export async function readAndUseDatasets(host: DatasetHost): Promise<boolean> {
    const load = ++latestLoad;
    const time = timeCounter();
    const files = await readDatasetFiles(host);
    if (load !== latestLoad) {
        getLogger().debug('A later load of the Datasets replaces this one');
        return false;
    }
    useDatasets(files);
    // The bench, scripts/bench/scan.ts, parses this line.
    getLogger().debug('Loaded the Datasets in', time.stop());
    for (const listener of putInUseListeners) {
        try {
            listener();
        } catch (error) {
            getLogger().error(error, 'Error after a new set of Datasets was put in use');
        }
    }
    markLoaded();
    return true;
}

async function readDatasetFiles(host: DatasetHost): Promise<DatasetFiles> {
    const [published, custom] = await Promise.all([
        readPublishedDatasets(host),
        readCustomDatasets(host),
    ]);
    if (!published && inUse) {
        getLogger().warn('No Published datasets could be read: the built-in Datasets in use stay');
        return { builtIn: inUse.builtIn, custom };
    }
    return { builtIn: readBuiltInFile(published), custom };
}

/** The built-in Datasets of these Published datasets: empty ones when there are none. */
function readBuiltInFile(published: PublishedDatasets | undefined): BuiltInFile {
    const datasets = published?.datasets ?? builtInDatasets();
    return {
        build: published?.build,
        minecraftVersion: getSettings().minecraftVersion(datasets.minecraftVersions),
        datasets,
    };
}

/** Adds the built-in Enums, each with its values for the Minecraft version. */
function addBuiltInEnums(
    handler: ScribeEnumHandlerImpl,
    { datasets, minecraftVersion }: BuiltInFile
): void {
    for (const [name, data] of Object.entries(datasets.enums)) {
        try {
            addEnumDataset(handler, name, data, minecraftVersion);
        } catch (error) {
            getLogger().error(error, `Couldn't load the Enum ${name}`);
        }
    }
}

/** Adds the built-in Mechanics to the registries, each with the Plugin that its Dataset is of. */
function addBuiltInMechanics({ objects }: BuiltInDatasets): void {
    for (const [objectType, plugins] of Object.entries(objects)) {
        const registry = registryOf(objectType);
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

/**
 * Puts a new set of Datasets in use, in one step, as nothing else runs meanwhile. If an error
 * stops it halfway, it logs the error and puts back the set in use before, or empty built-in
 * Datasets when there was none: no one sees a set made of parts of both.
 */
function useDatasets(files: DatasetFiles): void {
    try {
        putInUse(files);
        inUse = files;
    } catch (error) {
        getLogger().error(error, "Couldn't load the new Datasets: the ones in use before stay");
        putInUse(inUse ?? { builtIn: readBuiltInFile(undefined), custom: [] });
    }
}

/**
 * Builds a set of Datasets into new objects and puts it in use: the Object types first, as each
 * has its registry and the Schemas name them, then the Enums, as the Mechanics, the Schemas and the
 * placeholders use them, then the Mechanics, then the rest (the Wiki sources among them), the file
 * types last, as they use the Schemas.
 * The Custom datasets come after the built-in ones, so that theirs win.
 */
function putInUse({ builtIn, custom }: DatasetFiles): void {
    const { datasets, minecraftVersion } = builtIn;
    setObjectTypes(datasets.objectTypes, customObjectTypes(custom));

    const enums = new ScribeEnumHandlerImpl();
    addBuiltInEnums(enums, builtIn);
    enums.initializeFormatEnums();
    addCustomEnums(enums, custom, minecraftVersion);
    setScribeEnumHandler(enums);

    ScribeMechanicHandler.replaceRegistries();
    addBuiltInMechanics(datasets);
    addCustomMechanics(custom);
    ScribeMechanicHandler.finalize();

    setSchemaDatasets(withCustomSchemas(datasets.schemas, customSchemas(custom)));
    // The condition actions are a Dataset's, which no file adds to.
    const actions = enums.getEnum(CONDITION_ACTIONS_ENUM)?.getDataset(noNodesInUse);
    setConditionActions(Object.fromEntries(actions ?? []));
    try {
        setPlaceholders(datasets, customPlaceholders(custom));
    } catch (error) {
        getLogger().error(error, 'Error while loading placeholders');
    }
    setWikiSources(datasets.wikiSources, customWikiSources(custom));
    setExternalTools(datasets.externalTools, customExternalTools(custom));
    setSpecialCharacters(datasets.specialCharacters, customSpecialCharacters(custom));
    setFileTypes({ ...datasets.fileTypes, ...customFileTypes(custom) });
}
