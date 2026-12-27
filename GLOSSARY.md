# MythicScribe

MythicScribe is a VS Code extension that helps people write the config files of MythicMobs and its sister plugins.

## Language

**File type**:
The kind of config file a document is, such as mob or metaskill. A document has at most one, set by the first folder or file name after the MythicMobs folder nearest the file that matches a type; of the types that match there, the one that matches the most of the path has it (`Mobs/bosses` before `Mobs`), and of those that match as much, the first in the **Datasets**. A type whose plugin `MythicScribe.enabledPlugins` turns off still takes the files it matches, which then have none.
_Avoid_: document type, schema type

**Node**:
One named entry in a config file, such as a mob or a metaskill. Its kind is the **File type** of the file that defines it; some File types, such as the plugins' own config files, hold no Nodes. Two files can each define a Node with the same name. A namespace before the name in its key, as in `minecraft:riptide:`, is no part of the name; a blank in it is, as in `Skeleton King:`. Its **File type** says whether the plugin finds it by its exact name, as a mob, or whatever the capital letters, as a reagent: then names that differ only in those are the same name.
_Avoid_: entry, object

**Option**:
A key that a section of a config file can hold, such as `Health` in a mob, together with what can be written under it.
_Avoid_: setting, field

**Alias**:
Another name that the plugin reads as the same **Option**, placeholder or mechanic attribute, with the same meaning and the same values. An Alias of an **Option** sits in the same section as it, and a key of another shape or in another section is a different **Option**.
_Avoid_: synonym, alternate key

**Link**:
A place in a config file that names a **Node**, whether or not a file defines it.
_Avoid_: edge, reference

**Node graph**:
A view that draws **Nodes** and how they name each other, as a template or by a **Link**, from the Nodes of the files the user picks.
_Avoid_: node map, node view

**Family**:
A **Node** that no other Node of the **Node graph** names, such as a mob, with all the Nodes that it leads to by **Links**: the graph draws them together, under the name of the first, its head. A Node that several lead to is of the nearest Family; one that three or more Families lead to, and three or more Nodes name, heads a Family of its own. A template joins no Families.
_Avoid_: cluster, group, tree

**Finding**:
A problem that MythicScribe reports in a config file, such as a **Link** that names no **Node** or a template defined twice.
_Avoid_: diagnostic, problem, warning

**Check**:
A kind of **Finding** that MythicScribe looks for, such as a template defined twice. The user can turn each Check off as a whole.
_Avoid_: rule, lint, diagnostic code

**Mark**:
Something that MythicScribe shows at a row of a config file that is not in its text, such as the accumulated delay or a prompt to play a sound. Colours and **Findings** are not Marks.
_Avoid_: decoration, annotation, lens

**Mechanic line**:
One entry of a list such as `Skills` or `Conditions`, like `- damage{amount=1} @Self ~onTimer ?incombat`. It may span several rows. The key above it decides the **Object type** of its first word, and a sign, such as `@`, that of each word after it. Only the Schema of a **File type** says which keys hold Mechanic lines: a file with no File type has none.
_Avoid_: skill line

**Object type**:
What a name on a **Mechanic line** is, such as a mechanic, a targeter (`@`), a trigger (`~`) or a condition (`?` after a mechanic). The **Datasets** say which there are, which signs start one and which can follow which; a **Custom dataset** can add one.
_Avoid_: registry, mechanic type

**Lambda Mechanic**:
A mechanic that a metaskill defines itself, through an `@mechanic` tag in the comment that describes it, so that the extension treats it like a mechanic of a **Dataset**, with completions and hovers. MythicMobs itself only runs it as `skill:Name` or `meta:Name`, in any case. It lasts as long as the file that defines it.
_Avoid_: custom mechanic, comment mechanic

**Dataset**:
Data that the extension reads about the names that a plugin or Minecraft knows, such as the mechanics of one **Object type** or the values of an enum. A built-in one comes from MythicChecker; one in a **Custom dataset** comes from the user.
_Avoid_: data file

**Composed Enum**:
An enum whose values the extension gathers from the user's files and the other **Datasets**, such as the spells (the metaskills that are spells) or the items (the Mythic items and the materials). A **Dataset** says what goes into it; the values change as the files do.
_Avoid_: scripted enum, special enum

**Custom dataset**:
A file or URL that the user adds, which holds one or more **Datasets** in the **Dataset shape**. Where it and a built-in **Dataset** of the same kind and name both define something, such as a value of an enum or a mechanic, its own is used.
_Avoid_: user dataset, link (a **Link** is a place in a config file)

**Bundle**:
A **Custom dataset** that lists other **Custom datasets**, so that one file or URL adds them all. The files it lists are found from its own folder or URL.
_Avoid_: pack, collection

**Dataset catalog**:
The public list of **Custom datasets** and **Bundles** that others publish and host, which the extension offers to add. An entry is reviewed when it is added; its data can change afterwards.
_Avoid_: registry, marketplace, community datasets

**Dataset shape**:
The fields and types that each kind of built-in **Dataset** may have. MythicChecker decides it, and each shape has a number; a new shape gets a new **Published datasets** file.
_Avoid_: schema (a Schema is a kind of Dataset), contract

**Published datasets**:
The one file that holds every built-in **Dataset**, with the number of its **Dataset shape** and a build number, higher in each newer one. MythicChecker publishes it. A version of the extension reads one shape only, from its **Bundled copy** or its **Downloaded copy**.
_Avoid_: atlas, bundle (a kind of **Custom dataset**)

**Bundled copy**:
The **Published datasets** that ship inside the extension.
_Avoid_: local data

**Downloaded copy**:
The **Published datasets** that the extension downloaded after it was installed, kept until a newer one replaces it.
_Avoid_: EDCS, cloned storage, GitHub data

**Wiki source**:
A site that publishes the plugins' wiki pages, such as Stellius or MythicCraft's own wiki on GitLab. The user picks one, and every link the extension shows to a page of a plugin's wiki goes there, unless that site does not publish that plugin's wiki.
_Avoid_: wiki link (a **Link** is a place in a config file), wiki host, mirror

**External tool**:
A site made by someone else that helps write config files, such as one that shows how a text with MiniMessage tags looks. The extension offers to open it, and it can have **Tool hooks**. The **Datasets** say which there are; a **Custom dataset** can add one.
_Avoid_: tool, integration, plugin (a Plugin is MythicMobs or a sister plugin)

**Tool hook**:
A place where an **External tool** offers to open itself with a value of a config file, such as a text, as a **Mark** or as a link in a hover. It matches values by what they are, not by where they are written. The user can turn each one off.
_Avoid_: hook, integration

**Text kind**:
Where a player reads a text, that is the value of an attribute or an **Option** that the **Datasets** mark with `text`: in the chat, as a lore, as a title, and so on, written as its `textKind`. A text has one kind or none. A **Tool hook** can pick a parameter of its URL by it, such as the mode in which a site draws the text. MythicChecker reads the kinds from the code; which there are, the **Dataset shape** says.
_Avoid_: mode (a site's word for how it draws a text, which a **Tool hook** picks by the kind), type (what a value is: `string`, `list`)

**Special character**:
A tag such as `<&co>` that a text writes in place of a character that would break its line, such as `:`. The plugin reads it as that character.
_Avoid_: embedded placeholder (MythicChecker's embedded data is the wiki's data tags), escape, placeholder (a placeholder is filled in as the game runs)

**Built-in name**:
A name that a plugin or Minecraft already knows, so no **Node** has to define it. A Built-in name is a **Link** only while a file defines the **Node**.
_Avoid_: vanilla name, hardcoded name

**Shared name**:
A name that two enabled plugins both give to something of the same **Object type**, so a **Mechanic line** that uses it could mean either. A **Custom dataset** that uses the name makes it its own.
_Avoid_: collision, duplicate name

**Release**:
A version of the extension that every user gets, such as 1.8.0. Its patch number is below 1000.
_Avoid_: stable, stable release, production build

**Nightly**:
The extension as it was on `main` one night, published as a Marketplace pre-release for the users who ask for those. Its version is that of the last **Release** with the commit number as the patch, such as 1.8.1050.
_Avoid_: pre-release (the Marketplace's word for the channel), beta, preview

**Dev build**:
The extension as it is at one commit of `main` or on a pull request, which the user downloads from GitHub and installs by hand. The Marketplace never has it.
_Avoid_: nightly, snapshot, beta
