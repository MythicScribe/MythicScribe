/**
 * The core in plain Node, with no VS Code: the files of this machine, a Dataset host over them, and
 * the settings that the extension gives the core when the user set none. The core may not import
 * Node's built-ins (docs/adr/0001-the-core-does-not-depend-on-vs-code.md), so they are here, for
 * the command-line tools and the core's tests.
 */
import * as fs from 'fs/promises';

import { URI } from 'vscode-uri';

import packageJson from '../../package.json';
import { type CoreFileSystem, type DatasetHost } from '../../src/core/datasets/datasetHost';
import { type EnabledPlugins, pluginIsOn } from '../../src/core/enabledPlugins';
import type {
    attributeAliasUsedInCompletions,
    Check,
    CheckLevel,
    DecorationKind,
} from '../../src/core/packageData';
import { type CoreSettings } from '../../src/core/settings';

/** The path of a file on this machine, from its URI. */
export const fsPath = (uri: string) => URI.parse(uri).fsPath;

/** Undefined when the error says that the file is not there: else it throws it again. */
export function unlessNotThere(error: unknown): undefined {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
    }
    return undefined;
}

/** The files of this machine, through Node's `fs`. */
const nodeFiles: CoreFileSystem = {
    readFile: (file) => fs.readFile(fsPath(file), 'utf8').catch(unlessNotThere),
    writeFile: (file, text) => fs.writeFile(fsPath(file), text),
    async createDirectory(folder) {
        await fs.mkdir(fsPath(folder), { recursive: true });
    },
    rename: (from, to) => fs.rename(fsPath(from), fsPath(to)),
    delete: (file) => fs.rm(fsPath(file), { recursive: true, force: true }),
    async readDirectory(folder) {
        return (await fs.readdir(fsPath(folder)).catch(unlessNotThere)) ?? [];
    },
    async modified(file) {
        return (await fs.stat(fsPath(file)).catch(unlessNotThere))?.mtimeMs;
    },
};

/**
 * A Dataset host on this machine: the Bundled copy in `bundledFolder`, and the Downloaded copy in
 * `storage`, both folders on disk. In Test mode, only the Bundled copy is used.
 */
export function nodeDatasetHost({
    bundledFolder,
    storage,
    testMode,
}: {
    bundledFolder: string;
    storage: string;
    testMode: boolean;
}): DatasetHost {
    const kept = new Map<string, unknown>();
    return {
        bundledFolder: URI.file(bundledFolder).toString(),
        storageFolder: URI.file(storage).toString(),
        kept: {
            get: <T>(key: string) => kept.get(key) as T | undefined,
            update: async (key, value) => {
                kept.set(key, value);
            },
        },
        testMode,
        runtime: 'desktop',
        files: nodeFiles,
        fetch: (input, init) => fetch(input, init),
    };
}

const settings = packageJson.contributes.configuration.properties;
const fileRegex: Record<string, string | undefined> = settings['MythicScribe.fileRegex'].default;
const fileParsingPolicy = settings['MythicScribe.fileParsingPolicy'].default;
const enabledPlugins: EnabledPlugins = settings['MythicScribe.enabledPlugins'].default;
const checks: Record<Check, CheckLevel> = settings['MythicScribe.checks'].default as Record<
    Check,
    CheckLevel
>;
const decorationOptions: Record<DecorationKind, boolean> =
    settings['MythicScribe.decorationOptions'].default;

/**
 * The settings that the extension gives the core when the user set none, with `datasetSource`
 * set to `Local`, as the VS Code test run sets it: the core runs on the data of this checkout.
 */
export function defaultSettings(more: Partial<CoreSettings> = {}): CoreSettings {
    return {
        datasetSource: () => 'Local',
        minecraftVersion: () => settings['MythicScribe.minecraftVersion'].default,
        isPluginEnabled: (plugin) => pluginIsOn(enabledPlugins, plugin),
        fileRegex: (name) => fileRegex[name],
        alwaysEnabled: () => settings['MythicScribe.alwaysEnabled'].default,
        customDatasets: () => Promise.resolve([]),
        parsingGlobPattern: () => fileParsingPolicy.parsingGlobPattern,
        excludeGlobPattern: () => fileParsingPolicy.excludeGlobPattern,
        parallelParsingLimit: () => fileParsingPolicy.parallelParsingLimit,
        parseOnSave: () => fileParsingPolicy.parseOnSave,
        parseOnModification: () => fileParsingPolicy.parseOnModification,
        checkLevel: (check) => checks[check],
        attributeAliasUsedInCompletions: () =>
            settings['MythicScribe.attributeAliasUsedInCompletions'].default as
                attributeAliasUsedInCompletions | undefined,
        wikiSource: () => settings['MythicScribe.wikiSource'].default,
        toolHookShown: () => undefined,
        decorationShown: (kind) => decorationOptions[kind],
        onDidChange: () => undefined,
        ...more,
    };
}
