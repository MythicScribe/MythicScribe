<div align="center"><img src="./assets/icon.png" height=120></div>
<div align="center"><h1>MythicScribe</h1></div>

<div align="center">
    <a href="https://github.com/MythicScribe/MythicScribe/releases">
      <img alt="GitHub Release" src="https://img.shields.io/github/v/release/MythicScribe/MythicScribe">
    </a>
    <a href="https://github.com/MythicScribe/MythicScribe/blob/main/LICENSE.txt">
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
- [Documentation](#documentation)
- [Known Issues](#known-issues)
- [Nightlies](#nightlies)
- [Dev Builds](#dev-builds)
- [Credits and Acknowledgements](#credits-and-acknowledgements)


# Features

## Syntax Highlighting
![Syntax Highlighting Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/syntax-highlighting-demo.png)

## Autocompletions
![Autocompletion Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/autocompletion-demo.gif)
![Autocompletion Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/autocompletion2-demo.gif)
![Color Picker](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/ColorPicker-demo.gif)

## Hover Information
![Hover Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/hover-demo.gif)

## Formatter
![Formatter Demo](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/formatter-demo.gif)

## File Parser
### Go To Definition
![Go To Definition](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/GoToDefinition-demo.gif)
### Created Skill/Mobs/Items/Stats Autocompletions
![Node Autocompletions](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/NodeAutocompletion-demo.gif)

## Config Visualization
![Node Graph](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/NodeGraph-demo.gif)
![Node Go To Definition](https://raw.githubusercontent.com/MythicScribe/MythicScribe/refs/heads/main/demos/NodeDefinition-demo.gif)


# Documentation

MythicScribe's wiki explains what the README does not:

- [Checks](https://github.com/MythicScribe/MythicScribe/wiki/Checks): the problems MythicScribe can report in your config files, and how to set their levels or silence them.
- [Custom Datasets](https://github.com/MythicScribe/MythicScribe/wiki/Custom-Datasets): how to add your own mechanics, enums, file types and more, in the format of MythicScribe's own data.
- [Settings](https://github.com/MythicScribe/MythicScribe/wiki/Settings): every setting of MythicScribe, and what the Settings editor does not say of it.
- [Shortcuts](https://github.com/MythicScribe/MythicScribe/wiki/Shortcuts): short texts that turn into a whole mechanic as you type them.
- [Metaskill Documentation](https://github.com/MythicScribe/MythicScribe/wiki/Metaskill-Documentation): a comment above a metaskill that makes it a mechanic, with completions and a hover.


# Known Issues

* When using the formatter, yaml comments put in awkward places may be misplaced.


# Nightlies

A Nightly is the extension as it was on `main` one night, with what the next release will bring. The VS Code Marketplace has it as a pre-release, so you get Nightlies only if you ask for them, on MythicScribe's page in the Extensions view:
- To get them, pick `Install Pre-Release Version` in the menu of the `Install` button, or `Switch to Pre-Release Version` if MythicScribe is installed. VS Code then updates it to each new one.
- To go back to the last release, pick `Switch to Release Version`.

When Nightlies are published: [docs/releasing.md](docs/releasing.md#nightlies).


# Dev Builds

A dev build is the extension as it is on `main`, or on a pull request, before a release. Install it with `Extensions: Install from VSIX...`.
- The newest dev build is always [mythicscribe-dev.vsix](https://github.com/MythicScribe/MythicScribe/releases/download/dev/mythicscribe-dev.vsix), on the [Dev Build release](https://github.com/MythicScribe/MythicScribe/releases/tag/dev): the newest commit on `main` whose checks passed.
- Each commit on `main` and each pull request also has its build as an artifact of its [CI run](https://github.com/MythicScribe/MythicScribe/actions/workflows/ci.yml). Downloading an artifact needs a GitHub login; it comes zipped, with the .vsix inside, and expires after 90 days.

How dev builds are published: [docs/releasing.md](docs/releasing.md#dev-builds).


# Credits and Acknowledgements
- [@maecy](https://twitter.com/maecy_official?s=21&t=ZBZ5BDKcoa6LYFwgd690_A), for creating and providing this extension's ⭐awesome⭐ icon and the [Stellius Team](https://stellius.net/) in general for the collaboration!
- [Game-icons.net](https://game-icons.net/) for the pictures of the Node graph, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The `credits` of each `icon` in [MythicScribe's data](https://github.com/MythicScribe/MythicScribe-Data/blob/published/datasets-v4.json) name its author and its source page.
- [Fraunces](https://github.com/undercasetype/Fraunces), by the Fraunces Project Authors, for the headings of the Node graph. It is licensed under the [SIL Open Font License 1.1](/assets/fonts/OFL.txt)
