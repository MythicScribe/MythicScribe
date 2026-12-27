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
  "duplicate-attribute": "warning",
  "dropped-text": "warning",
  "style": "information"
}
```

| Check | What it reports |
| --- | --- |
| `duplicate-template` | A template given twice in one config |
| `duplicate-entry` | The same name twice in a list that must be unique, such as a stat's `TriggerStats` |
| `duplicate-key` | A key written twice in the same section, such as two `Options` in one mob, or two mobs of one name in a file. Also an option whose key is there twice in different capital letters, such as `skills` beside `Skills` |
| `missing-node` | A name of a mob, item, metaskill, template or the like that no file defines, spaces included, as in `Mount: Skeleton King` |
| `name-case` | A name written with other capital letters than where it is defined, of a kind whose plugin ignores them, such as a reagent |
| `unknown-name` | A name on a mechanic line that no dataset knows: a mechanic, `@targeter`, `~trigger`, condition (also after a `?`, or in a group such as `?(day && night)`), AI goal, AI target, consume effect or aura component, also in lists such as `conditions=[ - ... ]` and an inline skill's `[ - ... ]`, in an attribute or after a condition that casts it, as in `- day castinstead [ - ... ]` |
| `disabled-plugin-name` | A name on a mechanic line that only plugins turned off in `MythicScribe.enabledPlugins` know, such as `model` with ModelEngine off. It is never an `unknown-name` |
| `duplicate-attribute` | An attribute written twice in the same braces on a mechanic line, by one name or by two of its aliases, such as `m` in `message{m=a;m=b}` |
| `dropped-text` | A part of a mechanic line or a line of conditions that MythicMobs drops with no error, also in lists such as an inline skill's `[ - ... ]`: what comes after a parenthesis or a quote with no partner (the quote on the line of an AI goal or an AI target too), a part with no space before it, braces after a blank, a name that a `-` cuts, and the conditions after a `&&` or `\|\|` in no parentheses |
| `style` | A spelling that is bad practice, though MythicMobs reads nearly all of them: a `-` with no space after it in an inline skill's `[ - ... ]` or another such list, a space before the braces of a condition, and the key of an option in other capital letters than documented, such as `skills` for `Skills` |

Set a Check to `off` to hide its problems; a Check that you do not name keeps its default level. Each entry of the Problems panel has its Check as its code. A change of the levels shows at once.

`missing-node` and `name-case` need every file to know which names are defined, so they start once MythicScribe has read the files of the workspace, and only check files in the folders that you opened in VS Code. A file opened alone, without its folder, has neither: open the folder of the server or of the pack. While a file cannot be read, such as one that a server locks, both wait for it: MythicScribe tries it again, at most a minute later. A name defined in a file that `parsingGlobPattern` or `excludeGlobPattern` in `MythicScribe.fileParsingPolicy` leaves out counts as missing.

`name-case` suggests the spelling of the file that defines the name: "Reagent `RAGE` is written `rage` where it is defined". `information` is a good level for it, since the name works: the plugin finds these kinds by their name whatever its capital letters, so such a name links to its Node and is never a `missing-node`. With one spelling everywhere, a search for the name finds every use. A name that some file defines just as written has no entry. The name of a mob, item, metaskill, droptable or stat must match exactly, so there another spelling is a `missing-node`.

`unknown-name` suggests the known name of the same kind that is one or two letters away, if only one is: "Unknown mechanic `damge`. Did you mean `damage`?". `warning` is a good level for it, since MythicMobs rejects an unknown mechanic. A word with a placeholder (`<...>`) in it is not checked. When the name is right, as for a plugin that the datasets do not cover, add a [Custom Dataset](Custom-Datasets) that has it, set the Check to `"off"`, or write the comment below above the line. A new Custom Dataset takes the warning away at once.

`disabled-plugin-name` names the disabled plugins that know the name: "`model` is a mechanic of ModelEngine, which is disabled in `MythicScribe.enabledPlugins`.". `information` is a good level for it, since you chose to disable the plugin. Turning the plugin on or off in `MythicScribe.enabledPlugins` loads the datasets again, and the entry comes or goes.

`duplicate-attribute` looks at each pair of braces alone: an attribute of a mechanic does not count for its targeter, nor for the mechanics of an inline skill in its value. Of one name written twice, whatever its capital letters, MythicMobs uses the last, so each one before it has an entry: "`m` is written again after this: MythicMobs uses the last one only". Of two aliases, as in `message{m=a;msg=b}`, it uses one, and the datasets do not say which, so the second has the entry: "`msg` is the same attribute as `m`: MythicMobs uses only one of them". An alias that two attributes share, such as the `p` of a particle's `power` and of its `particle`, does not count as one of either, so `particle{p=effect;power=1}` has no entry. `warning` is a good level for it, since a value that you wrote is lost. A name that no dataset knows counts too, but its aliases are not known.

`dropped-text` shows a part of a line that is lost, and how to repair it. On a `(` or `)` with no partner, it names what is lost. MythicMobs counts every parenthesis of a line, also those in quotes and in braces, and splits the line only at a space outside them. So in the first line below the message has its text, but the mechanic has no targeter and no trigger, and nothing in the console says so.

```yaml
Skills:
- message{m="sad :("} @self ~onSpawn
- message{m="sad :( but better :)"} @self ~onSpawn
```

No special character stands for a parenthesis and quotes do not help, so write its partner in the same braces, as in the second line, or do without it. In a group, as in `(day{x=:(} && night{x=:)})`, the conditions between two such are lost. A parenthesis with nothing after it that the line would lose is fine, and so is a group of conditions such as `?(day && night)`.

It also shows on a `'` or a `"` with no partner, when something follows it on the line: MythicMobs reads the rest of the line as a text. So the first line below has no attributes and no targeter, and in the second only the condition is lost.

```yaml
Skills:
- message{m=don't} @self
- message{m=a} @self ?day{x=it's}
- message{m="don't"} @self
- message{m=don<&sq>t} @self
```

Put a text with a `'` in `"`, as in the third line, or write `<&sq>`, and `<&dq>` for a `"`. MythicMobs pairs up the `"` of the whole line first, inline skills included, then each `'` that is in none of those texts. So `message{m=don't;x=it's}` has no entry, though its two `'` make one text of all that is between them. The quotes around a whole entry, as in `- 'message{m="Hi"} @self'`, do not count. This also goes for the lines of AI goals and AI targets, but not for consume effects, where a quote is a letter. In `- message{m="Wave #1 starts"} @self` the ` #` starts a comment, as in all of YAML, so the `"` before it has no partner: put the whole entry in quotes, as in `- 'message{m="Wave #1 starts"} @self'`, or write no space before the `#`.

It shows on five more spellings:

| Written | What MythicMobs does | Write |
| --- | --- | --- |
| `damage{a=1}@self`, also with a tab or an empty row before the `@` | It splits the line only at a space, and one row break counts as a space, so there is no targeter. The same goes for a trigger, a condition, a chance, a health, and the value or the action of a condition | `damage{a=1} @self` |
| `damage {a=1} @self`, `damage{a=1} ?day {x=1}` | It gives the mechanic, the targeter or the condition no attributes. In a list of conditions, `distance {d=5}` keeps its own. A tab or an empty row there is a part of the name, so MythicMobs knows no such mechanic | `damage{a=1} @self` |
| `skill{s=[ - skill:My-Skill ]}`, `skill{s=[ - damage{a=1} ~onTimer:-20 ]}` | It starts an entry of an inline list at each `-` outside braces, so it reads `skill:My` and `Skill` | A name with no `-`, or the entry in a metaskill that you call there. On a line of its own the `-` is fine |
| `- day && night` in a list of conditions | It joins conditions only in parentheses, so `day` is the only one | `- (day && night)` |
| `damage{a=1} ?day && night @self` on a mechanic line | The same: it passes over `&& night`, up to the next part that it reads, here `@self`. In `?day && ?night` it reads both conditions | `damage{a=1} ?(day && night) @self` |

The names after a `&&` or `||` in no parentheses are no conditions to MythicMobs, so they are never an `unknown-name`, nor is the metaskill after a `cast` there a `missing-node`.

In an inline skill, `<#>` before the `-` of an entry comments it out, as in `skill{s=[ - message{m=a} <#> - oldthing{a=1} ]}`: MythicMobs drops the entry up to the next `-` or `<#>` outside braces and quotes, so no Check reads it. It works with spaces or a row break between the two, not with a blank row between the entry and the next one, nor in a list of conditions such as `conditions=[ ... ]`: in both, MythicMobs uses the entry, and the Checks read it.

`style` shows on three spellings, and says what to write. `information` is a good level for it, since an up-to-date MythicMobs loses nothing, but for a key in the few files named below.

| Written | Write |
| --- | --- |
| `skill{s=[ -message{m=a} -damage{a=1} ]}` | `skill{s=[ - message{m=a} - damage{a=1} ]}` |
| `- distance {d=5} true` in a list of conditions, or `?(distance {d=5} && day)` | `- distance{d=5} true`, `?(distance{d=5} && day)` |
| `skills:`, `OPTIONS:` | `Skills:`, `Options:` |

The formatter writes these three right for you, whatever the level of `style`. To keep one as it is, silence `style` on its line, as below. It also leaves them in a text in quotes on a mechanic line, and in a file that uses YAML aliases (`*name`).

The `-` starts an entry here only before a name that the datasets know, a metaskill that is a mechanic of its own, `skill:Name` or `meta:Name`: `-5` or `-oldthing` is read as a word. Before the braces of a mechanic, a targeter or a condition after a `?`, a space is not just bad style: MythicMobs drops the braces, so that is a `dropped-text`.

MythicMobs reads the keys of options in any capital letters since April 2026. An older one reads nothing under `skills:`, and some files are still read by the exact key alone, such as those of spawners, enchantments and waystones, so write each key as documented. In such a file, the plugin starts to read the option once you, or the formatter, write its key right. MythicScribe reads such a key as the option in every file. An alias is right in its own spelling. When a section has both `skills:` and `Skills:`, MythicMobs reads the one written as documented, so the other has a `duplicate-key` and MythicScribe reads nothing under it. The names that you choose, such as those of mobs, metaskills and variables, are never a `style`: `Real` and `real` are two metaskills.

A comment on its own row silences Checks on the line below it: on the next row that is not a comment, and on every row of a mechanic line that spans several. Name the Checks after it, separated by commas or blanks; with no name, it silences every Check.

```yaml
Skills:
# mythicscribe-disable-next-line missing-node
- skill{s=SkillOfAnotherServer} @self
```

After `# mythicscribe-disable-next-line `, completions offer the names of the Checks. The quick fix "Disable `<check>` for this line" of each entry of the Problems panel writes the comment above the line, or adds the Check to the comment that is there. A Finding on a comment row, such as `# @mob: Name`, has no such fix: no comment silences a comment row.
