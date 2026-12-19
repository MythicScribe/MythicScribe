/**
 * `MythicScribe.enabledPlugins`, as the extension reads it: which Plugins it turns on, whether a
 * change of it turns one on or off, and what a load adds to it. A Plugin that it does not name is
 * on, so the list that a load adds is only there for the user to turn one off.
 */

/** The setting: a Plugin by its name, `false` when it is off. */
export type EnabledPlugins = Readonly<Record<string, boolean>>;

/** Whether the setting turns a Plugin on: one that it does not name is, and so is no Plugin. */
export function pluginIsOn(setting: EnabledPlugins, plugin: string | undefined): boolean {
    return plugin === undefined || setting[plugin] !== false;
}

/** Whether a change of the setting, from `before` to `after`, turns a Plugin on or off. */
export function pluginsTurnedOnOrOff(before: EnabledPlugins, after: EnabledPlugins): boolean {
    return Object.keys({ ...before, ...after }).some(
        (plugin) => pluginIsOn(before, plugin) !== pluginIsOn(after, plugin)
    );
}

/**
 * The setting with each of these Plugins that it does not name added, as on, after those that it
 * names, which keep what they are: none when it names them all, so that nothing is written.
 */
export function withPluginsFound(
    setting: EnabledPlugins,
    plugins: readonly string[]
): EnabledPlugins | undefined {
    const added = plugins.filter((plugin) => !Object.hasOwn(setting, plugin));
    if (added.length === 0) {
        return undefined;
    }
    return { ...setting, ...Object.fromEntries(added.map((plugin) => [plugin, true])) };
}
