# Changelog

## [Unreleased]

### Added
- It is now possible to create specially-made comments on top of Metaskills in order for them to be treated like fully fledged mechanics, with attributes completions and the likes. See the Metaskill Documentation page of MythicScribe's wiki
  - The comment will need to have inside a `@mechanic` string
  - Only the text that is *after* the `@mechanic` string will be parsed to make the mechanic 
- Completion support for variable placeholders' meta keywords
- `MythicScribe.checks` configuration: a level (`off`, `information`, `warning` or `error`) for each kind of problem that MythicScribe shows in the Problems panel, its Checks: `duplicate-template`, `duplicate-entry` and `missing-node`. All are at `warning` by default, where `diagnosticsPolicy` had them off. A change shows at once, without a reload. `missing-node` and `name-case` start once the files of the workspace are read, and only check files in the folders opened in VS Code, as a name can be defined in a file that was not read. See the Checks page of MythicScribe's wiki
- The `duplicate-key` Check, `warning` by default: a key written twice in the same section, at any depth, such as `Options` twice in one mob or `AbleToHunt` twice in its `Options`, and two nodes of one name in a file. See the Checks page of MythicScribe's wiki
- After `=[` in an attribute of an AI goal or AI target that holds conditions, such as `fleeConditional{mobconditions=[`, completions offer the list, as on a mechanic
- `# mythicscribe-disable-next-line`, on its own row, silences the Checks named after it, or every Check with no name, on the line below it: the next row that is not a comment, and every row of a mechanic line that spans several. After it, completions offer the names of the Checks. See the Checks page of MythicScribe's wiki
- The quick fix "Disable `<check>` for this line" on each entry of the Problems panel writes that comment above the line, at its indent, or adds the Check to the comment that is there. A Finding on a comment row, such as `# @mob: Name`, has none: no comment silences a comment row
- The `unknown-name` Check, `warning` by default: a mechanic, targeter, trigger, condition, AI goal, AI target, consume effect or aura component on a mechanic line that no dataset knows, also in lists such as `conditions=[ - ... ]` and inline skills. It suggests the known name one or two letters away, if only one is. See the Checks page of MythicScribe's wiki
- The `name-case` Check, `information` by default: a name written with other capital letters than in the file that defines it, of a kind whose plugin ignores them: archetypes, talent trees, reagents, experience curves and sources, points, fonts, waystones, graveyards and enchantments. It suggests the defined spelling, as in "Reagent `RAGE` is written `rage` where it is defined". It is no `warning`, since the name works. See the Checks page of MythicScribe's wiki
- The `disabled-plugin-name` Check, `information` by default: a name on a mechanic line that only plugins disabled in `MythicScribe.enabledPlugins` know, such as `model` with ModelEngine disabled. Such a name is never an `unknown-name`. See the Checks page of MythicScribe's wiki
- The `dropped-text` Check, `warning` by default: a part of a line that MythicMobs drops with no error. It shows on a `(` or `)` with no partner on a mechanic line or a line of conditions, in quotes too, and names what MythicMobs drops after it: in `- message{m="sad :("} @self ~onSpawn`, the targeter and the trigger. See the Checks page of MythicScribe's wiki
  - On a `'` or `"` with no partner that something follows on the line, as in `- message{m=don't} @self`: MythicMobs reads the rest of the line as a text, so the message has no attributes and no targeter. Also on the lines of AI goals and AI targets. In `- message{m="Wave #1 starts"} @self` it says that the ` #` starts a comment, and how to write the line
  - On a part with no space before it, such as the `@self` of `damage{a=1}@self`, also after a tab or an empty row
  - On the braces after a blank on a mechanic line, as in `damage {a=1}` or `?day {x=1}`
  - On a `-` in a name or an argument of an inline list, as in `skill{s=[ - skill:My-Skill ]}`, where MythicMobs starts another entry
  - On what follows a `&&` or `||` outside parentheses in a list of conditions, as in `- day && night`, and on a mechanic line, as on the `&& night` of `damage{a=1} ?day && night @self`. MythicMobs reads no condition there, so a name there gives no `unknown-name`
- The `style` Check, `information` by default: a spelling that MythicMobs accepts but that is bad practice. It shows on a `-` with no space after it in an inline list, as in `skill{s=[ -message{m=a} ]}`, and on the space before the braces of a condition, as in `- distance {d=5} true`. MythicScribe now reads both as MythicMobs does: the first gave an `unknown-name`, the second had no hover or completions in its braces. See the Checks page of MythicScribe's wiki
  - On the key of an option in other capital letters than documented, as in `skills:` for `Skills:`: MythicMobs reads it since April 2026, in most files. MythicScribe now reads it too, where it gave no hovers, completions, links or problems under such a key. When the section also has the key as documented, MythicMobs reads that one, and the other is a `duplicate-key`
  - The formatter writes each of the three right, with the Check off too: `[ - message{m=a} ]`, `- distance{d=5} true`, `Skills:`. It leaves a line that a line comment silences `style` on, and a file with `# mythicscribe-disable file-parsing`
- The `duplicate-attribute` Check, `warning` by default: an attribute written twice in the same braces on a mechanic line. Of one name, as in `message{m=a;m=b}`, MythicMobs uses the last one only; of two aliases, as in `message{m=a;msg=b}`, only one of them. See the Checks page of MythicScribe's wiki
- `MythicScribe.wikiSource` configuration: the site that the links to a plugin's wiki page open, in hovers and in the documentation of completions. `Stellius` (the default) opens them on wiki.stellius.studio, `MythicCraft` on MythicCraft's GitLab. A plugin whose wiki the chosen site does not publish keeps its link. A custom dataset can add the wikis of its plugins with `wikiSources`

```yaml
# This piece will not be parsed because it's before the mechanic tag
#
# @mechanic
# Describe the metaskill here.  
# ### Parameters
# @param {ParameterType} test1 - Description of what test1 does  
# @param {Material} test2 - Description of what test2 does  
# @param {value1,value2,value3} test3 - Description of what test3 does
# 
# ### Additional Information
# @author Lxlp  
# @plugin IDoubtYouWillNeedToSpecifyThis  
# @link http://example.com  
ExampleMetaskill:
  Skills:
  - message{m=<skill.test1>} @self
```
> Example of a documented metaskill
- added support for new placeholders syntax
- added support for new aura components
- Placeholder and meta keyword completions show their description and the type they return
- An option's aliases, such as `Model` for an item's `CustomModelData`, get the hover, completions and suggestions of the option, and the hover says which option they stand for. Completions offer only the option, and its hover lists its aliases
- Augment, dialog, font, spawner, graveyard and waystone files now hold Nodes, as mob and item files do: a comment such as `# @dialog: Name` links to one, Go to Definition goes to it, the `missing-node` Check warns of a name that no file defines, and the node graph shows them, each kind with a toggle that hides it. Fonts show in the graph with nothing linking to them yet: no option names a font. Which files hold Nodes now comes with the datasets, so a new MythicMobs file type holds them with no extension update
- Custom Datasets in the format of MythicScribe's own data: `{ "shape": 4, "datasets": { ... } }`, described on the Custom Datasets page of MythicScribe's wiki, with a section for each kind of dataset, where each has its name. `objects` holds mechanics, targeters, conditions, triggers, AI targets, AI goals, consume effects and aura components (which no Custom Dataset could add before), by plugin, and `enums` the enums, sounds included, whose values can be in every Minecraft version or in some alone. A mechanic replaces the built-in one of its name and an enum value the built-in one of its key, in the Minecraft versions it is in; a dataset of a new name is added. The values of a custom enum `conditionaction` add condition actions. A file of another shape, and the sections `plugins` and `minecraftVersions`, are left out, and the logs say so
- Custom Datasets in that format can add placeholders, in `placeholders`, by plugin, and meta keywords, in `metaKeywords`, which no Custom Dataset could add before. A placeholder with the name of a built-in one replaces it, whatever its plugin, and a built-in placeholder that has that name as an alias loses it; a meta keyword replaces the built-in one of its keyword. Among Custom Datasets, the later one in `MythicScribe.customDatasets` wins, whatever the plugins of its placeholders. Turning a plugin off in `MythicScribe.enabledPlugins` hides its placeholders
- An entry of `MythicScribe.customDatasets` without `elementType` is read by its content: a list is a bundle, an object with `shape` a Custom Dataset. A bundle can list such entries too. Entries with `elementType` are read as before
- A Custom Dataset can add schemas, file types and enums that draw their values from elsewhere, such as from your files, so that an addon describes its own config files, as the Custom Datasets page of MythicScribe's wiki shows. A schema in `schemas` merges into the built-in one of its name by option: an option is offered beside the built-in ones, or replaces the whole built-in option of its key, `template` and `unique` included, and one at the key of a built-in option's alias is an option of its own, which the built-in option no longer has as an alias. `fileTypes` adds file types, or replaces a built-in one whole. The `folder` of one can be nested, such as `Mobs/bosses`: it has the files of that folder, and the built-in type of `Mobs` keeps the rest. A file type with `nodes` makes the top-level keys of its files Nodes, with Links, Go to Definition, the Checks and its `builtInNames`: a Custom Dataset can add a kind of Node, whose files are read when the datasets load, without a restart. The `parts` of an enum say where its values come from: at the name of a built-in enum they add to it, such as more items for `item`, and at a new name they make an enum that options can name. A section of a schema that extends itself, or another section that leads back to it, inherits nothing: it has the options it lists, and the logs name it
- A Custom Dataset can add types of its own beside mechanics, targeters and conditions, in `objectTypes`, each with the signs that start one on a line and what can follow what: an addon's quests can have lines such as `- kill{mob=SkeletonKing} $money{a=50}`, with completions after the dash and after `$`, hovers, Links and the Checks. A type of its own can follow a mechanic too. A sign that another type has stays with that type, and the logs say so. A new sign is not coloured. See the Custom Datasets page of MythicScribe's wiki
- `?@` and `?@!` before a condition on a mechanic line, as in `?@health{h=>10}`, are read as `?` is: the condition gets its hover, its attributes and the Checks, and completions offer `@` and `@!` after `?`. Before, `@health` was taken for the name of the condition
- Completions say what each sign of a condition on a mechanic line means, such as "The trigger meets it" for the `~` of `?~`
- VS Code warns of mistakes in a Custom Dataset named `*.mythicdatasets.json` and a bundle named `*.mythicbundle.json`, as you write them: a missing field, a section that does not exist or that MythicScribe leaves out, a `build`, an entry with `path` in place of `pathOrUrl`. The warnings change nothing the extension loads. In VS Code for the Web too
- `Add Custom Dataset` can add a Custom Dataset from the Dataset catalog: "From the Dataset catalog" downloads the catalog of `MythicScribe/Dataset-Catalog` on GitHub, only then, and lists its entries with their plugins, license and description. The entry you pick is added to `MythicScribe.customDatasets` with the source `Link`. Each entry is reviewed when it is added to the catalog, and its data can change afterwards. When GitHub fails, the catalog is read from jsDelivr, which can be up to 12 hours behind
- `Add Custom Dataset` can start a new Custom Dataset: "New Custom Dataset" writes a `.mythicdatasets.json` file with one example mechanic, its empty fields written out, adds it and opens it
- "Open External Tool", the one entry of the MythicScribe menu's Tools: it lists the External tools of the datasets, sites made by others that help write config files, each with its author and what it does, and opens the one you pick. Adventure WebUI is among them, beside AuraFX. A Custom Dataset can add one in `externalTools`, or replace a built-in one by its name. See the Custom Datasets page of MythicScribe's wiki
- Hovering over a text, such as a `Display`, a `Lore` or a message, offers to open it on Adventure WebUI, to see how it looks, in the mode that fits where it is read: a chat message as a chat line, a lore as a lore. MythicMobs' special characters, such as `<&co>`, are turned back into the characters they stand for: Adventure WebUI shows `:`, and not `<&co>`. A Custom Dataset can add special characters in `specialCharacters`, or replace a built-in one by its tag. The setting `MythicScribe.toolHooks` turns such links off
- An External tool of a Dataset can show a prompt on the rows, or on the name of a Node, whose values it can open, with its own icon. The setting `MythicScribe.toolHooks` turns such prompts off too
- A File type's `icon`, its picture (`image`) and colour (`color`), and an Enum's `icon`, in the datasets: the node graph draws each kind of Node with its picture and colour, the kinds of a Custom Dataset too, and a spell, a furniture or a custom block with the picture of its Enum. A kind's colour is made lighter or darker for a dark or a light theme, so that its name reads well in the panels. See the Custom Datasets page of MythicScribe's wiki
- Nightlies: MythicScribe as it is on `main`, published to the VS Code Marketplace every night that it changed, as a pre-release. To get them, pick "Install Pre-Release Version" on MythicScribe's page in the Extensions view, or "Switch to Pre-Release Version" if it is installed; "Switch to Release Version" goes back. See the README

### Changed
- The message "Updated MythicScribe to version" shows for a release only, and no longer for a dev build or a Nightly
- The Checks and the Custom Datasets format are now explained on MythicScribe's wiki, which follows each release, and the README links there
- MythicScribe's wiki has a Settings page that names every setting, in place of Configurations, a Shortcuts page, and a Metaskill Documentation page in place of Comment-Driven Mechanic Registration, each checked against what the extension does. The README links to them
- The node graph has a new look, dark or light with the VS Code theme, and follows a change of theme while it is open. It opens at once, at the scope and hidden kinds you chose last in the workspace: a panel on its left chooses them, in place of the two questions it asked before opening, and has a legend and the counts of Nodes and connections. A panel on its right shows the selected Node, its file, its template, what it uses and what uses it. Each connection has one arrow, at the Node that is named: dashed for a template, solid for a Link. Double-click a Node to go to its definition, or search and press Enter to select the first match. Hiding a kind or choosing another scope keeps the Nodes that stay where they were. Hiding a kind also keeps the Nodes that Discover added, of the kinds still shown; Refresh and another scope start again from the scope
- The node graph's Nodes are discs with their kind's picture in a ring of its colour, in place of coloured shapes; all 24 kinds of Node have their own picture, where 6 had none and 5 borrowed another kind's. A kind with no picture shows the first letter of its name. Export writes the Nodes, their places and their connections, and no colours: Import draws a file in the current look, a file exported by an earlier version too
- Each side panel of the node graph collapses to a slim rail with the button in its top corner, and expands again from there; the graph opens with the panels as you left them in the workspace. Fit and centring use the space the panels leave
- The node graph keeps families together: a node that no other uses, such as a mob, with its skills, their skills and its drops, drawn as a tree from top to bottom, clear of the other families. A skill that three or more families use stands between them, and nodes with no connection are in a grid. Each family has an area behind it, and its name over it when you zoom out, and no two names of nodes overlap when the graph opens. Before, nodes of all families were mixed, and a graph of a few dozen opened too small to read
- `groupFamilies`, `topToBottom`, `familyAreas`, `familyNames` and `hideSmallNames` in the `MythicScribe.nodeGraph` configuration, all on by default, each turn off one of these: the families together, their trees, areas and names, and the hiding of node names too small to read. The View section of the node graph's left panel has a switch for each, which changes the open graph at once
- The node graph stays responsive with thousands of Nodes: panning, zooming and selecting no longer stall, and a kind hidden and shown again comes back where it was, and Nodes that are new to the graph find a place near those they connect to. The graph can be used while it is laid out, and laying out a big one with many connections takes seconds where it could take half a minute. On a graph of more than 400 Nodes, selecting a Node or searching fades the rest at once, without the quarter-second fade; after a zoom, the connections take the width of the new zoom once the zoom stops
- Placeholders follow `MythicScribe.enabledPlugins`: turning a plugin off, such as MythicCrucible, hides its placeholders in completions, as it hides its mechanics. Before, every built-in placeholder was offered whatever the setting
- File types follow `MythicScribe.enabledPlugins`: with a plugin turned off, such as MythicRPG, a file of one of its file types, such as an archetype, has no file type, so no schema and no Nodes; it is still a MythicMobs file, and no other file type takes it. Turning the plugin back on gives the file its file type and Nodes again. A file type of a Custom Dataset follows its `plugin` the same way. Before, every file type was used whatever the setting
- `MythicScribe.enabledPlugins` lists every plugin of the datasets loaded, whatever features were used: the built-in plugins and those of your Custom Datasets' mechanics, placeholders, file types and schema options. A plugin it does not list is on, and the plugins it gains are added as on, keeping those you turned off. Before, a plugin was added only once a feature had asked about it
- An entry of the Problems panel has the severity of its Check's level, and the name of the Check as its code. Before, every one was a warning
- With the `GitHub` dataset source, the datasets come as one file, downloaded in the background at startup and when you run "Load datasets": only when it changed, and never with `Local`. Newer datasets are used from the next start, or at once with "Reload now", file types and Minecraft versions included. A download that fails or is broken never replaces the datasets you have, and an extension update with newer built-in datasets uses those. The datasets that earlier versions downloaded, file by file, are deleted
- When GitHub is too busy, has a server error or cannot be reached, the `GitHub` dataset source asks once more through jsDelivr (`cdn.jsdelivr.net`), whose copy can be up to 12 hours older: it is used only when it is newer than the datasets you have
- The datasets have a new format, and come with the extension as one file. A datasets file that cannot be read never replaces the datasets in use. The `data` folder stays for earlier versions
- When two enabled plugins give the same name to a built-in mechanic, condition or targeter, as `enchant`, `disguise`, `undisguise`, `mount`, `owner`, `itemdurability` and `ischarged` do, both are kept. Completions offer the name once, marked with the plugins that share it, and the other names of both as usual. On a line that uses the name, the hover shows both, one after the other, and the attributes of both are suggested. With one of the plugins disabled, the name is the other's alone, and a Custom Dataset that uses the name makes it its own. Before, which one the hover showed depended on which file loaded first
- In a list of conditions, `&&` and `||` are offered after a condition only in parentheses that are still open, as in `- (day `: outside of them, MythicMobs drops what follows
- `~` is offered after a mechanic only under a key whose lines run on triggers, such as a mob's `Skills`. Before, it was offered in every file but a metaskill file, also where no trigger runs the lines, as in a menu or a dialog
- After `?`, `?!`, `?~` and the other signs of a condition, and after `@`, completions offer only what can follow the sign: after `?~`, no triggers. In a list of conditions or of aura components in a value, such as `conditions=[ - incombat ]`, `?`, `@` and `~` are not offered after an entry
- The hover of an AI goal is headed `AI Goal`, and that of an AI target `AI Target`. Before, they were `AIGoal` and `AITarget`
- `@` in the value of an attribute offers the targeters on every mechanic line, AI goals and aura components included, and no longer inside a text in quotes
- A Custom Dataset of the old format can also be written `{ "version": 2, "data": ... }`, whose attributes have the type they write. Files without a version are still read as before
- A Custom Dataset always wins over a built-in one of the same name: a mechanic named like a built-in one is the one that hovers and completions show, and an enum named like a built-in one replaces the values that both have, also where yours is another name of a built-in value, as `self` is of `caster` in `audience`. A value that you replace with one that brings no attributes brings none any more. Before, which one won depended on which file loaded first
- A custom enum named `conditionaction`, in a Custom Dataset of the old format, adds its values to the condition actions, such as `cast`. Before, they were no condition actions
- The attributes that the values of a custom enum bring are suggested on a mechanic with an attribute of that enum also when the enum has the name of one that lists your files' names, such as `item`. Before, they were suggested only for the other enums
- A Custom Dataset that cannot be read is left out, and its error goes to the logs. In a file with sections, only the dataset that cannot be read is, such as one enum, one file type or the mechanics of one plugin. Before, the mechanics of the file up to the one that failed were loaded, and an enum that failed was still offered, empty
- Reloading the datasets keeps the old ones in use until all the new ones are ready, so suggestions never come from half of them. If an error stops the new ones, the old ones stay, and the error goes to the logs
- "Load datasets" and "Reload now" no longer scan the workspace again: once the new datasets are in use, the files already read are read again with them, an open file as it is in the editor, unsaved changes included, and the others as they were last read. The workspace is scanned at startup only
- A custom mechanic that extends one of an object type that no dataset has, such as `nosuch:Foo`, or that extends itself, as a `damage` of yours that extends the class it replaces, or through another mechanic, inherits nothing: it has the attributes it lists, and the logs name it. Before, the datasets stopped loading halfway
- Attributes marked `inheritable: false` in a dataset are no longer inherited by the mechanics that extend theirs. Before, every attribute was inherited. In the MythicMobs dataset this affects 14 attributes, such as Damage's `amount`, Aura's `components` and 10 of Projectile's
- Options whose values are items, reagents or enchantments, such as a mob's `Drops` or an item's `Enchantments`, now link to those nodes: the node graph shows them, and the diagnostics check them. A name that Minecraft or MythicMobs already knows, such as the material `DIAMOND`, links and shows in the graph only when a file defines a node of that name, such as a Mythic item `DIAMOND`. An enchantment name is checked against the enchantments of the Minecraft version, and a reagent name against MythicRPG's built-in reagents, such as `HEALTH` (or `HP`): any other reagent name that no file defines gives a `missing-node` warning. An entry of `Drops` may also name a droptable, which Go to Definition goes to, or a drop type such as `exp` or `money`
- The drops of a custom block (`CustomBlock.Drops`) and of an achievement's reward (`Reward.Drops`) link to items and droptables, as a mob's do. A warning about a drop that names nothing reads `Unresolved item or droptable`. Which options hold drops, the stat of a reagent's `MinValue` and `MaxValue`, and the spells of an archetype's `Bindings` now come with the datasets
- A name in an option or attribute that takes only some of your nodes gives a `missing-node` warning when it names one outside them: a spell, as in `bindSpell`, `teachSpell`, `forgetSpell`, a metaskill's `ChildSpells` or an archetype's `Bindings`, must be a metaskill with `Spell: true`, its own or its template's; a furniture an item with `Type: FURNITURE`; a block a custom block (`Type: BLOCK`) or a material. The warning comes or goes in every file as soon as such an option changes, on the node or on its template. Before, any metaskill or item of that name did
- A condition action such as `cast` links to its metaskill only after a condition, or after the condition's value, as MythicMobs reads it: under a key of conditions such as `Conditions` or `TargetConditions`, in a group such as `?(day cast Foo)`, and in a list such as `conditions=[ - day cast Foo ]`
- Only `Template` names the templates of a mob or an item, as its Schema says: `Templates` no longer does
- A stat's `ParentStats` is no longer a template: the node graph links the stat to each of them as to any other stat it names, not as to a template, and a stat named twice in it is a `duplicate-entry`, no longer a `duplicate-template`. Which options name templates, and which must not name a thing twice, now comes with the datasets
- In a file of MythicMobs with no file type, such as `MythicMobs/notes.yml`, no key holds mechanic lines, `Skills` included: their lines get no suggestions and no Go to Definition. Only the Schema of a file type says which keys hold them. Such a file keeps its highlighting, placeholders, comment suggestions and shortcuts
- Go to Definition on a name that two files define lists both
- A warning about a name that no file defines goes away as soon as another file defines it, and comes back when that file no longer does
- Delay marks, sound buttons and the Create Metaskill Documentation button stay when their file is closed and opened again
- At start-up, MythicScribe reads the workspace's files without opening them as documents, which is faster and no longer makes other YAML extensions check each one
- Typing `.` in a placeholder, as in `<caster.name.`, suggests what can follow it. Before, the suggestions came only when asked for with Ctrl+Space
- The repositories moved from `Lxlp38` to the GitHub organization `MythicScribe`: MythicScribe is now at https://github.com/MythicScribe/MythicScribe, and the `GitHub` dataset source downloads the datasets from `MythicScribe/MythicScribe-Data`. The old addresses still lead to the new ones
- A mechanic, targeter, condition, AI goal, AI target, consume effect or aura component with no options, neither its own nor any it inherits, completes as its name alone, without `{}`, as AI goals such as `float` already did. The `fly` aura component and the `clearalleffects` consume effect now do too
- The meta keywords after a variable's name, as in `<caster.var.name.`, follow the placeholder data: every scope it gives a `var.[VariableName]` placeholder gets them all, at any depth, such as `<caster.furniture.var.name.`. Before, only `caster`, `target`, `skill`, `world`, `global` and `furniture` did
- In a Custom Dataset with a `version`, or in the format of MythicScribe's own data, an attribute is a boolean, with `true` and `false` as completions, only when its `type` says so: its Java class alone no longer makes it one. Custom Datasets without a `version` still take the type from the Java class
- Which suggestions list the names that your files define, such as the spells, the furniture, the custom blocks, or the items with the materials, now comes with the datasets: a new such list needs no extension update.
- The `achievement` attribute of `grantachievement`, `incrementachievement` and `hasachievement`, and an achievement's `Parent`, now suggest the achievements that your files define. Before, they suggested none
- A Custom Dataset at a URL, and each URL that a bundle lists, keeps the last copy that could be read whole: offline, or when the URL answers with an error, a broken file or a dataset that cannot be read, such as a mechanic without its names or a bundle entry without its `pathOrUrl`, that copy loads and the logs say so. With no copy yet, the datasets that can be read load. Before, the Custom Dataset was left out. A URL that has not changed sends no new copy, except in VS Code for the Web. A copy that no window has used for 30 days is deleted
- `Add Custom Dataset` no longer asks for an element type: after the scope, it asks for a file, a URL, an entry of the Dataset catalog or a new Custom Dataset, and the entry it adds has no `elementType`, so the file is read by its content. `Create Bundle Dataset` saves a `.mythicbundle.json` file, copies each entry as it is, and the entry that takes the place of the bundled ones has no `elementType`. The pickers of `Remove Custom Dataset` and `Create Bundle Dataset` show an entry without `elementType` by its file name or URL
- Decorations, buttons above the rows, completions, Go to Definition and the Problems panel follow your files as you type. Before, they waited for a save, and a delay mark went away when its row was edited. The Problems panel waits until you pause for 300 ms, or save, so that a half-written name is not reported. `parseOnModification` in `MythicScribe.fileParsingPolicy` is now on by default: turn it off to read a file only when it is saved
- Files created, changed or deleted outside VS Code, such as by a `git pull` or another editor, are read again once they stop changing for a moment. Before, completions, Go to Definition, the node graph and the Problems panel kept what those files had until a restart. A file open in the editor keeps the editor's text, unsaved changes included.
- A file that `excludeGlobPattern` or `parsingGlobPattern` in `MythicScribe.fileParsingPolicy` leaves out, such as a backup copy, is forgotten once you close it: editing or saving it still gives it decorations, completions and entries in the Problems panel while it is open. One that you create, move or rename in VS Code is not read. Before, it stayed known until a restart, and templates and the node graph could use it in place of the original. A file outside the workspace is still read when you edit, save or create it
- A change of `MythicScribe.decorationOptions` shows at once. Before, it waited for the next edit, save or change of editor
- A stat, an item or a custom placeholder that a placeholder names and no file defines, as in `<caster.stat.HEALHT>`, `<mythicitem.Swrod.lore>` or `<placeholder.Nope>`, gives a `missing-node` entry on the name. A name that MythicMobs or Minecraft already knows, such as the stat `HEALTH`, gives none. Before, such a name had an entry only when a file had defined it and no longer did
- A template that no file defines, as in `Template: SkeletonKing, NoSuchMob`, gives a `missing-node` entry on its name: MythicMobs does not load a mob or an item with such a template. A material is no template of an item. Before, no template had one
- After `=[`, an attribute that holds conditions, such as `conditions=[`, offers "Conditions", and one that holds aura components "Aura Components". One that holds something else, such as blocks or entity types, offers nothing. Before, all offered an "Inline Metaskill"
- The `@param` and `@extend` tags of a metaskill's comment complete as the tag alone, then suggest the enums and the mechanics. Asking for completions, or typing the `{` or the space before the value, suggests them too
- An option of `true` or `false`, such as `AbleToHunt`, completes as its name alone, then suggests both values. Before, it wrote `true` at once. An entry such as `- SHARPNESS 5` of an item's `Enchantments` suggests its number the same way
- Each name in a comma-separated attribute value, as in `randomskill{skills=Foo 1,Bar 2}`, `rally{types=ZOMBIE,Foo}` or `dropitem{items=MyTable 1,Sword 2}`, links to its node: it has Go to Definition, its place in the node graph, and a `missing-node` entry when no file defines it. So does a name with a weight or an amount after it, as in `dropitem{items=Sword 2}`. Before, only a name that was the whole value did. What such a value holds in quotes, or in braces as in `Sword{amount=2}`, names nothing

### Removed
- Deprecated `MythicScribe.enableFileSpecificSuggestions` configuration.
- `MythicScribe.diagnosticsPolicy` configuration, replaced by `MythicScribe.checks`. Where `diagnosticsPolicy.enabled` was `true`, in the user or the workspace settings, `duplicate-template`, `duplicate-entry` and `missing-node` are set to `warning` there, and where it was `false`, every Check is set to `off`, so that who turned diagnostics off still sees none; a level that `checks` already gives there stays
- `MythicScribe.allowExternalTools` configuration, which did nothing
- `parseOnStartup` in `MythicScribe.fileParsingPolicy`: the files of the workspace are always parsed at startup. Without them, the `missing-node` Check, now on by default, cannot tell which names are missing
- The command `MythicScribe.external.aurafx`: a keybinding to it stops working. "Open External Tool" takes its place, and lists AuraFX
- The prompts to play sounds on minecraftsounds.com, the command that opens it and the `decorationOptions.soundPlayback` configuration: the site has closed. A keybinding to `MythicScribe.external.minecraftsounds` or `MythicScribe.external.minecraftsounds.playback` stops working

### Fixed
- A metaskill with a `@mechanic` comment that `@extend`s another one keeping the attributes that the other had before it was edited: after an edit of the other one's comment, such as a new `@param`, the lines that call it, in any file, had their attributes read as before until their own file was read again. It now takes the new attributes, at any depth of `@extend`
- A mechanic line or condition in quotes as a whole, as in `- 'message{m="Hi"} @self'` or the `- 'playersinradius{a=0;r=16} true '` that `/mm spawners addcondition` saves, being read with its quotes: an `unknown-name` entry on the names beside them, or no hovers, completions, links and problems at all in `"`. It is now read as without them, as MythicMobs does. In quotes on one row, a ` #`, as in `- 'message{m="Wave #1"} @self'` or `Display: "Sword #1"`, no longer counts as the start of a comment
- A text in `'` on a mechanic line being read as if it had no quotes, so that a `;`, a `}` or a bracket in it ended the value or hid the rest of the line: `message{m='a} @b c'} @self` had an `unknown-name` entry on `b`, `message{m='a;m=b'}` a `duplicate-attribute` one, and after `message{m='Hi [there'}` there were no links, hovers, completions and problems. It is now read as one in `"`, as MythicMobs does. An apostrophe with no other on its line, as in `m=don't`, is still a letter
- A Tool hook's link or Mark on a value after an inline comment, in a list that goes on to another row, such as `skills= # note` then `[ - ... ]`, was missing
- "Create Bundle Dataset" with no entry checked, or in a scope with no entries of its own, saved an empty Bundle and could add it to the setting. It now stops, as "Remove Custom Dataset" does
- `- meta:Name` on a mechanic line, in any case, read as `- skill:Name`, as MythicMobs does: no `unknown-name`, a Link to the metaskill, and completions of the metaskills after `meta:`. A metaskill with a `@mechanic` comment has its attributes and hover after `meta:` as after `skill:`, and after either one it is a Link to the metaskill, with Go to Definition and a place in the node graph, as one without such a comment is. A mechanic whose name only ends in `skill` or `meta`, such as `- castmeta:`, no longer offers the metaskills after its `:`
- The name of a condition after `?@` or `?@!`, the signs of MythicMobs 5.14, is coloured as the one after `?` is, and `@name` elsewhere on the line keeps the colour of a targeter
- After undoing the completion of an option of `true` or `false`, such as `AbleToHunt`, or of an enchantment, completions on that row offering only the values, so that accepting one wrote `true` with no option before it. The same after undoing the completion of `@param` or `@extend` in a metaskill's comment
- A name in a placeholder, such as `<caster.stat.ZPOWER>` or `<mythicitem.ZSword.lore>`, links to its node whatever the order in which the files are read. Before, it had no Go to Definition and no place in the node graph when its file was read before the one that defines the stat or the item, or when the item was further down the same file, until its file was read again. An unfinished placeholder such as `<mythicitem.ZSword>` links to nothing, and neither does one misspelled right after such a name, such as `<mythicitem.ZSword.lroe>`
- A node whose name is in quotes, such as `"SkeletonKing":`, not being read: names that link to it had a `missing-node` entry, and its rows counted as those of the node above it
- A node whose key has a namespace, such as `mythicenchants:foo:` or `minecraft:binding_curse:`, taking the namespace as its name, and not being read at all with the key in quotes. Its name is now what comes after the namespace, `foo` or `binding_curse`
- A node whose name has a space, such as `Skeleton King:`, not being read. It is now, with its whole name, in quotes or not, and an option that holds one name, or names separated by commas, names it whole, as in `Mount: Skeleton King` or `Template: Skeleton King, Zed`: Go to Definition, the node graph, completions and the `missing-node` Check follow. Before, `Mount: Skeleton King` named `Skeleton`. Where MythicMobs ends a name at the space, as after `skill:` or in `Drops` and `Equipment`, MythicScribe still does, and its completions leave such names out
- A placeholder with a segment such as `constructor`, as in `<constructor.x>`, stopping the scan of the workspace with an error, so that no file had its nodes and links
- A placeholder that a longer one goes on from, listed after it in the data, not being offered as finished: after `<item.`, completions offered `level` only with a `.` after it, as `item.level.description` comes before `item.level`, and no meta keywords followed `<item.level.`. The order no longer matters, in a Custom Dataset either
- A reagent, archetype, enchantment or other name that its plugin finds whatever its capital letters links to its node in any case: with `rage` in a reagent file, `modifyresource{resource=RAGE}` has Go to Definition and its place in the node graph, and no `missing-node` entry. The exact name still counts for mobs, items, metaskills, droptables, stats and the other kinds whose plugin needs it. A Custom Dataset's file type says so with `"namesIgnoreCase": true`
- A Custom Dataset at a Windows path, such as `C:/datasets/mine.json` or `C:\datasets\mine.json`, in `MythicScribe.customDatasets` or in a bundle, not loading: the path was read as a URL. A `File` entry is now a `file://` URI or an absolute path, on every system
- `Add Custom Dataset` at one scope copying the Custom Datasets of the other into it: adding one to the user settings while the workspace had a list of its own wrote the workspace's entries into the user settings. It now adds to the entries of the scope you pick
- A comment tag such as `# @randomspawn: A, B` or `# @augments: A` is highlighted like `# @mob: A`, whatever its word, where it opens the comment. Before, only `@metaskill`, `@mob`, `@item`, `@dataset` and `@stat` were. `# mail me@example.com` stays plain
- The number before an AI goal or AI target, such as `- 1 meleeattack`, is read as its priority, and the word after it as its name, which the hover shows with or without braces. Before, the number was taken for the name
- A list in the value of an attribute that holds no mechanic lines, such as `blockType{types=[ - STONE ]}`, is no longer read as mechanic lines
- Turning a plugin on or off in `MythicScribe.enabledPlugins` loads the datasets again at once, and reads the files again. Before, the change was used only after a restart
- `Reload Datasets`, with no folder open, failing with "Unable to write to Workspace Settings" when a dataset had a plugin that `MythicScribe.enabledPlugins` did not list yet, and again at each later load. The plugin is now added to the user settings; with a folder open it is still added to the workspace settings
- `Add Custom Dataset`, `Remove Custom Dataset` and `Create Bundle Dataset`, with no folder open, offering the `Workspace` scope, where adding a dataset failed with "Unable to write to Workspace Settings" (a new custom dataset was saved but not added or opened), and `Create Bundle Dataset` saved an empty bundle. With no folder open they now ask for no scope and use the user settings; with a folder open they still offer both
- delay decorations moving around when a newline was added at the end of the delay itself
- Issue when formatting certain list syntaxes such as
```yaml
  AugmentationSlots:
    - Type: WEAPON_GEM
      Amount: 0to1
      MaxAmount: 3
```
- Some nodes (Metaskills, Mobs etc.) not being correctly removed once the backing configuration was removed/renamed and remaining available 
  - For instance, if you wrote and then deleted a metaskill, its name would still pop up inside of completions until the extension was restarted 
- Targeters (`@`) and triggers (`~`) being suggested after a condition on a mechanic line
- Attribute completions failing on a mechanic with no key above it
- A Custom Dataset Enum with the name of an existing Enum not adding its values to it
- The `Reload Datasets` command failing, and the `Reload Datasets Now` button of the dataset update message doing nothing
- The `Check Changelogs` link of the update message pointing to a page that does not exist
- Hover, value completions and new-line completions not working inside the entries of a list, such as the `Bonuses` of an equipment set, also on the line of the dash
- No completions on a new line below a key whose name comes from a list of names, such as an attribute in an item's `Attributes`
- On a new line at the indent of a section that already has options, such as a mob's `LevelModifiers`, completions offering more options of that section, and those of the mob only at the start of the line. They now follow the indent of the line. After a list whose dashes are at the indent of its key, both a new `-` and the options beside the key are offered; between two of its dashes, only the `-`. The options beside a key are also offered after rows such as `minecraft:stone: 1`, after a key with its value on its own line, such as `Skills: []`, and after an empty section or list of a plugin that is turned off
- Completions on a new line writing an option, a `-` or a key at an indent that breaks the file: deeper than the rows above it, at the editor's indent where the rows of the section have another, or beside the key of a list whose dashes are deeper. They now go in the column of the rows that are there, and a line deeper than those offers nothing. On an empty line between two rows, also one with no spaces, they offer what goes in the column of the row below it
- Completions being offered after a `#` in the first column of a line
- The variables offered below a mob's `Variables` coming from the file open in the editor instead of the one being asked about
- The variables that a mob takes from its `Template` not being offered below its `Variables`, when any mob of the file, itself included, already had a variable written there
- The variables offered below a mob's `Variables` coming from another file that defines a mob of the same name, and leaving out the changes not yet saved
- With two editors side by side, the one not in focus getting the completions and hovers of the other one's file type
- With two editors side by side, the colours of one file being drawn on the rows of the other, and an editor not in focus keeping old colours or having none
- A file whose path matches two file types getting the completions of both. Now the type whose folder or file name comes first after the MythicMobs folder counts, so `MythicMobs/Skills/Mobs/x.yml` is a metaskill file. Of two types that match at the same place, the one that matches more of the path counts, also with your own patterns in `MythicScribe.fileRegex`
- A pattern in `fileRegex` that is no regex, such as `Mobs(`, stopping completions, hovers and the rest in every file. A message now names it, and its file type keeps the folder and the files it has by default
- Changes to the `fileRegex`, `fileParsingPolicy`, `colorProviderOptions`, `nodeGraph` and `decorationOptions` settings needing a restart
- A change to the `colorProviderOptions` setting taking the colours off every open file until its next edit. They now come back at once, in their new look
- Turning `enableShortcuts` or `enableEmptyBracketsAutomaticRemoval` on or off taking effect only after switching files
- No hover on targeters (`@`), triggers (`~`) and inline conditions (`?`) on the lines of `Conditions`, `AIGoalSelectors`, `AITargetSelectors` and `ConsumeEffects`
- No hover on an attribute written after a space after `;`, as `b` in `health{a=1; b=2}`, under `Conditions`
- Go to Definition and hover finding nothing on many names the node graph knows, such as a mob's `Mount`, a spell's `ChildSpells`, the block and furniture options that name items, and `# @mob:` comments. They now read the text on screen, also when it is not saved
- `# @model: x` and `# @iteration: x` comments being read as naming a mob and an item
- Go to Definition on `recast Name` in a condition jumping as if it were `cast Name`
- An `Unresolved reagent` warning on a reagent that MythicRPG knows, such as `modifyresource{resource=HEALTH}`
- With two files that define the same name, renaming it in one making the name unknown, though the other file still defines it
- A file that could not be read at startup, such as one that a server locks, being left out until it changed or VS Code restarted: it is tried again
- The files of a folder added to an open workspace not being read until a restart, unless they changed
- Saving a file with `skill{s=Bar}` failing, and sound buttons missing, until all files were scanned
- The node graph staying empty until a Refresh when it was opened before any YAML file. It now says that the files are being read, and shows their nodes once they are
- In VS Code for the Web, importing a graph file into the node graph doing nothing
- The node graph going to the wrong line for a `# @mob:` comment or a stat's `ParentStats` in a node that is not the first of its file
- The warning about a template, or a random spawn's type, named twice being on the wrong line in a node that is not the first of its file
- The warnings, marks and CodeLenses of a file staying after it was deleted or renamed, or after the datasets were reloaded
- The variables of a mob not being offered to the mobs that take it as a template, when `Variables` was its last key and another node followed it
- Two items that are templates of each other breaking the lists of furniture and custom blocks
- A Custom Dataset Enum file that cannot be read stopping the completions of that Enum forever. The error is now logged, and the Enum keeps the values it could read
- Attribute completions failing when a custom dataset has an attribute with no names
- Typing and formatting slowing down by seconds in a file with a long run of blank rows or spaces, or a long word after `@` in a comment
- Completions after a placeholder with two meta keywords that take arguments, such as `<caster.var.x.indexof{value=a}.formatted.remove{value=b}.`, following the first one instead of the last
- A sound that a Custom Dataset adds to the `sound` Enum without its sound files stopping the reading of a file that plays it, so the names, links and marks of that file went missing. Such a sound now has no playback button
- Deleting a line break leaving the marks below it, such as delays and sound playback buttons, on the wrong rows
- Deleting or renaming a folder leaving the Nodes of its files, with their warnings, marks and CodeLenses. Now they are forgotten, or moved to the new path
- A folder pasted into the workspace not being read until the next scan
- Renaming a file by changing only the case of its name counting its Nodes twice on Windows and macOS
- A `fileParsingPolicy.parallelParsingLimit` that is no whole number, such as `1.5`, stopping the scan of the workspace. It is now rounded down, and the setting takes whole numbers
- Adding or removing a Custom dataset losing the mechanics that metaskills define with `@mechanic`. The files are no longer scanned again: what is known of them is read again with the new datasets
- The schema of `MythicScribe.customDatasets` asking for `path`, where MythicScribe reads `pathOrUrl`: the entries that the commands write got a "Missing property" warning, and one written from the schema was left out. The schema now names `pathOrUrl`, and `elementType` is optional
- A bundle made by `Create Bundle Dataset` not finding the files it lists: it wrote their paths as `mine.json`, or `..\other\mine.json` on Windows, which were not read as relative to the bundle. It now writes `./mine.json` and `../other/mine.json`
- A link in the description of a mechanic, an attribute or an option, from a Custom Dataset or from a metaskill's `@mechanic` comment, being able to run an editor command from the hover. The hovers no longer trust that text; web links in it still open
- The scan of the workspace, and the reading again of every file when the datasets change, knowing a metaskill with a `@mechanic` comment as a mechanic only in the files read after its own. A line such as `- skill:Runner{run=NoSuchSkill}` in the same file, or in one read before it, was read as a plain `skill`, so an attribute that names a metaskill had no `missing-node` entry, until its file was read again
- Adding, changing or removing the `@mechanic` comment of a metaskill in the editor, or deleting its file, leaving the lines that call it as they were read before. A line such as `- skill:Runner{run=NoSuchSkill}` in another file kept the attributes of the old mechanic until its file was read again, and one in the same file was read with the old mechanic, or as a plain `skill` on the file's first read. Those lines are now read again at once
- Editing a file that defines a node of the same name as another file, such as a metaskill, or a metaskill with a `@mechanic` comment, defined in two files, making the other file's node the one that Go to Definition lists first, that warnings follow and that lines calling the mechanic are read with, even when the edit left that node as it was. The file that defined it first now stays first
- Opening AuraFX adding `#?` to the end of its URL
- The formatter changing what a file says, so that the server read it wrong or could not load it. For instance, with `- 'message{m="Wave #1 starts"} @self'` or `- message{m=:[} @self` in a list, the entry below it moved out of the list. When the formatted file would not say the same, or the server cannot load the file as it is, the formatter now leaves it alone, and the log names the row
- The formatter deleting what is below a key with a `?` and no `:`, such as the `x` below `? b` and a comment. It now leaves such a file alone, and the log names the row
- The formatter showing an error message for a key written twice in a section, or for a list in `[ ]` whose rows are level with its key, which the server accepts
- The formatter laying out only half of a file with a key written twice in a section, or with a list in `[ ]` whose rows are level with its key
- The formatter moving comments to a column that no key or entry has, or next to a key of another section, and writing `__MYTHICSCRIBE_COMMENT__` or `__MYTHICSCRIBE_INLINECOMMENT__` in place of some. A comment on its own row now lines up with the next row of its section, or with the row above it after the last one; one in the first column stays there
- The formatter moving the opening quote of a text over several rows inside `[ ]`: it is now one indent deeper than its key, and the closing `]` level with the key
- The formatter dropping the `;` before a closing bracket only on the first mechanic line that had one, each time it ran
- The formatter using the indent of the active editor, not the one of the file that it formats
- The formatter joining an entry of an inline list to the row above it when the entry starts with `(`, as `- ( day || night )` in `conditions=[ ... ]`, or comes after a name alone, as the `- delay 5` after a `- remove`. Each entry now has its own row
- The formatter joining the cases of a `switch` mechanic to the row above them, as in `] case 2=[`. Each `case` now has its own row, and so does the `]` that ends its list
- The formatter adding blanks that nobody wrote to a list or a section in brackets on one row: `[a,b]` became `[ a, b ]`, and `{a: 1}` became `{ a: 1 }`. Both now stay as written
- The formatter ending the last row of a file inside a `|` or `>` text, which added a row break to the text
- The `setvariable` shortcut with no type letter, as in `c.foo=`, writing `type=integer`. It now writes `type=INTEGER`, as `c.i.foo=` does
- A suggested value with a `.` or a `:` in it being written after what was typed of it: with `stat.he` typed in a reagent's `MaxValue`, picking `stat.HEALTH` wrote `stat.stat.HEALTH`. It now takes the place of what was typed
- The values of a list or an attribute, such as the sounds of `sound{s=ambient.ca`, not being suggested after a `.` in them or between quotes, nor those of a tuple, such as a mob's `Disguise`, once one was begun
- The name of a mechanic, an aura component or a trigger with a prefix being written after what was typed of it: with `- effect:gey` typed, picking `effect:geyser` wrote `- effect:effect:geyser`, and with `- skill:Fire`, a metaskill with a `@mechanic` comment wrote `- skill:skill:FireStrike`. It now takes the place of what was typed, and after `- meta:` it leaves the `meta:`
- An entry that a `<#>` comments out in an inline skill, as in `skill{s=[ - message{m=a} <#> - oldthing{a=1} ]}`, being read as if it ran. It now has no entry in the Problems panel, no hover and no links, up to the next `-` or `<#>` outside braces and quotes, as in MythicMobs. The formatter now keeps the `<#>` on the row of its `-`, where it left it at the end of the row above. In a list of conditions `<#>` comments nothing out, so it is read as before
- The conditions of a group on a mechanic line, such as `?(day && night)` or `?~!(day || (night && raining))`, being read as mechanics: each had an `unknown-name` entry, and no hover or completions of its own. After `?(` and in the group, completions now offer the conditions, the brackets, the operators and the actions, as under `Conditions`
- The inline skill that a condition casts, as in `- day castinstead [ - damage{a=1} - skill:Foo ]`, not being read: no hovers, completions, links or problems in it. It is now an inline skill as in an attribute, after `cast`, `castinstead` and `orelsecast`, also in a group such as `?(day cast [ - damage{a=1} ])`. After the `[`, completions offer an inline metaskill, and the formatter gives each entry its own row
- The metaskill after a `cast` that MythicMobs drops, as the `Foo` of `- day && night cast Foo`, being linked and reported as missing: `day` is the only condition there, as the `dropped-text` on the `&&` says
- The hover of a mechanic, an attribute or an option with no wiki page, such as one of a Custom Dataset with `"link": ""` or a metaskill whose `@mechanic` comment has no `@link`, showing links that open nothing. Its heading and names are now plain text, and the line "Get More Information By Visiting Its Wiki Page" is left out
- A `cast` that is no action being read as one under a key of conditions, as in the text of `- day cast [ - message{m=I cast Fire} ]` or in `- day true cast Fire`, where the action is `true`: `Fire` was linked, and reported as missing
- The metaskill that a condition casts in a group or in an inline list, as the `Foo` of `?(day cast Foo)` or `conditions=[ - day cast Foo ]`, not being linked, nor reported when no file defines it
- The CodeLens "Create Metaskill Documentation" writing its comment into another file, when the editor of that one was active, as in a split view. It now always writes into the file of the metaskill

## [1.7.8]

### Fixed
- Issue with badly formatted values when playing a non-complete sound mechanic via the NodeLens

## [1.7.7]

### Added
- Decorations for delay mechanics inside of metaskills, showing the accumulated delay since the start of the metaskill itself. Can be enabled via the configuration `MythicScribe.decorationOptions.delayTracking`
- Decorations for sound mechanics, controlled via the `MythicScribe.decorationOptions.soundPlayback` configuration, show a prompt to play the sound on minecraftsounds.com

### Changed
- Slightly optimized the activation time when using the GitHub Dataset source

### Fixed
- Mythic Node View's "Go To Edge" feature returning wrong range when used against the edge of a template 

## [1.7.0]

### Added
- File Type support (with Nodes, Completions, Hovers and all the good stuff) for
  - Pins
  - Custom Placeholders
  - RandomSpawns
  - Equipment Sets
  - Archetypes
  - Reagents
  - Custom MythicRPG Menus
  - Achievements
- Placeholder completions
  - Placeholder Support for nodes, completions and hovers
  - Hover and Go To Definition support for Placeholder Segments that use a Mob/Item/Custom Placeholder/Stat Id (for instance, <caster.stat.example> or <placeholder.test>)
- External Tools support
  - [AuraFX](https://aurafx.vercel.app?source=MythicScribe) by [sleepsweetly](https://github.com/sleepsweetly)
  - [MinecraftSounds](https://minecraftsounds.com/) by [Morose](https://github.com/xmorose)
- Mob Variables Completions for the variables set on upstream Templates
- Mob Options, DropOptions and DisplayOptions Completions
- Furniture and Custom Block Completions and Hovers
- Background Images for Nodes in the Mythic Node Graph for easier discernment of node types
- New MythicScribe context menu on right click on a MythicScript file
- Added datasets for MC 1.21.5

#### Commands & Configs
- `MythicScribe.putSelectionInsideInlineMetaskill` command and context menu item to put the selected text inside of an inline metaskill
- `MythicScribe.colorProviderOptions` config to customize the behavior of the color provider

#### Test Features
- Diagnostics. You can enable them by using the `MythicScribe.diagnosticsPolicy.enabled` config

### Changed
- Displayed information regarding Formatter errors should now be more concise and meaningful
- File Completions now include completions for certain keys with arbitrary values (For example, the Furniture's States or a Mob's Trades)
- Adding a Custom Enum Dataset with the same name as another loaded Enum Dataset will now merge them
- File Completions added by disabled plugins will not be shown
- Hovers for Schema Elements will also specify the plugin adding that element

### Fixed
- Condition Actions having no syntax highlighting
- Mythic Node Graph's selected element having low opacity
- Comments at the bottom of the documents being wrongfully parsed by the formatter
- Formatter not working when comments were placed on the same line as a key
- Formatter not working when comments had specific indents in specific instances
- `MythicScribe.emptybracketautomaticremoval` config not being fetched correctly
- Issue with the Node handler that prevented some nodes whose value was used in some mechanic from being linked correctly
- Revamped Node Attribute Handling: it is now (slightly) faster and correctly registers some outgoing edges that, under some circumstances, were previously ignored
  - For instance: the mechanic `projectile{onStart=SkillB;onHit=SkillB;onEnd=SkillC}` used to not register `SkillB` as an outgoing edge

### Removed
- `MythicScribe.disableAcceptSuggestionOnEnter` configuration: It was only used to send a reminder if the option was found to be enabled, but since then I have discovered how to disable it for MythicScript files by default, so if someone has it enabled, they must have manually set it as such. Under these circumstances, this configuration has become redundant

## [1.6.0]

### Added
- Parsing of workspace files for Autocompletions, Hovers and Go to Definition for Metaskills, Mobs, Items and Stats!
  - "Go to Definition" feature when ctrl+clicking
  - Autocompletions in relevant attributes' values
  - Hover support
  - You can give markdown descriptions to the metaskills to be displayed in the hovers by putting comments
  - You can prevent a file from being parsed by writing `# mythicscribe-disable file-parsing` as the first line
- VSCode-Web Compatibility
- Color Picker for the relevant attributes and options.
- Basic support for completions and hovers for conditions inside of certain mechanic attributes, such as projectile's hitconditions
#### Mythic Node Graph
- You can now open a visualization of your configurations. To do so, while in a Mythic file, click the right mouse button and select "Mythic Node Graph". After that, you will be asked about the scope of the Graph and optional filters you can decide
- Can also be accessed via the `MythicScribe.showNodeGraph` command
- Once a Graph is open, you can
  - Search for a specific node by its name
  - Select a node to see each link is had
    - Inheritance (using Templates)
      - Red edges means the node is being inherited by the target ones
      - Green edges means the node is inheriting from the target ones
    - Usage (Summoning a mob, executing a skill, giving an item...)
      - Blue edges means the node is being called by the target ones
      - Yellow edges means the node is calling the target ones
  - Right click on a node to go to its definition
  - Right click on a node to "discover" it, if the scope you selected was not "All" and some of the nodes in the scope you selected references things outside of it. In that case, the nodes will be shown in gray
- You can set up some "Decorator" in the configuration via the use of comments to make a metaskill/mob/item/stat explicitly reference another one, if you are using vskill or other mechanics that may prevent the two from being successfully linked in the node view
```yaml
# @metaskill: Example_2, Example_3
# @mob: Mob_A
Example_1:
  Skills:
  - vskill{s=Example_<random.2to3>}
```
```yaml
Mob_A:
  Variables:
    # @item
    drop: MythicDirt

    # @mob
    minion: Mob_B

    # @metaskill
    attackskill: defaultattack
```

#### Configurations
- `MythicScribe.enabledPlugins` configuration to set enabled / disabled datasets based on the plugin implementing them
- Hovers and Completions for Droptables
  - `MythicScribe.fileRegex.Droptable` configuration to define a regex to recognize Droptable files
- Hover and Completions for Stat Files
  - `MythicScribe.fileRegex.Stat` configuration to define a regex to recognize Stat files
- "Bundle" Custom Datasets
  - A Bundle json can contain references to any number of other custom dataset types
  - When a Bundle is imported as a File and not as a Link, the path of other File-sourced datasets is interpreted as "relative" to the Bundle's location
#### Datasets
- `Remove Custom Dataset` command to remove a Custom Dataset without having to edit the settings file
- `Create Bundle Dataset` command to create a Bundle Dataset based on other Custom Datasets you have previously added
- `Load Datasets` command to reload all the datasets (custom and not) manually
- `Open Logs` command to open the Extension's logs. For debugging purposes

### Changed
- Overhauled the Formatter
- Refactor of how Mechanics/Enums and Subscriptions are handled
- Regexes for files can now be found in the `MythicScribe.fileRegex` configuration. Old configurations for this are deprecated and automatically migrated
- "Local File" value inside customDatasets configurations is now called "File". When the old value is detected, it is automatically migrated
- Formatter now removes whitespace from empty lines  
- Datasets: Now both Mechanics and Enums can be downloaded and cached from the Repository when using the GitHub dataset source.
- Slightly increased performances when operating on very big files

### Fixed
- Error with the formatter's indentation when the config file actual indentation is 1
- Syntax error when a list of attribute values is spread across multiple lines
- Error with text formatting where comments could still end up being formatted, with some of the text spilling over the commented line
- Error where completions would continue to be shown repeatedly when accepting completions on mechanic-like objects that do not have attributes
- Completions being activated even when after a comment in some cases
- Many errors with the GitHub dataset source option
- Some enums not displaying their aliases for their values, if they had any. Only applies to particle and equipslot
- Attributes' values completions not working when the attribute was on a different line from its mechanic


#### Metaskill Description Example
```yaml
# Hello World!
#
# How is it going?
#
# ## Attributes:
# ---
#
# This is a table btw
# | Column 1 | Column 2 |
# |----------|----------|
# | Value 1  | Value 2  |
# | Value 3  | Value 4  |
example_skill:
  Skills:
  - message{m="This is an example!"} @self
```

#### Example Bundle 1: Bundle.json
```json
[
    {
        "elementType": "Mechanic",
        "pathOrUrl": "./test.json"
    },
    {
        "elementType": "Enum",
        "pathOrUrl": "./testenum.json"
    },
    {
        "elementType": "Bundle",
        "source": "Link",
        "pathOrUrl": "https://raw.githubusercontent.com/Lxlp38/LxMythicUtilities/refs/heads/main/Datasets/LxMythicUtilities_DatasetBundle.json"
    }
]
```
> Bundle.json Example  
>
> You can specify a "File" Source to fetch dataset from a local json file.
>
> You can specify a "Link" source to fetch datasets from a link. The link must lead to a raw json object. 
>
> If the path starts with a `.`, it will be treated as a relative path, and will not require a source to be specified. For instance, "./test.json" and "./testenum.json" will be fetched from the same directory the bundle is in.
> 
> When a path is detected as being relative, its source will be considered to be the same to the bundle's. So, if the bundle is a local file, the relative path will be calculated from the bundle's location on the machine. If the bundle is a link, the relative path will be appended to the bundle's link directory
> 
>> Of course, you can add ".." and other/directories/toYourFile.json like you would do with any other relative path
>
> You can use the `Create Bundle Dataset` command to create a bundle dataset from other datasets you have imported  

#### Example Bundle 2: LxMythicUtilities_DatasetBundle.json
```json
[
    {
        "elementType": "Mechanic",
        "pathOrUrl": "./Mechanics/LxMythicUtilitiesMechanics.json"
    },
    {
        "elementType": "Enum",
        "pathOrUrl": "./Enums/LxMythicUtilities_Enum_TableMechanic_Mode.json"
    },
    {
        "elementType": "Enum",
        "pathOrUrl": "./Enums/LxMythicUtilities_Enum_UtilityChangeItemStack_Operation.json"
    },
    {
        "elementType": "Enum",
        "pathOrUrl": "./Enums/LxMythicUtilities_Enum_UtilityRelocationAlign_Mode.json"
    }
]
```
```
📦Datasets
 ┣ 📂Enums
 ┃ ┣ 📜LxMythicUtilities_Enum_TableMechanic_Mode.json
 ┃ ┣ 📜LxMythicUtilities_Enum_UtilityChangeItemStack_Operation.json
 ┃ ┗ 📜LxMythicUtilities_Enum_UtilityRelocationAlign_Mode.json
 ┣ 📂Mechanics
 ┃ ┗ 📜LxMythicUtilitiesMechanics.json
 ┗ 📜LxMythicUtilities_DatasetBundle.json
```
> This is the bundle that is being imported as a link from the Bundle.json Example
> 
> While it could use absolute paths just as well, it is using relative paths for its links
> 
> This means that it will work both if you import it like Bundle.json is doing, as a link, or if you clone the whole repository and import it as a local file, since the relative paths will resolve correctly in both cases 


## [1.5.0]

### Added
- MythicEntity Enum And Completions
- AITargets Completions and Hovers
- AIGoals Completions and Hovers
- Lambda Enum Datasets: by specifying a comma (`,`) separated list of values for an attribute's enum, an enum will be registered when the attribute is loaded and autocompletions will suggest those values
- Added Enums to Custom Datasets: new Enum files can be registered to use for your other Custom Datasets.
  - The "Lambda Enum Datasets" feature already allows you to put arbitrary values as the attribute's enum in order to create a quick dataset, but with Custom Enum Datasets you can also add descriptions to the values, while also being able to reference the same Enum Dataset from multiple attributes if need be

### Changed
- Refactor of how Enums are handled in order to allow for a dynamic addition
- Changed VSCode compatible version from 1.94 to 1.93 to allow compatibility with Cursor

### Fixed
- Hovers and attribute completions not showing up (or showing up incorrectly in some instances) for attributes that are not on the same line as the mechanic/targeter/condition they reference
- Targeters can now autocomplete and show hovers when used as the value of an attribute


## [1.4.0]

### Added
- "Format Document" Feature.
  - Should be good to use, but let me know if it behaves wrongly
  - Will also change document indentation based on the `editor.tabSize` config
- Item Triggers
- Enhanced Autocompletion for Item triggers:
  - Furniture triggers only will be displayed when inside FurnitureSkills
  - Block triggers only will be displayed when inside CustomBlockSkills
- Multiple datasets and associated autocompletions for mechanic attributes

### Fixed
- Attribute values completions not working on invocation 
- MechanicLine completions popping up after a comment. For now this has been patched by detecting the presence of the "#" or the "<#" characters on the same line before the cursor position 
- Skill mechanics written in the skill:MetaSkill syntax now get autocompletions
- Autocompletions for list completions showing elements already put in the line (for instance, suggesting to put another mechanic on a line that already has one)


## [1.3.0]

### Added
- Custom Datasets (Experimental!) Feature: you can specify a file on your system or an url online as a new dataset for mechanics/conditions/targeters/triggers. This means that:
  - As an user: you can add your custom metaskill as a new mechanic (skill:yourCustomMetaSkill) and put the skill parameters as attributes in order to get your metaskill to autocomplete
  - As a plugin developer: you can make datasets for your mythicmobs extension and make your users use it (or, well, another choice would be to make a pull request and put the dataset directly on the MythicScribe repo)
- New datasets can be added either
  - Via the config `MythicScribe.customDatasets`
  - Via the command `MythicScribe.addCustomDataset`
- Syntax Highlighting for Template
- "Plugin" section to Mechanics/Targeters/Conditions/Triggers' Hovers, to specify from which plugin they are from

### Fixed
#### Syntax Highlighting 
- Unquoted strings not being recognized once a . or a space is used inside of them
- Closing placeholders (like `</red>`) not being recognized

### Changed
- Changed how mechanics/conditions/triggers/targeters datasets are stored and handled
- Changed some URI related stuff as a first step towards web compatibility

### Removed
- Check on startup for every mythicscript file (It was just an aesthetic feature, as file are checked again once they are opened)
- Theme enforcing


## [1.2.1]

### Fixed
- Yaml files not having autocompletions and hovers when the mythicscript syntax was disabled

### Removed
- Removed <> from auto-closing pairs and highlighted brackets


## [1.2.0]

### Added
- Lots of completions for file-specific fields
- Added a default value of "false" for editor.acceptSuggestionOnEnter for MythicScript 

### Changed
#### Datasets
- Changed dataset source from Spigot to Paper
- Changed supported Minecraft version (and added check to make sure the selected one is not invalid)
  - Removed 1.20.1
  - Removed 1.20.2
  - Added 1.20.5
  - Added 1.20.6
#### Syntax
- Writing < now automatically writes <>
- You can press < while having an area of text selected to surround it with <>
- You can press ( while having an area of text selected to surround it with ()
#### Others
- Refactor of how file-specific autocompletions are generated
- Now mechanics/conditions/targeters/triggers and attributes' names are no longer only in lowercase
- Minor refactor for how mechanics/conditions/targeters/triggers/attributes are fetched from the datasets
- Minor refactor for how attribute inheritance is handled

### Fixed
- Syntax Highlighting: yaml keys being wrongly recognized if using a : inside an attribute
- Syntax Highlighting: placeholders are now detected more effectively when inside attribute values
- Some triggers that needed specific casing to work now being autocompleted correctly by virtue of all mechanics/conditions/targeters/triggers now being completed with the original casing
- Local datasets not being loaded if an error occurred while fetching github datasets


## [1.1.0]

### Added
- Autocompletions on invocations for file enums (For instance, now an Item File's Id will complete as a list of materials also when pressing ctrl + space)
- DamageCause completion for DamageModifiers
- Config to set which datasets to use, based on minecraft version (apply to spigot ones and sounds)
  - `MythicScribe.minecraftVersion` is the config
- Datasets for minecraft versions
  - latest
  - 1.19.4
  - 1.20.1
  - 1.20.2
  - 1.20.4
  - 1.21.1

### Changed
- Default setting for mythicscript language regarding editor.tabSize (now 2) and editor.insertSpaces (now true)

### Fixed
- Curly brackets auto-closing too late inside attribute values

## [1.0.1]

### Fixed
- Error with nameids matching that made onTimer and onSignal become nameids
- Error with syntax highlighting for comments
- Error with hovers providing the wrong information on certain occasions


## [1.0.0]

### Added
- MythicScript file types and syntax highlighting
  - `MythicScribe.enableMythicScriptSyntax` config to determine whether the extension should automatically convert the document types from yaml to MythicScript if it's recognized as a MythicMobs file. This does not change the file or its extension in any way, while also enabling mythic-specific syntax highlighting

- Mob file support for completions and hovers
- Item file support for completions and hovers
  - `MythicScribe.regexForItemFile`: Determines which files are recognized as Items files based on a custom regex


## [0.3.0]

### Added
- `MythicScribe.attributeAliasUsedInCompletions` config, to set which attribute alias to use for completions. Defaults to `main`
- `true`/`false` snippet for Boolean attributes and Metaskill Boolean Fields
- A LOT of snippet completions for attributes whose value must be an element from an enum. As of now the support is only partial, and it will be added gradually over time.
- New datasets for completions:
  - audiences
  - equipslot
  - particles
  - statmodifiers
  - spigot attributes
  - spigot attributes operations
  - barcolor
  - barstyle
  - blockface
  - damagecause
  - dragonbattlerespawnphase
  - dye
  - enderdragonphase
  - entitytype
  - gamemode
  - material
  - potioneffecttype
  - spawnreason
  - worldenviroment
  - sounds

## Fixed
- triggers, targeters and inline conditions completions behaving inconsistently once invoked
- conditions completions inserting an extra space before the condition name if triggered by inputting "-" manually


## [0.2.0]

### Added
- Triggers support

### Changed
- Updated the way the mechanics/targeters/conditions are fetched from the dataset
- Condition Actions suggestions have been improved
- Default regexes for file specific features now check for the presence of a / or \ before and after the directory name

### Fixed
- Small issue with the shortcuts regex
- GitHub dataset not being correctly loaded for hover information


## [0.1.1]

### Fixed
- mechanic completions showing alongside mechanic line completions (@, ?)
- "automatic brackets removal" now has a 0.5 seconds cooldown, as to not stop undo operations

### Changed
- changed how subscriptions (completions, hovers, text listeners etc.) are registered: now they are dynamic, being unloaded when a document is not valid (not a mythicmob one) and loaded when it is. This should improve performance and allow notifications to be shown at better timings


## [0.1.0]

### Added
- added functionality to automatically download new datasets from github. Can be configured via `MythicScribe.datasetSource`
- added ModelEngine dataset
- added Shortcuts functionality
- added [scope].[type].[name]= shortcut for setvariable
  - scope can be
    - c for caster
    - t for target
    - w for world
    - g for global
    - s for skill
  - type can be
    - i for Integer (if no .[type] is used, this is the default)
    - f for Float
    - d for Double
    - s for String
  - name is the name of the variable
  - `MythicScribe.enableShortcuts` to enable or disable this feature
- `MythicScribe.enableFileSpecificSuggestions` config to determine if file specific suggestions (metaskill files, mob files) should be shown
- `MythicScribe.disableAcceptSuggestionOnEnter` config to set the reminder to disable `editor.acceptSuggestionOnEnter` should be shown

### Fixed
- Attribute autocompletions no longer stop default autocompletions from showing up when called
- Mechanic autocompletions do pop up once default autocompletions are called after a `-` symbol
- Some keys that should have allowed for mechanic completions and hovers (FurnitureSkills and the likes) now do, in fact, allow for mechanic completions and hovers
- MechanicLine autocompletions (@, ~) popping up inside attributes when pressing space
- Mechanics with a colon (:) inside the name not being recognized
- Non-inheritable attributes being shown in attribute completions


## [0.0.2]

### Added
- Autocompletion for mechanic line components (@, ?, ~)
- Support for inline metaskills
  - By writing `=[` a new completion will be displayed, allowing you to write down the syntax for inline metaskills
- By writing a `;` after either another `;` or a `{` now deletes the newly added character and brings up attribute suggestions
- Moving the cursor to the right of empty curly brackets `{}` now deletes the brackets and puts a space. Enabled by default, can be configured in `MythicScribe.enableEmptyBracketsAutomaticRemoval` 
  - `  - mechanic{}` --> `  - mechanic `
- added `regexForMythicmobsFile` config, which allows you to define a custom regex to determine which files are MythicMobs ones based on their path matching the regex
- added `regexForMetaskillFile` config, which allows you to define a custom regex to determine which files are Metaskill files based on their path matching the regex
- hover support for Metaskill components

### Fixed
- Inline Conditions showing their completions alongside mechanics


## [0.0.1]
- Initial Release

### Added
- Hover and Completions support for
  - Mechanics
  - Conditions
  - Targeters
  - Inline Conditions
  - Attributes
- Completions for Composite Conditions