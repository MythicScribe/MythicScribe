import * as vscode from 'vscode';

import { getLogger } from './loggerProvider';
import {
    attributeAliasUsedInCompletions,
    Check,
    CheckLevel,
    DatasetSource,
    type DecorationKind,
    LogLevel,
} from '../../core/packageData';
import { CallbackProvider } from './callbackProvider';
import type { CoreSettings } from '../../core/settings';
import { type EnabledPlugins, pluginIsOn, withPluginsFound } from '../../core/enabledPlugins';
import { customDatasetsOfSettings } from '../datasets/customDatasetCommands';
import { hasWorkspaceSettings } from '../utils/workspaceSettings';

class ConfigCache<
    T extends Record<string, string | boolean | number | undefined>,
> extends CallbackProvider<'configChange'> {
    private cache: T;
    private prefix: string;
    private plugin: string;
    private configChangeEvent: vscode.Disposable | undefined;

    constructor({
        initialCache,
        prefix,
        plugin = 'MythicScribe',
    }: {
        initialCache: T;
        prefix?: string;
        plugin?: string;
    }) {
        super();
        this.cache = initialCache;
        this.prefix = prefix ? `${prefix}.` : '';
        this.plugin = plugin;
    }

    addSubscription(context: vscode.ExtensionContext) {
        if (this.configChangeEvent) {
            this.configChangeEvent.dispose();
        }

        // The prefix ends with a dot, which no section name has.
        const section = this.plugin + (this.prefix ? '.' + this.prefix.slice(0, -1) : '');
        this.configChangeEvent = vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration(section)) {
                getLogger().trace(`${section} configuration changed`);
                this.reset();
            }
        });
        context.subscriptions.push(this.configChangeEvent);
    }

    get<K extends keyof T>(key: K): T[K] {
        if (this.cache[key] === undefined) {
            this.cache[key] = vscode.workspace
                .getConfiguration(this.plugin)
                .get(this.prefix + String(key)) as T[K];
            getLogger().trace(`Config Cached: ${this.prefix}${String(key)} = ${this.cache[key]}`);
        }
        return this.cache[key];
    }

    reset() {
        for (const key in this.cache) {
            if (Object.hasOwn(this.cache, key)) {
                this.cache[key] = undefined as T[typeof key];
            }
        }
        this.runCallbacks('configChange');
    }

    dispose() {
        if (this.configChangeEvent) {
            this.configChangeEvent.dispose();
        }
        getLogger().debug(`Disposed config cache for ${this.prefix}`);
    }
}

const genericConfigCache = {
    enableMythicScriptSyntax: undefined as boolean | undefined,
    datasetSource: undefined as DatasetSource | undefined,
    attributeAliasUsedInCompletions: undefined as attributeAliasUsedInCompletions | undefined,
    alwaysEnabled: undefined as boolean | undefined,
    enableEmptyBracketsAutomaticRemoval: undefined as boolean | undefined,
    enableShortcuts: undefined as boolean | undefined,
    minecraftVersion: undefined as string | undefined,
    logLevel: undefined as LogLevel | undefined,
    wikiSource: undefined as string | undefined,
};

/** `MythicMobs`, then each file type by its title: those come with the Datasets. */
const fileRegexConfigCache: Record<string, string | undefined> = { MythicMobs: undefined };

const fileParsingPolicyConfigCache = {
    parseOnStartup: undefined as boolean | undefined,
    parseOnSave: undefined as boolean | undefined,
    parseOnModification: undefined as boolean | undefined,
    parsingGlobPattern: undefined as string | undefined,
    excludeGlobPattern: undefined as string | undefined,
    parallelParsingLimit: undefined as number | undefined,
};

const colorProviderOptionsConfigCache = {
    alwaysEnabled: undefined as boolean | undefined,
    backgroundColor: undefined as string | undefined,
    charColor: undefined as string | undefined,
};

const checksConfigCache = Object.fromEntries(Check.map((check) => [check, undefined])) as Record<
    Check,
    string | undefined
>;

const nodeGraphConfigCache = {
    wheelSensitivity: undefined as number | undefined,
    groupFamilies: undefined as boolean | undefined,
    topToBottom: undefined as boolean | undefined,
    familyAreas: undefined as boolean | undefined,
    familyNames: undefined as boolean | undefined,
    hideSmallNames: undefined as boolean | undefined,
};

/** The settings of `MythicScribe.nodeGraph` that turn a part of the graph's drawing on or off. */
export const graphSwitches = [
    'groupFamilies',
    'topToBottom',
    'familyAreas',
    'familyNames',
    'hideSmallNames',
] as const satisfies (keyof typeof nodeGraphConfigCache)[];
export type GraphSwitch = (typeof graphSwitches)[number];

const decorationOptions: Record<DecorationKind, boolean | undefined> = {
    delayTracking: undefined as boolean | undefined,
    createMetaskillDocumentation: undefined as boolean | undefined,
};

const editorConfigCache = {
    acceptSuggestionOnEnter: undefined as 'off' | 'smart' | 'on' | undefined,
};

class ConfigProviderImpl {
    registry: {
        generic: ConfigCache<typeof genericConfigCache>;
        fileRegex: ConfigCache<typeof fileRegexConfigCache>;
        fileParsingPolicy: ConfigCache<typeof fileParsingPolicyConfigCache>;
        colorProviderOptions: ConfigCache<typeof colorProviderOptionsConfigCache>;
        checks: ConfigCache<typeof checksConfigCache>;
        nodeGraph: ConfigCache<typeof nodeGraphConfigCache>;
        decorationOptions: ConfigCache<typeof decorationOptions>;
        editor: ConfigCache<typeof editorConfigCache>;
    };

    constructor() {
        this.registry = {
            generic: new ConfigCache({ initialCache: genericConfigCache }),
            fileRegex: new ConfigCache({ initialCache: fileRegexConfigCache, prefix: 'fileRegex' }),
            fileParsingPolicy: new ConfigCache({
                initialCache: fileParsingPolicyConfigCache,
                prefix: 'fileParsingPolicy',
            }),
            colorProviderOptions: new ConfigCache({
                initialCache: colorProviderOptionsConfigCache,
                prefix: 'colorProviderOptions',
            }),
            checks: new ConfigCache({ initialCache: checksConfigCache, prefix: 'checks' }),
            nodeGraph: new ConfigCache({ initialCache: nodeGraphConfigCache, prefix: 'nodeGraph' }),
            decorationOptions: new ConfigCache({
                initialCache: decorationOptions,
                prefix: 'decorationOptions',
            }),
            editor: new ConfigCache({
                initialCache: editorConfigCache,
                prefix: undefined,
                plugin: 'editor',
            }),
        };
    }

    addContextSubscriptions(context: vscode.ExtensionContext) {
        for (const key in this.registry) {
            this.registry[key as keyof typeof this.registry].addSubscription(context);
        }
    }
}

export const ConfigProvider = new ConfigProviderImpl();

// let configChangeFunctionCallbacks: (() => void)[] | undefined;
// function getConfigChangeFunctionCallbacks() {
//     if (configChangeFunctionCallbacks === undefined) {
//         configChangeFunctionCallbacks = [];
//     }
//     return configChangeFunctionCallbacks;
// }
// export function addConfigChangeFunction(callback: () => void) {
//     getConfigChangeFunctionCallbacks().push(callback);
// }

/**
 * Resets `MythicScribe.minecraftVersion` to its default, `latest`, in the scope that set it, and
 * logs it: what the extension does when the load reports that the Datasets lack its version.
 */
export async function resetMinecraftVersion(): Promise<void> {
    const config = vscode.workspace.getConfiguration('MythicScribe');
    const inspected = config.inspect<string>('minecraftVersion');
    let target: vscode.ConfigurationTarget;
    if (inspected?.workspaceFolderValue !== undefined) {
        target = vscode.ConfigurationTarget.WorkspaceFolder;
    } else if (inspected?.workspaceValue !== undefined) {
        target = vscode.ConfigurationTarget.Workspace;
    } else {
        target = vscode.ConfigurationTarget.Global;
    }
    getLogger().warn(
        'Invalid MythicScribe.minecraftVersion configuration value detected. Resetting to default value "latest".'
    );
    await config.update('minecraftVersion', undefined, target);
}

/**
 * Turns a switch of `MythicScribe.nodeGraph` on or off where the setting comes from: in the workspace
 * settings when they hold that switch, else in the user's, for every workspace.
 */
export async function setGraphSwitch(key: GraphSwitch, on: boolean): Promise<void> {
    const config = vscode.workspace.getConfiguration('MythicScribe');
    const { workspaceValue, globalValue } =
        config.inspect<Record<string, unknown>>('nodeGraph') ?? {};
    const inWorkspace = workspaceValue?.[key] !== undefined;
    await config.update(
        'nodeGraph',
        { ...(inWorkspace ? workspaceValue : globalValue), [key]: on },
        inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global
    );
}

/** `MythicScribe.enabledPlugins`, read now. */
function readEnabledPlugins(): EnabledPlugins {
    return (
        vscode.workspace.getConfiguration('MythicScribe').get<EnabledPlugins>('enabledPlugins') ??
        {}
    );
}

/**
 * `MythicScribe.enabledPlugins` as last read: at the first question, so that importing this file
 * reads no setting, then again at each change of it ({@link readEnabledPluginsAgain}). A load asks
 * it of each Mechanic, so it is not read each time.
 */
let enabledPlugins: EnabledPlugins | undefined;
function enabledPluginsRead(): EnabledPlugins {
    enabledPlugins ??= readEnabledPlugins();
    return enabledPlugins;
}

/**
 * Reads `MythicScribe.enabledPlugins` again, in place of what was read before: it gives both, for
 * the caller to ask whether the change turned a plugin on or off.
 */
export function readEnabledPluginsAgain(): { before: EnabledPlugins; after: EnabledPlugins } {
    const before = enabledPluginsRead();
    enabledPlugins = readEnabledPlugins();
    return { before, after: enabledPlugins };
}

/**
 * Adds to `MythicScribe.enabledPlugins` each of these plugins, found by a load, that it does not
 * name, as on, and writes it only when it added one: in the workspace settings, or in the user
 * settings when no folder is open, as there are no workspace settings then.
 */
export async function addPluginsFound(plugins: readonly string[]): Promise<void> {
    const added = withPluginsFound(readEnabledPlugins(), plugins);
    if (added) {
        const target = hasWorkspaceSettings() ? undefined : vscode.ConfigurationTarget.Global;
        await vscode.workspace
            .getConfiguration('MythicScribe')
            .update('enabledPlugins', added, target);
    }
}

/** The level of a Check in `MythicScribe.checks`: one that is not a level is `off`. */
function checkLevel(check: Check): CheckLevel {
    const level = ConfigProvider.registry.checks.get(check);
    return CheckLevel.find((known) => known === level) ?? 'off';
}

/**
 * Whether `MythicScribe.toolHooks` shows the Tool hook of the key, `<tool>.<hook>`: undefined when
 * it names none, or gives it no `true` or `false`. Read each time, with no cache, so that a change
 * reaches the next hover.
 */
function toolHookShown(key: string): boolean | undefined {
    const toolHooks = vscode.workspace
        .getConfiguration('MythicScribe')
        .get<Record<string, unknown>>('toolHooks');
    const shown = toolHooks && Object.hasOwn(toolHooks, key) ? toolHooks[key] : undefined;
    return typeof shown === 'boolean' ? shown : undefined;
}

/** The settings that the core reads, from those of the extension: `activate` gives them to it. */
export const extensionSettings: CoreSettings = {
    datasetSource: () => ConfigProvider.registry.generic.get('datasetSource'),
    minecraftVersion: () => ConfigProvider.registry.generic.get('minecraftVersion'),
    isPluginEnabled: (plugin) => pluginIsOn(enabledPluginsRead(), plugin),
    fileRegex: (name) => ConfigProvider.registry.fileRegex.get(name),
    alwaysEnabled: () => ConfigProvider.registry.generic.get('alwaysEnabled'),
    customDatasets: customDatasetsOfSettings,
    parsingGlobPattern: () => ConfigProvider.registry.fileParsingPolicy.get('parsingGlobPattern'),
    excludeGlobPattern: () => ConfigProvider.registry.fileParsingPolicy.get('excludeGlobPattern'),
    parallelParsingLimit: () =>
        ConfigProvider.registry.fileParsingPolicy.get('parallelParsingLimit'),
    parseOnSave: () => ConfigProvider.registry.fileParsingPolicy.get('parseOnSave'),
    parseOnModification: () => ConfigProvider.registry.fileParsingPolicy.get('parseOnModification'),
    checkLevel,
    attributeAliasUsedInCompletions: () =>
        ConfigProvider.registry.generic.get('attributeAliasUsedInCompletions'),
    wikiSource: () => ConfigProvider.registry.generic.get('wikiSource'),
    toolHookShown,
    decorationShown: (kind) => !!ConfigProvider.registry.decorationOptions.get(kind),
    onDidChange(listener) {
        ConfigProvider.registry.fileRegex.registerCallback('configChange', listener);
        ConfigProvider.registry.generic.registerCallback('configChange', listener);
    },
};
