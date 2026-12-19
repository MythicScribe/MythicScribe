/**
 * The files of a set of Datasets, read: the built-in Datasets of one Published datasets file, with
 * the Minecraft version whose Enums are used, chosen from the setting, and the Custom datasets; and
 * what their load tells the extension, which writes the settings (`LoadReport`). The loader reads
 * them and hands them to `putInUse` in `datasetsInUse.ts`.
 */
import { getSettings } from '../settings';
import { customPlugins, type DatasetOfCustom } from './customDatasets';
import type { BuiltInDatasets } from './publishedDatasets';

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

/** What a load of a set of Datasets tells the extension, which writes the settings. */
export interface LoadReport {
    /**
     * Each Plugin that its Datasets name, once, in their order: those that the built-in Datasets
     * list (`plugins`), then the Plugins of the Custom datasets' Mechanics, Placeholders, File types
     * and Schema options, whether or not `MythicScribe.enabledPlugins` turns them off.
     */
    plugins: string[];
    /**
     * Whether `MythicScribe.minecraftVersion` named a version that the built-in Datasets lack, so
     * that the newest of theirs is in use: the extension resets the setting.
     */
    minecraftVersionNotFound: boolean;
}

/** The report of the load of these files, once they are put in use. */
export function reportOf({ builtIn, custom }: DatasetFiles): LoadReport {
    return {
        plugins: [...new Set([...builtIn.datasets.plugins, ...customPlugins(custom)])],
        minecraftVersionNotFound: builtIn.minecraftVersionNotFound,
    };
}
