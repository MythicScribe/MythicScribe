MythicScribe can look for problems in your config files and show them in the Problems panel. Each kind of problem is a Check, and the `MythicScribe.checks` configuration gives each one a level: `off`, `information`, `warning` or `error`. Every Check is on by default, at these levels:

```json
"MythicScribe.checks": {
  "duplicate-template": "warning",
  "duplicate-entry": "warning",
  "duplicate-key": "warning",
  "missing-node": "warning",
  "name-case": "information",
  "unknown-name": "warning",
  "disabled-plugin-name": "information",
  "dropped-text": "warning"
}
```

| Check | What it reports |
| --- | --- |
| `duplicate-template` | A template given twice in one config |
| `duplicate-entry` | The same name twice in a list that must be unique, such as a stat's `TriggerStats` |
| `duplicate-key` | A key written twice in the same section, such as two `Options` in one mob, or two mobs of one name in a file |
| `missing-node` | A name of a mob, item, metaskill, template or the like that no file defines |
| `name-case` | A name written with other capital letters than where it is defined, of a kind whose plugin ignores them, such as a reagent |
| `unknown-name` | A name on a mechanic line that no dataset knows: a mechanic, `@targeter`, `~trigger`, condition (also after a `?`, or in a group such as `?(day && night)`), AI goal, AI target, consume effect or aura component, also in lists such as `conditions=[ - ... ]` and an inline skill's `[ - ... ]` |
| `disabled-plugin-name` | A name on a mechanic line that only plugins turned off in `MythicScribe.enabledPlugins` know, such as `model` with ModelEngine off. It is never an `unknown-name` |
| `dropped-text` | A part of a line that MythicMobs drops with no error: what comes after a parenthesis with no partner on a mechanic line or a line of conditions, also in lists such as an inline skill's `[ - ... ]` |

Set a Check to `off` to hide its problems; a Check that you do not name keeps its default level. Each entry of the Problems panel has its Check as its code. A change of the levels shows at once.

`missing-node` and `name-case` need every file to know which names are defined, so they start once MythicScribe has read the files of the workspace, and only check files in the folders that you opened in VS Code. A file opened alone, without its folder, has neither: open the folder of the server or of the pack. While a file cannot be read, such as one that a server locks, both wait for it: MythicScribe tries it again, at most a minute later. A name defined in a file that `parsingGlobPattern` or `excludeGlobPattern` in `MythicScribe.fileParsingPolicy` leaves out counts as missing.

`name-case` suggests the spelling of the file that defines the name: "Reagent `RAGE` is written `rage` where it is defined". `information` is a good level for it, since the name works: the plugin finds these kinds by their name whatever its capital letters, so such a name links to its Node and is never a `missing-node`. With one spelling everywhere, a search for the name finds every use. A name that some file defines just as written has no entry. The name of a mob, item, metaskill, droptable or stat must match exactly, so there another spelling is a `missing-node`.

`unknown-name` suggests the known name of the same kind that is one or two letters away, if only one is: "Unknown mechanic `damge`. Did you mean `damage`?". `warning` is a good level for it, since MythicMobs rejects an unknown mechanic. A word with a placeholder (`<...>`) in it is not checked. When the name is right, as for a plugin that the datasets do not cover, add a [Custom Dataset](Custom-Datasets) that has it, set the Check to `"off"`, or write the comment below above the line. A new Custom Dataset takes the warning away at once.

`disabled-plugin-name` names the disabled plugins that know the name: "`model` is a mechanic of ModelEngine, which is disabled in `MythicScribe.enabledPlugins`.". `information` is a good level for it, since you chose to disable the plugin. Turning the plugin on or off in `MythicScribe.enabledPlugins` loads the datasets again, and the entry comes or goes.

`dropped-text` shows on a `(` or `)` with no partner, and names what is lost. MythicMobs counts every parenthesis of a line, also those in quotes and in braces, and splits the line only at a space outside them. So in the first line below the message has its text, but the mechanic has no targeter and no trigger, and nothing in the console says so.

```yaml
Skills:
- message{m="sad :("} @self ~onSpawn
- message{m="sad :( but better :)"} @self ~onSpawn
```

No special character stands for a parenthesis and quotes do not help, so write its partner in the same braces, as in the second line, or do without it. A parenthesis with nothing after it that the line would lose is fine, and so is a group of conditions such as `?(day && night)`.

A comment on its own row silences Checks on the line below it: on the next row that is not a comment, and on every row of a mechanic line that spans several. Name the Checks after it, separated by commas or blanks; with no name, it silences every Check.

```yaml
Skills:
# mythicscribe-disable-next-line missing-node
- skill{s=SkillOfAnotherServer} @self
```

After `# mythicscribe-disable-next-line `, completions offer the names of the Checks. The quick fix "Disable `<check>` for this line" of each entry of the Problems panel writes the comment above the line, or adds the Check to the comment that is there. A Finding on a comment row, such as `# @mob: Name`, has no such fix: no comment silences a comment row.
