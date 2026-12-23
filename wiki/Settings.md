VS Code's Settings editor describes each of MythicScribe's settings. Open it with **File > Preferences > Settings** (`Ctrl+,`), or right-click in a MythicMobs file and pick **MythicScribe > Open Settings** to see only MythicScribe's. Search it for a key, such as `MythicScribe.checks`, to find one setting. How settings work, user and workspace ones included, is in [VS Code's documentation](https://code.visualstudio.com/docs/configure/settings).

This page names every setting by its key, as the Settings editor groups them: all in one group, MythicScribe. It says only what the Settings editor does not.

## MythicScribe

- `MythicScribe.alwaysEnabled`: without it, a file is a MythicMobs file only below a folder that the `MythicMobs` pattern of `MythicScribe.fileRegex` matches. Turn it on when your config files are in no such folder.
- `MythicScribe.attributeAliasUsedInCompletions`
- `MythicScribe.checks`: what each Check reports, and which level suits it, is on the [Checks](Checks) page.
- `MythicScribe.colorProviderOptions`
- `MythicScribe.customDatasets`: what a custom dataset holds, and how to list one, is on the [Custom Datasets](Custom-Datasets) page.
- `MythicScribe.datasetSource`
- `MythicScribe.decorationOptions`: `createMetaskillDocumentation` is the CodeLens of the [Metaskill Documentation](Metaskill-Documentation) page.
- `MythicScribe.enableEmptyBracketsAutomaticRemoval`
- `MythicScribe.enableFileSpecificSuggestions`: deprecated, and MythicScribe no longer reads it.
- `MythicScribe.enableMythicScriptSyntax`
- `MythicScribe.enableShortcuts`: the shortcuts are on the [Shortcuts](Shortcuts) page.
- `MythicScribe.enabledPlugins`: a plugin that it does not name is on. Each time MythicScribe loads the datasets, it adds the plugins they have that the setting lacks, as `true`, to the workspace settings (to the user settings when no folder is open). Set one to `false`, such as `"ModelEngine": false`, and the datasets load again without its names: a name only it knows is then a `disabled-plugin-name`, never an `unknown-name` (see [Checks](Checks)).
- `MythicScribe.fileParsingPolicy`
- `MythicScribe.fileRegex`: each pattern is a regex matched against a file's path. The `MythicMobs` one finds the folder of your config files, by its last match in the path; after it, the file type whose pattern matches first in the path is the file's. Of the patterns that match at the same place, the one that matches the most text wins, so a pattern for `Mobs/bosses` wins over the one for `Mobs`; of those that match as much, the first in the datasets, where the file types of custom datasets come after the built-in ones. A file type that the setting does not name, as one newer than your version of MythicScribe, takes the pattern of the datasets. A pattern that is not a valid regex is not used, and the log says so: a file type then takes the pattern of the datasets, and when it is the `MythicMobs` pattern that is not valid, no folder is found, so no file is a MythicMobs file unless `MythicScribe.alwaysEnabled` is on.
- `MythicScribe.logLevel`: the log is the MythicScribe channel of the Output panel, which **MythicScribe > Open Logs** in the right-click menu opens.
- `MythicScribe.minecraftVersion`: a version that the datasets do not have is set back to `latest`, and the log says so.
- `MythicScribe.nodeGraph`: a family is a node that no other in the graph uses, such as a mob, with all that it leads to. Every option but `wheelSensitivity` also has a switch in the View section of the node graph's left panel, which writes it to your user settings, or to the workspace settings when they already have that option. `topToBottom`, `familyAreas` and `familyNames` change nothing while `groupFamilies` is off.
- `MythicScribe.toolHooks`
- `MythicScribe.wikiSource`
