A comment above a metaskill can describe it as a mechanic, with its parameters. A mechanic line that calls the metaskill as `skill:Name` or `meta:Name`, in any case, then gets what a mechanic of the datasets gets: completions of its parameters after the `{`, and a hover with its description, its parameters, its plugin and its author.

## The comment

Write it in a Metaskill file, as rows that start with `#` in the first column, just above the metaskill's name, with no blank row between them. It needs the `@mechanic` tag, and only what comes after the tag describes the mechanic: the text before it is not read for it.

```yaml
# Kept for the readers of this file: it comes before the tag.
#
# @mechanic
# Strikes the target with fire.
# @param {Material} [block=STONE] The block it leaves where the target stood
# @param {fire,ice} element What it strikes with
# @param power How hard it strikes
# @author Lxlp
# @plugin MyServer
# @link https://example.com/fire-strike
FireStrike:
  Skills:
  - damage{amount=<skill.power>} @target
```

With it, `- skill:FireStrike{` offers `block`, `element` and `power`, and `element=` offers `fire` and `ice`.

The text between `@mechanic` and the first tag after it is the mechanic's description. Its rows are joined into one paragraph, so a Markdown heading or list there shows as plain text.

| Tag | What it says |
| --- | --- |
| `@param {type} name description` | A parameter. `type` is the name of an enum, such as `Material`, whose values the completions offer, or values separated by commas, such as `{fire,ice}`; leave `{type}` out for a parameter that takes any value. Write the name as `[name=value]` to give it a default value. The rest of the row is its description: a `-` and a space before it, as the completion of `@param` writes, are left out. |
| `@author name` | An author, by the first word after the tag. Write one tag per author. |
| `@plugin name` | The plugin the hover names, by the first word after the tag. Without it, the hover names the metaskill's file, with a link to it. |
| `@link url` | The page that the hover links to. |
| `@extend class` | A mechanic whose parameters this one inherits, by its class, in any case, such as `DamageMechanic`. It can also be another metaskill's mechanic, by its `@id`. |
| `@id name` | The class of the mechanic, for another metaskill's `@extend` to name. Without it, the class is `λ` followed by the metaskill's name. |

On a comment row of a Metaskill file, typing `# @` in the first column offers the tags but `@id`. After `# @param {`, the completions offer the names of the enums; after `# @extend `, the classes of the mechanics.

## Create Metaskill Documentation

A metaskill whose skills use parameters, as `<skill.power>`, and that has no `@mechanic` comment, shows the CodeLens **🛈 Create Metaskill Documentation** above its name. It writes this comment above the metaskill, and above the comment the metaskill has, if any, with a `@param` for each parameter in the order the skills first use them:

```yaml
# @mechanic
# Describe the metaskill here.
#
# @param {ParameterType} power - Description of what power does
#
# @author YourName
# @plugin YourPluginName
# @link http://example.com
```

Replace each placeholder: `ParameterType` names no enum, so give each parameter an enum or its values, or leave `{ParameterType}` out. Once the comment has `@mechanic`, the CodeLens goes. To hide it, turn off `createMetaskillDocumentation` in `MythicScribe.decorationOptions` (see [Settings](Settings)).
