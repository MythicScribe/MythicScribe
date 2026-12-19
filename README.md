<div align="center"><img src="./assets/icon.png" height=120></div>
<div align="center"><h1>MythicScribe</h1></div>

<div align="center">
    <a href="https://github.com/MythicScribe/MythicScribe/releases">
      <img alt="GitHub Release" src="https://img.shields.io/github/v/release/MythicScribe/MythicScribe">
    </a>
    <a href="https://github.com/MythicScribe/MythicScribe/blob/master/LICENSE.txt">
      <img alt="GitHub License" src="https://img.shields.io/github/license/MythicScribe/MythicScribe">
    </a>
</div>

<div align="center">
    <a href="https://marketplace.visualstudio.com/items?itemName=Lxlp.mythicscribe">
      <img alt="Visual Studio Marketplace" src="https://vsmarketplacebadges.dev/version-short/Lxlp.mythicscribe.png">
    </a>
    <a href="https://discord.gg/UgcPG5ADDe">
        <img src="https://discordapp.com/api/guilds/1303771917022658591/widget.png?style=shield" alt="Discord Link"/>
    </a>
</div>

<div align="center">
A Visual Studio Code extension that connects your MythicMobs configurations with its documentation.
</div>
<div align="center">
It provides hover text with information about the pointed object and offers autocompletions for some of its syntax
</div>

- [Features](#features)
  - [Syntax Highlighting](#syntax-highlighting)
  - [Autocompletions](#autocompletions)
  - [Hover Information](#hover-information)
  - [Formatter](#formatter)
  - [File Parser](#file-parser)
    - [Go To Definition](#go-to-definition)
    - [Created Skill/Mobs/Items/Stats Autocompletions](#created-skillmobsitemsstats-autocompletions)
  - [Config Visualization](#config-visualization)
- [Checks](#checks)
- [Custom Datasets](#custom-datasets)
- [Known Issues](#known-issues)
- [Dev Builds](#dev-builds)
- [Credits and Acknowledgements](#credits-and-acknowledgements)


# Features

## Syntax Highlighting
![Syntax Highlighting Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/syntax-highlighting-demo.png)

## Autocompletions
![Autocompletion Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/autocompletion-demo.gif)
![Autocompletion Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/autocompletion2-demo.gif)
![Color Picker](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/ColorPicker-demo.gif)

## Hover Information
![Hover Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/hover-demo.gif)

## Formatter
![Formatter Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/formatter-demo.gif)

## File Parser
### Go To Definition
![Go To Definition](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/GoToDefinition-demo.gif)
### Created Skill/Mobs/Items/Stats Autocompletions
![Node Autocompletions](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/NodeAutocompletion-demo.gif)

## Config Visualization
![Node Graph](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/NodeGraph-demo.gif)
![Node Go To Definition](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/master/demos/NodeDefinition-demo.gif)


# Checks

MythicScribe can look for problems in your config files and show them in the Problems panel. Each kind of problem is a Check, and the `MythicScribe.checks` configuration gives each one a level: `off`, `information`, `warning` or `error`. Every Check is `off` by default.

```json
"MythicScribe.checks": {
  "duplicate-template": "warning",
  "duplicate-entry": "warning",
  "duplicate-key": "warning",
  "missing-node": "error",
  "name-case": "information",
  "unknown-name": "warning",
  "disabled-plugin-name": "information"
}
```

| Check | What it reports |
| --- | --- |
| `duplicate-template` | A template given twice in one config |
| `duplicate-entry` | The same name twice in a list that must be unique, such as a stat's `TriggerStats` |
| `duplicate-key` | A key written twice in the same section, such as two `Options` in one mob, or two mobs of one name in a file |
| `missing-node` | A name of a mob, item, metaskill, template or the like that no file defines |
| `name-case` | A name written with other capital letters than where it is defined, of a kind whose plugin ignores them, such as a reagent |
| `unknown-name` | A name on a mechanic line that no dataset knows: a mechanic, `@targeter`, `~trigger`, condition (also after a `?`), AI goal, AI target, consume effect or aura component, also in lists such as `conditions=[ - ... ]` and an inline skill's `[ - ... ]` |
| `disabled-plugin-name` | A name on a mechanic line that only plugins turned off in `MythicScribe.enabledPlugins` know, such as `model` with ModelEngine off. It is never an `unknown-name` |

Each entry of the Problems panel has its Check as its code. A change of the levels shows at once.

`name-case` suggests the spelling of the file that defines the name: "Reagent `RAGE` is written `rage` where it is defined". `information` is a good level for it, since the name works: the plugin finds these kinds by their name whatever its capital letters, so such a name links to its Node and is never a `missing-node`. With one spelling everywhere, a search for the name finds every use. A name that some file defines just as written has no entry. The name of a mob, item, metaskill, droptable or stat must match exactly, so there another spelling is a `missing-node`.

`unknown-name` suggests the known name of the same kind that is one or two letters away, if only one is: "Unknown mechanic `damge`. Did you mean `damage`?". `warning` is a good level for it, since MythicMobs rejects an unknown mechanic. A word with a placeholder (`<...>`) in it is not checked. When the name is right, as for a plugin that the datasets do not cover, add a [Custom Dataset](#custom-datasets) that has it, set the Check to `"off"`, or write the comment below above the line. A new Custom Dataset takes the warning away at once.

`disabled-plugin-name` names the disabled plugins that know the name: "`model` is a mechanic of ModelEngine, which is disabled in `MythicScribe.enabledPlugins`.". `information` is a good level for it, since you chose to disable the plugin. Turning the plugin on or off in `MythicScribe.enabledPlugins` loads the datasets again, and the entry comes or goes.

A comment on its own row silences Checks on the line below it: on the next row that is not a comment, and on every row of a mechanic line that spans several. Name the Checks after it, separated by commas or blanks; with no name, it silences every Check.

```yaml
Skills:
# mythicscribe-disable-next-line missing-node
- skill{s=SkillOfAnotherServer} @self
```

After `# mythicscribe-disable-next-line `, completions offer the names of the Checks. The quick fix "Disable `<check>` for this line" of each entry of the Problems panel writes the comment above the line, or adds the Check to the comment that is there. A Finding on a comment row, such as `# @mob: Name`, has no such fix: no comment silences a comment row.

# Custom Datasets

You can add your own mechanics, conditions, targeters, triggers, AI goals, AI targets, consume effects, aura components, mechanics of a type of your own, enums, schemas, file types, composed enums, placeholders, meta keywords and wiki sources. A custom dataset is a JSON file, on your system or online, in the format of MythicScribe's own data: each dataset in the section of its kind, by its name.

The `Add Custom Dataset` command adds a file, a URL, an entry of the Dataset catalog, or a new custom dataset that it starts for you: a `.mythicdatasets.json` file with one example mechanic, which it opens. You can also list the files in the `MythicScribe.customDatasets` configuration.

The Dataset catalog, [MythicScribe/Dataset-Catalog](https://github.com/MythicScribe/Dataset-Catalog), lists custom datasets and bundles that others publish and host. `Add Custom Dataset` downloads it when you pick "From the Dataset catalog", never at startup, and shows each entry with its plugins, license and description; the one you pick is added as a link, which `Remove Custom Dataset` removes. Each entry is reviewed when it is added to the catalog, and its data can change afterwards. To list your own, open a pull request there.

```json
{
  "shape": 4,
  "datasets": {
    "objects": {
      "mechanic": {
        "MyPlugin": [
          {
            "class": "MyMechanic",
            "name": ["mymechanic", "mm"],
            "description": "What it does",
            "link": "https://example.com",
            "attributes": [
              { "name": ["amount", "a"], "type": "integer", "description": "How many", "default_value": "1" },
              { "name": ["block"], "type": "enum", "enum": "material", "description": "", "default_value": "" },
              { "name": ["mobs"], "type": "list", "of": "mob", "description": "", "default_value": "" },
              { "name": ["conditions"], "type": "list", "lines": "condition", "description": "", "default_value": "" },
              { "name": ["mode"], "type": "enum", "values": ["SET", "ADD"], "description": "", "default_value": "" },
              { "name": ["level"], "type": "integer", "values": [{ "from": 1, "to": 10, "step": 1 }], "description": "", "default_value": "" }
            ]
          }
        ]
      }
    },
    "enums": {
      "mymode": {
        "values": {
          "FIRST": { "description": "The first mode" },
          "SECOND": { "description": "The second mode", "versions": ["26.4", "26.3"] }
        }
      },
      "sound": { "values": { "my.custom.sound": { "description": "", "sounds": [] } } },
      "mywidget": { "parts": [{ "source": "nodes", "fileType": "mywidget" }] }
    },
    "schemas": {
      "mywidget": {
        "Mode": { "type": "enum", "enum": "mymode", "description": "What it starts in" },
        "Skills": { "type": "list", "lines": "mechanic", "triggers": ["Mob"], "description": "What it casts" }
      }
    },
    "fileTypes": {
      "mywidget": { "title": "Widget", "plugin": "MyPlugin", "folder": "Widgets", "schema": "mywidget", "nodes": true }
    },
    "placeholders": {
      "MyPlugin": {
        "caster.mystat": { "aliases": ["caster.ms"], "description": "What it returns", "returnType": "Integer" }
      }
    },
    "metaKeywords": [
      { "keyword": "twice", "originType": "INTEGER", "returnType": "INTEGER", "returnValue": "The value times two" }
    ]
  }
}
```

- `shape` is 4, the shape of MythicScribe's data. A file of another shape is left out, and the logs name it, its shape and the shape that is read.
- Every section is optional. `objects` holds lists of mechanics, by what they are (`mechanic`, `targeter`, `condition`, `trigger`, `aitarget`, `aigoal`, `consumeeffect`, `auracomponent`, or a type of `objectTypes`) and then by their plugin. `enums`, `schemas` and `fileTypes` hold theirs by name, `placeholders` by plugin, `metaKeywords`, `wikiSources` and `externalTools` are lists, and `specialCharacters` holds texts by their tags.
- A mechanic needs `name` and `class`, and each attribute needs `name`. An attribute's `type` is `boolean`, `string`, `integer`, `float`, `vector`, `rgb`, `enum`, `list`, `section`, `map` or `tuple`. `enum` and `of` hold the name of an enum, in lower case; `of` can also be a built-in type, such as `boolean`. `lines`, in place of `of`, says what each line of a list is, such as `mechanic` or `condition`. `values` lists the values instead, and can hold ranges, where `decimals` sets how many decimals each number is written with. `codeType`, the Java class, is optional: hovers show it in place of the type.
- An enum has `values`, `parts` or both. A value is in every Minecraft version, or in those of its `versions` alone. One that is not the same in each is a list: `"VALUE": [{ "versions": ["26.4"], "description": "What it is" }, { "versions": ["1.21.4"], "description": "What it was" }]`. Each sound is a value of `sound`. The values of `conditionaction` are the condition actions.
- The `parts` of an enum take its values from elsewhere, such as `{ "source": "nodes", "fileType": "mywidget" }` for the Nodes of a file type, `{ "source": "enum", "enum": "material" }` for the values of another enum, or `{ "source": "values", "values": ["A", "B"] }`. The enums `color` and `rgbcolor`, which open the colour picker, take none.
- A schema holds the options of a file type, or of a section, as MythicScribe's own schemas do. `"template": true` makes an option name the templates of the Node, and `"triggers"` the trigger types its mechanic lines run on, which the triggers that `implements` them offer.
- A file type says where its files are with `folder`, `file` or `identifiers`, and names its `schema`. With `"nodes": true` the top-level keys of its files are Nodes, which Links, Go to Definition, the Checks and the node graph know, `builtInNames` names the enum of the names that no file has to define, and with `"namesIgnoreCase": true` a name finds its Node whatever its capital letters, where the exact name counts without it. The files of a new kind of Node are read when the datasets load, without a restart. With its `plugin` turned off in `MythicScribe.enabledPlugins`, a file type gives its files no file type, built-in ones too: no schema and no Nodes.
- A meta keyword follows the placeholders whose `returnType` is its `originType`, or every one with `ALL`. The placeholders of a plugin turned off in `MythicScribe.enabledPlugins` are hidden, built-in ones too, so write the plugin as the setting does (`MythicMobs`).
- A wiki source is a site that publishes plugins' wikis: its `name`, and in `wikis` the base URLs of each plugin's wiki, each an `http` or `https` URL ending in `/`, the first being the one its links are written with, such as `{ "name": "Stellius", "wikis": { "MyPlugin": ["https://wiki.stellius.studio/myplugin/"] } }`. A link to a page under one of those bases opens on the site that `MythicScribe.wikiSource` chooses, `Stellius` or `MythicCraft`, if that site publishes the plugin's wiki.
- An external tool is a site made by others that helps write config files, which `Open External Tool` lists and opens: its `name`, its `author`, its `url`, an `http` or `https` URL, and a `description` of what it does, such as `{ "name": "My Tool", "author": "Me", "url": "https://mytool.example/", "description": "Draws my widgets" }`.
- An external tool's `hooks` offer to open it with a value of a config file. A hook has a `name` with no dot, `"form": "hover"` for a link in the hover of the value, or `"form": "mark"` for a CodeLens with the tool's `icon` beside it, whose `scope` is `"line"` for one on each row with a value, or `"node"` for one on the name of each Node with values, that opens the tool with all of them, a `title` that the link or the CodeLens shows, `shown`, whether it shows while `MythicScribe.toolHooks` does not name it (as `"My Tool.preview"`), and `match`, the values it is for: those of every attribute and option of an enum, `{ "enum": "sound" }`, or that are a text, `{ "text": true }`. Its `query` and `anchor` hold the parameters of the tool's URL, each the value, `{ "value": true }` (a list's elements one on each row), another attribute of the same mechanic line, `{ "attribute": "volume" }`, by any of its names, or else its default value (none for an option), a constant, `{ "constant": "lore" }`, or a text picked by the text kind of the value, `{ "byTextKind": { "chat": "chat_closed", "lore": "lore" }, "otherwise": "chat_closed" }`: `otherwise` is for a value with no kind, or of a kind that `byTextKind` does not name, and without it the parameter is left out then. In a `"node"` mark, `{i}` in a parameter's name is the number of the value, from 0: `"s{i}"` sends `s0`, `s1`, and so on. A tool's `icon` is a small PNG or SVG written as a `data:` URI, never a link to an image. An attribute or an option is a text with `"text": true`, and `"textKind"` says where a player reads it, such as `"chat"` or `"lore"` (the kinds are `TextKind` in [the Dataset shape](json-schemas/datasets-v4.shape.json)); a kind that MythicScribe does not know is kept as written. The value is sent with each special character turned back into the character it stands for, such as `<&co>` into `:`.
- `specialCharacters` holds the special characters, each by its tag, a `<`, then no `<`, `>` or space, then a `>`, with the text it stands for, such as `{ "<&zz>": "z" }`. One of the tag of a built-in one replaces it, and a later Custom Dataset's wins.
- The sections `plugins` and `minecraftVersions` of MythicScribe's own data are left out, as a custom dataset cannot add to them, and so is a section of any other name. The logs say so, and the rest of the file loads.
- Each dataset has the fields of MythicScribe's own data. Write an empty value (`""`, `null`, `[]`) for a field you have nothing for, as the example mechanic of `Add Custom Dataset` does with `"description": null`, `"link": ""` and `"attributes": []`.
- Name a custom dataset `<name>.mythicdatasets.json`, and a bundle `<name>.mythicbundle.json`, and VS Code warns of mistakes as you write them: a missing field, a section that does not exist, or one that is left out. The warnings change nothing the extension loads: it reads what it can, and the logs say what it left out.

A custom dataset wins over a built-in one, and a dataset of a new name is added:

- A mechanic with the name of a built-in one replaces it.
- An enum with the name of a built-in one adds its values and its parts to it, such as more items for `item`, replacing the values they share. Each enum first takes its values for your Minecraft version, so a value with `versions` replaces the built-in one in those versions alone.
- A schema with the name of a built-in one, such as `mob`, merges into it by option: its options are offered beside the built-in ones, and one at the key of a built-in option replaces the whole option. An option at the key of a built-in option's alias is an option of its own, and the built-in option loses that alias.
- A file type at the key of a built-in one replaces the whole file type.
- So to change a built-in option or file type, copy every field of the built-in entry and change what you need: a field you leave out is gone.
- A placeholder with the name of a built-in one replaces it, whatever its plugin, and a built-in placeholder that has that name as an alias loses it. A meta keyword replaces the built-in one of its keyword.
- A wiki source with the name of a built-in one adds its plugins' wikis to it, and one of the same plugin replaces the built-in one.
- An external tool with the name of a built-in one replaces it.
- Among custom datasets, the later one wins: a value of an enum, a placeholder, a meta keyword or a plugin's wiki of a wiki source replaces the one of an earlier custom dataset, whatever their plugins. The order is that of `MythicScribe.customDatasets`, with a bundle's entries in its place.

`objectTypes` adds types of your own beside `mechanic`, `targeter` and the others, for an addon whose lines hold something else. Here the lines of a quest's `Objectives` hold objectives, and `$` starts a reward, as in `- kill{mob=SkeletonKing} $money{a=50}`:

```json
{
  "shape": 4,
  "datasets": {
    "objectTypes": {
      "objective": { "title": "objective", "followedBy": ["targeter", "condition", "reward"] },
      "reward": { "title": "reward", "signs": { "$": "Given when the objective is done" } }
    },
    "objects": {
      "objective": {
        "MyQuests": [
          {
            "class": "Kill",
            "name": ["kill"],
            "description": "Kill a mob",
            "link": "",
            "attributes": [{ "name": ["mob", "m"], "type": "enum", "enum": "mob", "description": "", "default_value": "" }]
          }
        ]
      },
      "reward": {
        "MyQuests": [
          {
            "class": "Money",
            "name": ["money"],
            "description": "Gives money",
            "link": "",
            "attributes": [{ "name": ["amount", "a"], "type": "integer", "description": "", "default_value": "" }]
          }
        ]
      }
    },
    "schemas": {
      "quest": { "Objectives": { "type": "list", "lines": "objective", "description": "What to do" } }
    },
    "fileTypes": {
      "quest": { "title": "Quest", "plugin": "MyQuests", "folder": "Quests", "schema": "quest", "nodes": true }
    }
  }
}
```

- The name of a type is of lower-case letters and digits. `title` is what MythicScribe calls it, as in "Unknown reward `mony`"; without one, it is called by its name.
- `signs` are what starts one after the first word of a line, each with what it means, which completions show. A sign is made of one or more of `! $ * + ? @ ^ ~`, and the longest that fits counts. A sign of another type stays with that type: yours is left out, and the logs say so. A type without signs only comes first on a line, under a key whose `lines` name it.
- `followedBy` lists the types that can come after one on its line. A sign starts something only on the lines of a type that names its type there, so a new sign changes no line of a mechanic. Without `followedBy`, every sign is read on the lines of the type, but completions offer none.
- `"once": true` is for a type that a line has at most one of, as it has one targeter, and `"inValues": true` for one whose sign also works in the value of an attribute, as in `origin=@self`.
- Your type can also follow a mechanic, or any other type: `"objectTypes": { "mechanic": { "followedBy": ["reward"] } }` adds it to what can already. A built-in type can get more signs and followers this way, and keeps the rest of what it has.
- The mechanics of your types get completions, hovers, Links and the Checks as the built-in ones do, but a new sign and the name after it are not coloured: the colours of the editor know only MythicMobs' own signs.

A dataset that cannot be read, such as one enum, one file type or the mechanics of one plugin, is left out, and its error goes to the logs; the others of its file load. A custom dataset online, and each online file of a bundle, keeps the last copy that could be read whole: when the URL cannot be reached, or answers with an error, a broken file or a dataset that cannot be read, such as a mechanic without its names, that copy is used, and the logs say so. With no copy yet, the datasets that can be read are used. A copy that no window has used for 30 days is deleted.

In `MythicScribe.customDatasets`, an entry is `{ "source": "File", "pathOrUrl": "file:///C:/datasets/mine.mythicdatasets.json" }`, where an absolute path such as `C:/datasets/mine.mythicdatasets.json` or `/home/me/mine.mythicdatasets.json` works too, or `"source": "Link"` with a URL. A file that holds a list is read as a bundle, an object with `shape` as a custom dataset. A bundle lists entries as the configuration does, and a path in it that starts with `.` is relative to the bundle, such as `"./mine.mythicdatasets.json"`. The `Create Bundle Dataset` command writes a bundle of the entries you pick, and can put it in their place.

Files of the old format are still read, though nothing makes them any more: a file holds one dataset, a list of mechanics or an enum's values, bare or as `{ "version": 2, "data": ... }`, and its entry names its `elementType` (`Mechanic`, `Condition`, `Targeter`, `Trigger`, `AIGoal`, `AITarget`, `ConsumeEffect` or `Enum`), which `Create Bundle Dataset` keeps. In a file without `version`, an attribute takes its type from its Java class. Earlier versions of MythicScribe read neither files with a `version` nor files with a `shape`.


# Known Issues

* When using the formatter, yaml comments put in awkward places may be misplaced.


# Dev Builds

A dev build is the extension as it is on `master`, or on a pull request, before a release. Install it with `Extensions: Install from VSIX...`.
- The newest dev build is always [mythicscribe-dev.vsix](https://github.com/MythicScribe/MythicScribe/releases/download/dev/mythicscribe-dev.vsix), on the [Dev Build release](https://github.com/MythicScribe/MythicScribe/releases/tag/dev): the newest commit on `master` whose checks passed.
- Each commit on `master` and each pull request also has its build as an artifact of its [CI run](https://github.com/MythicScribe/MythicScribe/actions/workflows/ci.yml). Downloading an artifact needs a GitHub login; it comes zipped, with the .vsix inside, and expires after 90 days.

How dev builds are published: [docs/releasing.md](docs/releasing.md#dev-builds).


# Credits and Acknowledgements
- [@maecy](https://twitter.com/maecy_official?s=21&t=ZBZ5BDKcoa6LYFwgd690_A), for creating and providing this extension's ⭐awesome⭐ icon and the [Stellius Team](https://stellius.net/) in general for the collaboration!
- [Game-icons.net](https://game-icons.net/) for the awesome icons used in the Node View! All images are licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). In particular, the icons used have been made by
  - [Delapouite](https://delapouite.com/)
    - [mob](/assets/nodegraph/mob.png) ([source](https://game-icons.net/1x1/delapouite/spiked-dragon-head.html))
    - [placeholder](/assets/nodegraph/placeholder.png) ([source](https://game-icons.net/1x1/delapouite/price-tag.html))
    - [stat](/assets/nodegraph/stat.png) ([source](https://game-icons.net/1x1/delapouite/upgrade.html))
    - [pin](/assets/nodegraph/pin.png) ([source](https://game-icons.net/1x1/delapouite/pin.html))
    - [block](/assets/nodegraph/block.png) ([source](https://game-icons.net/1x1/delapouite/cube.html))
    - [achievement](/assets/nodegraph/achievement.png) ([source](https://game-icons.net/1x1/delapouite/round-star.html))
  - [Lorc](https://lorcblog.blogspot.com/)
    - [metaskill](/assets/nodegraph/metaskill.png) ([source](https://game-icons.net/1x1/lorc/scroll-unfurled.html))
    - [item](/assets/nodegraph/item.png) ([source](https://game-icons.net/1x1/lorc/sword-spade.html))
    - [droptable](/assets/nodegraph/droptable.png) ([source](https://game-icons.net/1x1/lorc/swap-bag.html))
    - [randomspawn](/assets/nodegraph/randomspawn.png) ([source](https://game-icons.net/1x1/lorc/rally-the-troops.html))
    - [equipmentset](/assets/nodegraph/equipmentset.png) ([source](https://game-icons.net/1x1/lorc/battle-gear.html))
    - [archetype](/assets/nodegraph/archetype.png) ([source](https://game-icons.net/1x1/lorc/strong.html))
    - [spell](/assets/nodegraph/spell.png) ([source](https://game-icons.net/1x1/lorc/magic-swirl.html))
    - [menu](/assets/nodegraph/menu.png) ([source](https://game-icons.net/1x1/delapouite/hamburger-menu.html))
  - Caro Asercion
    - [furniture](/assets/nodegraph/furniture.png) ([source](https://game-icons.net/1x1/caro-asercion/armchair.html))
    - [reagent](/assets/nodegraph/reagent.png) ([source](https://game-icons.net/1x1/caro-asercion/round-potion.html))
- [Fraunces](https://github.com/undercasetype/Fraunces), by the Fraunces Project Authors, for the headings of the Node Graph. It is licensed under the [SIL Open Font License 1.1](/assets/fonts/OFL.txt)
