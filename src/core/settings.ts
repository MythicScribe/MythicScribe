/**
 * The settings the core reads. The core does not depend on VS Code
 * (docs/adr/0001-the-core-does-not-depend-on-vs-code.md): the extension gives it its settings at
 * activation, and until it does the core reads none, as below.
 */
import type {
    attributeAliasUsedInCompletions,
    Check,
    CheckLevel,
    CustomDatasetElementType,
    CustomDatasetSource,
    DatasetSource,
    DecorationKind,
} from './packageData';

/**
 * A Custom dataset, as the settings list it: a file, a URL, or a Bundle of others. One without
 * `elementType` is read by its content, a Bundle or a file of the Dataset shape; one with it is a
 * file of the old format, or a Bundle.
 */
export interface CustomDataset {
    elementType?: CustomDatasetElementType;
    source?: CustomDatasetSource;
    pathOrUrl: string;
}

/** What the core asks of the settings. */
export interface CoreSettings {
    /** Where the Datasets come from. */
    datasetSource(): DatasetSource | undefined;
    /**
     * `MythicScribe.minecraftVersion`, as written: `latest`, or a version. Which of the Datasets'
     * versions is used is the core's choice, which the load reports when it lacks this one.
     */
    minecraftVersion(): string | undefined;
    /**
     * Whether the elements of a plugin are used: those of no plugin always are, and so are those of
     * a plugin that `MythicScribe.enabledPlugins` does not name. A read: asking writes nothing.
     */
    isPluginEnabled(plugin: string | undefined): boolean;
    /** The pattern of `MythicMobs`, or of a file type by its title, if the settings give one. */
    fileRegex(name: string): string | undefined;
    /** Whether every file counts as a MythicMobs file. */
    alwaysEnabled(): boolean | undefined;
    /** The Custom datasets, in their order. */
    customDatasets(): Promise<CustomDataset[]>;
    /** The pattern of the files that the scan of the workspace reads. */
    parsingGlobPattern(): string | undefined;
    /** The pattern of the files that the scan leaves out, if any. */
    excludeGlobPattern(): string | undefined;
    /** How many files the scan reads at once: none, and it reads nothing. */
    parallelParsingLimit(): number | undefined;
    /** Whether a document is read again when it is saved. */
    parseOnSave(): boolean | undefined;
    /** Whether a document is read again at each edit. */
    parseOnModification(): boolean | undefined;
    /** The level of a Check: `off` drops its Findings. */
    checkLevel(check: Check): CheckLevel;
    /** Which name of an attribute its completion inserts and lists first. */
    attributeAliasUsedInCompletions(): attributeAliasUsedInCompletions | undefined;
    /**
     * The name of the Wiki source whose pages the links to a plugin's wiki open: read each time a
     * link is made, so that a change reaches the next hover and completion.
     */
    wikiSource(): string | undefined;
    /**
     * Whether `MythicScribe.toolHooks` shows the Tool hook of the key `<tool>.<hook>`: undefined
     * when it does not name it, and the Dataset's `shown` decides. Read at each hover and Mark,
     * so that a change reaches the next one.
     */
    toolHookShown(key: string): boolean | undefined;
    /**
     * Whether `MythicScribe.decorationOptions` shows the marks of a kind. Read each time the marks
     * are drawn, so that a change reaches the next drawing.
     */
    decorationShown(kind: DecorationKind): boolean;
    /**
     * Calls `listener` each time a setting that the core keeps something of may have changed: the
     * file types and the plugins. The levels of the Checks are read each time they are needed.
     */
    onDidChange(listener: () => void): void;
}

/**
 * No setting set: the newest version, every plugin, the data's patterns, no Custom dataset, the
 * defaults of `fileParsingPolicy` in `package.json`, every Check off, no Wiki source, so that
 * links stay as the data writes them, each Tool hook as its Dataset says, and every kind of mark.
 */
const noSettings: CoreSettings = {
    datasetSource: () => undefined,
    minecraftVersion: () => undefined,
    isPluginEnabled: () => true,
    fileRegex: () => undefined,
    alwaysEnabled: () => undefined,
    customDatasets: () => Promise.resolve([]),
    parsingGlobPattern: () => '**/*.{yaml,yml}',
    excludeGlobPattern: () => undefined,
    parallelParsingLimit: () => 10,
    parseOnSave: () => true,
    parseOnModification: () => true,
    checkLevel: () => 'off',
    attributeAliasUsedInCompletions: () => undefined,
    wikiSource: () => undefined,
    toolHookShown: () => undefined,
    decorationShown: () => true,
    onDidChange: () => undefined,
};

let settings: CoreSettings = noSettings;
const listeners: (() => void)[] = [];

function settingsChanged(): void {
    for (const listener of listeners) {
        listener();
    }
}

/** Makes the core read `newSettings`: the extension calls it at activation. */
export function setSettings(newSettings: CoreSettings): void {
    settings = newSettings;
    newSettings.onDidChange(() => {
        if (settings === newSettings) {
            settingsChanged();
        }
    });
    settingsChanged();
}

/** The settings the core reads: those the extension set, or none. */
export function getSettings(): CoreSettings {
    return settings;
}

/** Calls `listener` each time the settings are set, and each time they change. */
export function onSettingsChange(listener: () => void): void {
    listeners.push(listener);
}
