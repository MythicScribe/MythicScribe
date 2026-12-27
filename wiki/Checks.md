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
  "duplicate-attribute": "warning"
}
```

| Check | What it reports |
| --- | --- |
| `duplicate-template` | A template given twice in one config |
| `duplicate-entry` | The same name twice in a list that must be unique, such as a stat's `TriggerStats` |
| `duplicate-key` | A key written twice in the same section, such as two `Options` in one mob, or two mobs of one name in a file |
| `missing-node` | A name of a mob, item, metaskill, template or the like that no file defines, spaces included, as in `Mount: Skeleton King` |
| `name-case` | A name written with other capital letters than where it is defined, of a kind whose plugin ignores them, such as a reagent |
| `unknown-name` | A name on a mechanic line that no dataset knows: a mechanic, `@targeter`, `~trigger`, condition (also after a `?`, or in a group such as `?(day && night)`), AI goal, AI target, consume effect or aura component, also in lists such as `conditions=[ - ... ]` and an inline skill's `[ - ... ]` |
| `disabled-plugin-name` | A name on a mechanic line that only plugins turned off in `MythicScribe.enabledPlugins` know, such as `model` with ModelEngine off. It is never an `unknown-name` |
| `duplicate-attribute` | An attribute written twice in the same braces on a mechanic line, by one name or by two of its aliases, such as `m` in `message{m=a;m=b}` |

Set a Check to `off` to hide its problems; a Check that you do not name keeps its default level. Each entry of the Problems panel has its Check as its code. A change of the levels shows at once.

`missing-node` and `name-case` need every file to know which names are defined, so they start once MythicScribe has read the files of the workspace, and only check files in the folders that you opened in VS Code. A file opened alone, without its folder, has neither: open the folder of the server or of the pack. While a file cannot be read, such as one that a server locks, both wait for it: MythicScribe tries it again, at most a minute later. A name defined in a file that `parsingGlobPattern` or `excludeGlobPattern` in `MythicScribe.fileParsingPolicy` leaves out counts as missing.

`name-case` suggests the spelling of the file that defines the name: "Reagent `RAGE` is written `rage` where it is defined". `information` is a good level for it, since the name works: the plugin finds these kinds by their name whatever its capital letters, so such a name links to its Node and is never a `missing-node`. With one spelling everywhere, a search for the name finds every use. A name that some file defines just as written has no entry. The name of a mob, item, metaskill, droptable or stat must match exactly, so there another spelling is a `missing-node`.

`unknown-name` suggests the known name of the same kind that is one or two letters away, if only one is: "Unknown mechanic `damge`. Did you mean `damage`?". `warning` is a good level for it, since MythicMobs rejects an unknown mechanic. A word with a placeholder (`<...>`) in it is not checked. When the name is right, as for a plugin that the datasets do not cover, add a [Custom Dataset](Custom-Datasets) that has it, set the Check to `"off"`, or write the comment below above the line. A new Custom Dataset takes the warning away at once.

`disabled-plugin-name` names the disabled plugins that know the name: "`model` is a mechanic of ModelEngine, which is disabled in `MythicScribe.enabledPlugins`.". `information` is a good level for it, since you chose to disable the plugin. Turning the plugin on or off in `MythicScribe.enabledPlugins` loads the datasets again, and the entry comes or goes.

`duplicate-attribute` looks at each pair of braces alone: an attribute of a mechanic does not count for its targeter, nor for the mechanics of an inline skill in its value. Of one name written twice, whatever its capital letters, MythicMobs uses the last, so each one before it has an entry: "`m` is written again after this: MythicMobs uses the last one only". Of two aliases, as in `message{m=a;msg=b}`, it uses one, and the datasets do not say which, so the second has the entry: "`msg` is the same attribute as `m`: MythicMobs uses only one of them". `warning` is a good level for it, since a value that you wrote is lost. A name that no dataset knows counts too, but its aliases are not known.

A comment on its own row silences Checks on the line below it: on the next row that is not a comment, and on every row of a mechanic line that spans several. Name the Checks after it, separated by commas or blanks; with no name, it silences every Check.

```yaml
Skills:
# mythicscribe-disable-next-line missing-node
- skill{s=SkillOfAnotherServer} @self
```

After `# mythicscribe-disable-next-line `, completions offer the names of the Checks. The quick fix "Disable `<check>` for this line" of each entry of the Problems panel writes the comment above the line, or adds the Check to the comment that is there. A Finding on a comment row, such as `# @mob: Name`, has no such fix: no comment silences a comment row.
