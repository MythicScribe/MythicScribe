# Tool hooks are data, matched by what a value is

The **External tools**, and the **Tool hooks** through which one offers to open itself with a value of a config file, are an optional section of the **Datasets**, `externalTools`, which MythicChecker writes and a **Custom dataset** can add to. A Tool hook is declarative: it says what values it matches, by their enum or by a marker for text, never by a mechanic's name; how it shows, as a link in a hover or as a **Mark**; and how the tool's URL is built from the value, another attribute of its **Mechanic line** or a constant. The extension holds the few ways of matching, showing and building a URL; the data holds which tools there are and which of those ways each one uses. We chose this so that a new tool, or a tool that moves or closes, as minecraftsounds.com did in 2026, needs a data build and no extension release, and so that a Custom dataset fetched from any URL can add a tool without running code in the user's editor. It extends ADR 0005 from what the plugins know to which sites help write for them.

Decided on 2026-12-17. Spec: `.scratch/external-tools/spec.md`; research: `.scratch/external-tools/research.md`.

## Considered Options

- **An API for other VS Code extensions**, through `MythicScribeApi`, that adds Marks with code: left for later, not rejected. It can do anything, but only a tool's author who writes and publishes an extension can use it, and today's tools are sites.
- **Matching by mechanic**, an Object type and a name, as the sound Marks did: rejected. A sound is written in 19 places across 2 Plugins, 7 attributes and 12 Options of `item`; a match by mechanic reaches one, and misses each new mechanic that takes a sound.
- **The tools in code, their URLs in data**: rejected. Each new tool would still wait for a release, and a Custom dataset could not add one.

## Consequences

- VS Code reads commands, menus and settings from `package.json` only. So one command lists the tools, and one setting, `MythicScribe.toolHooks`, turns each Tool hook off by its `"<tool>.<hook>"` key.
- A tool that needs a way of matching, showing or changing a value that the extension lacks waits for a release that adds it, as a new optional field of the shape. The first, on 2026-12-18, was a parameter picked by the **Text kind** of the value (`byTextKind`), for the mode in which Adventure WebUI draws a text.
- A Tool hook sends the value to a third party only on a click, and a URL holds one value: a whole Node does not fit in a URL that Windows opens, and a hover's image would load with no click.
