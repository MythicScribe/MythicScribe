import { getLogger } from '../log';
import { timeCounter } from '../utils/timeUtils';
import { readCustomDatasets } from './customDatasets';
import { readPublishedDatasets } from './datasetCopies';
import { type DatasetHost } from './datasetHost';
import {
    type BuiltInFile,
    builtInFileOf,
    type DatasetFiles,
    type LoadReport,
    reportOf,
} from './datasetFiles';
import { datasetsInUse, putInUse } from './datasetsInUse';
import { builtInDatasets, type PublishedDatasets } from './publishedDatasets';

let latestLoad = 0;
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
    return datasetsInUse().files?.builtIn.build;
}

/**
 * Reads a whole new set of Datasets, the built-in ones and the Custom datasets, then puts it in
 * use at once, in place of the old one, and tells the {@link onDidPutInUse} listeners: the
 * documents are not scanned again. Until then the old set stays in use, and nothing of it stays
 * after. It gives the report of the new set (`reportOf`), for the extension to write the settings,
 * and none when a later load started meanwhile, whose set is put in use instead.
 * When no Published datasets can be read, the built-in Datasets in use stay, with the new Custom
 * datasets: broken data never replaces working data.
 * The host gives the copies of the Published datasets, and reads the files of the Custom datasets.
 */
export async function readAndUseDatasets(host: DatasetHost): Promise<LoadReport | undefined> {
    const load = ++latestLoad;
    const time = timeCounter();
    const files = await readDatasetFiles(host);
    if (load !== latestLoad) {
        getLogger().debug('A later load of the Datasets replaces this one');
        return undefined;
    }
    const report = useDatasets(files);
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
    return report;
}

async function readDatasetFiles(host: DatasetHost): Promise<DatasetFiles> {
    const [published, custom] = await Promise.all([
        readPublishedDatasets(host),
        readCustomDatasets(host),
    ]);
    const inUse = datasetsInUse().files;
    if (!published && inUse) {
        getLogger().warn('No Published datasets could be read: the built-in Datasets in use stay');
        // Their Minecraft version is chosen again, from the setting as it is now.
        return { builtIn: builtInFileOf(inUse.builtIn.datasets, inUse.builtIn.build), custom };
    }
    return { builtIn: readBuiltInFile(published), custom };
}

/** The built-in Datasets of these Published datasets: empty ones when there are none. */
function readBuiltInFile(published: PublishedDatasets | undefined): BuiltInFile {
    return builtInFileOf(published?.datasets ?? builtInDatasets(), published?.build);
}

/**
 * Puts a new set of Datasets in use, in one step, and gives its report. If an error stops its
 * build, it logs the error, and the set in use before stays: no one sees a set made of parts of
 * both. The report then says nothing: no Plugin, and no version to reset.
 */
function useDatasets(files: DatasetFiles): LoadReport {
    try {
        putInUse(files);
        return reportOf(files);
    } catch (error) {
        getLogger().error(error, "Couldn't load the new Datasets: the ones in use before stay");
        return { plugins: [], minecraftVersionNotFound: false };
    }
}
