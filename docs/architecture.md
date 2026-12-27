# Where each question is answered

Each question about a config file, or about the extension's own version, has one home module. Ask it there, and add a new rule for the question there, rather than writing the rule again where you need it. Every module reads plain text, so tests need no VS Code document. The words are in [GLOSSARY.md](../GLOSSARY.md).

Paths start at `src/core/`, where the core is. Those of the extension are written in full, from `src/common/`.

| Question                                                                                      | Home                                                      |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Where do rows start and end, which text is a comment, where does a Node start?                | `textPlaces.ts`                                           |
| Can a text name a Node, blanks and all, and can it where a blank ends the name?               | `isNodeName`, `hasNoBlank` in `textPlaces.ts`             |
| Which rows does a line comment cover, and where does the quick fix write it?                  | `textPlaces.ts`                                           |
| Which blanks beside a place are a space to MythicMobs, as YAML reads them?                    | `endOfSpaces`, `blanksReadBefore` in `textPlaces.ts`      |
| Which symbol is the cursor after, and has the dash of an entry a value already?               | `textPlaces.ts`                                           |
| What does a scalar say without its quotes (`''` is `'`), or a stretch without its blanks?     | `unquoted`, `trimmedWord` in `textPlaces.ts`              |
| Is an entry in quotes, which YAML takes away, and what does a stretch of it say?              | `entryInQuotes`, `saidInEntry` in `textPlaces.ts`         |
| How is a quote written in an entry in quotes, as `''` or `\"`?                                | `writtenQuote` in `textPlaces.ts`                         |
| Does a row start an entry of its own, or go on with the one above it?                         | `startsEntryWithin` in `textPlaces.ts`                    |
| What does YAML read of an entry: without its quotes, on one row or more, and its comments?    | `textOfEntry` in `textPlaces.ts`                          |
| Which Schema rule applies here, and what can go on a new line?                                | `schemas/schemaElement.ts`                                |
| Which values are written under the Options of a text, on the key's row or in its list?        | `findOptionValues` in `schemas/schemaElement.ts`          |
| Which keys does a section of a file repeat, whatever the Schema?                              | `findRepeatedKeys` in `schemas/schemaElement.ts`          |
| Which name is a key in any case, and which of two spellings in a section is read?             | `KeyNames` in `schemas/keyNames.ts`                       |
| What can be written here?                                                                     | `completionsAt` in `completions.ts`                       |
| What is at this offset? (a key, a Mechanic, an attribute, a Link and its Nodes, Tool hooks)   | `whatIsAt` in `whatIsAt.ts`                               |
| What does the hover here say?                                                                 | `hoverAt` in `hover.ts`                                   |
| What can be written under an Option?                                                          | `schemas/schemaCompletions.ts`                            |
| What can be written here on a Mechanic line?                                                  | `mechanicLineCompletions.ts`                              |
| What can be written in a comment: a metaskill's tags, the Checks of a line comment?           | `commentCompletions.ts`                                   |
| What does a hover say about a mechanic, an attribute, an Option or a Node?                    | `hoverText.ts`                                            |
| What kind of file is this, with which Schema?                                                 | `fileType.ts`                                             |
| Which names are kinds of Node? (the File types whose `nodes` is true)                         | `isNodeKind` and `nodeKinds` in `fileType.ts`             |
| Which Enum lists a kind's Built-in names? (its File type's `builtInNames`)                    | `builtInNamesOf` in `fileType.ts`                         |
| Are two names of a kind the same name? (its File type's `namesIgnoreCase`)                    | `lookedUpName` in `fileType.ts`                           |
| Which keys hold mechanic lines? Only a File type's Schema says: a file with none has none.    | `keysOfLines` in `mechanicLine.ts`                        |
| Which object and attribute is the cursor on? (from a text and an offset)                      | `mechanicLine.ts`                                         |
| What does a file's text hold, read once? (blanked, its Nodes, its Mechanic lines' objects)    | `FileText`, made by `fileTextOf` in `mechanicLine.ts`     |
| Which attributes, with which values, do the Mechanic lines of a text write?                   | `attributes` of `fileTextOf` in `mechanicLine.ts`         |
| Which value has an attribute of an object, by any Alias, as written or by default?            | `attributeValueOf` in `mechanicLine.ts`                   |
| Which attributes does an object have twice, by one name or by two Aliases?                    | `repeatedAttributes` in `mechanicLine.ts`                 |
| Which names do the Mechanic lines of a text give an Object type?                              | `objects` of `fileTextOf` in `mechanicLine.ts`            |
| Which entry of an inline skill does a `<#>` comment out, and where does it end?               | `Reader.startCommentedOut` in `mechanicLine.ts`           |
| Where does a condition cast an inline skill, as in `- day cast [ - heal ]`?                   | `Reader.isCastBefore` in `mechanicLine.ts`                |
| Which metaskill does a condition cast by its name, as in `- day 5 cast Foo`?                  | `actionArguments` of `fileTextOf` in `mechanicLine.ts`    |
| Which Object types are there, what are they called, which signs start one, which follows?     | `datasets/objectTypes.ts`                                 |
| What does this name point to? Is a name a Built-in name?                                      | `links.ts`                                                |
| Which Enum names which kinds of Node, after which prefix? (its Composed Enum's `nodes` parts) | `nodeSourcesOf` in `datasets/composedEnums.ts`            |
| Does a Link name something? (a word of a Composed Enum: when the Enum holds it, as `exp`)     | `isNamed` in `links.ts`                                   |
| What are the values of a Composed Enum, and which Nodes and words does it hold?               | `datasets/composedEnums.ts`                               |
| Does an Enum hold every Node of a kind? (`drawsFromEveryNodeOf`: inline skill lists)          | `datasets/composedEnums.ts`                               |
| Which Options name templates, and which must not repeat a name? (their `template`, `unique`)  | `findLinks` in `links.ts`                                 |
| Where is each segment of a written placeholder, and what completes after its `<` or a `.`?    | `datasets/ScribePlaceholder.ts`                           |
| Which segments of a written placeholder name a Node? (also one that no file defines)          | `datasets/ScribePlaceholder.ts`                           |
| What is in this file: its Nodes, Links, findings and marks?                                   | `mythicnodes/readNodes.ts`                                |
| What does a Finding of a name that no Dataset knows say, and which name does it suggest?      | `unknownNames.ts`                                         |
| What does MythicMobs drop of a line with no error, and what does its Finding say?             | `droppedText.ts`, for `droppedTexts` of `fileTextOf`      |
| Which spellings are bad practice though MythicMobs takes them, and what is right instead?     | `badStyle.ts`, for `badStyles` of `fileTextOf`            |
| What is known of every document, and when is it replaced or forgotten?                        | `mythicnodes/nodeStore.ts`                                |
| When are the Links of other documents checked again? (a name, its spelling, a `where` Option) | `namesChangedBy` in `mythicnodes/nodeStore.ts`            |
| Which other documents does an edit or forget read again? (a Lambda Mechanic that changed)     | `changeDocument` in `mythicnodes/nodeStore.ts`            |
| Which Checks are there, at which level, and which does a line comment silence?                | `checks.ts`                                               |
| Which marks does an edit make wrong, with `parseOnModification` off?                          | `markKinds` in `mythicnodes/readNodes.ts`                 |
| When do the Findings show while the user types?                                               | `mythicnodes/heldFindings.ts`                             |
| Which text of which file does the store hold, and when does a file come into it again?        | `mythicnodes/workspaceSync.ts`                            |
| When are the changes on disk read, and the documents closed looked for?                       | `mythicnodes/diskBatches.ts`                              |
| Which set of Datasets is in use, and how is a new one built and put in use?                   | `datasets/datasetsInUse.ts`                               |
| Which Minecraft version's Enums does a load use, and which Plugins does it report?            | `datasets/datasetFiles.ts`                                |
| What follows from a new set of Datasets?                                                      | `datasetsPutInUse` in `mythicnodes/workspaceSync.ts`      |
| Which Nodes does a graph show, and how is each reached?                                       | `mythicnodes/nodeGraph.ts`                                |
| How is a Node drawn in each look of the graph? (its picture and colour, from the Datasets)    | `mythicnodes/nodeLook.ts`                                 |
| How is a graph drawn, exported and imported? With which scope and hidden kinds does it open?  | `src/common/mythicnodes/nodeView.ts`, `src/webviews/`     |
| Which Family is a Node of the graph in, and which Node is its head?                           | `src/webviews/nodegraph/families.js`                      |
| Where does each Node of the graph go?                                                         | `src/webviews/nodegraph/arrange.js`, run by `layout.js`   |
| Which URL goes to a site that MythicScribe does not run, with which tags?                     | `outgoingUrl` in `outgoingUrls.ts`                        |
| Which URL does a link of a hover's or a completion's Markdown open?                           | `outgoingMarkdown` in `outgoingUrls.ts`                   |
| How does Markdown write a link that shows a text as written?                                  | `markdownLink` in `outgoingUrls.ts`                       |
| Which site does a link to a page of a plugin's wiki open?                                     | `WikiSources` in `datasets/wikiSources.ts`                |
| Which External tools are there, with their Tool hooks? (a Custom dataset's of a name wins)    | `externalToolsOf` in `datasets/externalTools.ts`          |
| Which values does a Tool hook match, by their Enum or as a Text, and is it shown?             | `toolHooks.ts`; shown: `isToolHookShown`                  |
| Which Text kind has a value? (its attribute's or Option's `textKind`, as written)             | `toolHookValues` in `toolHooks.ts`                        |
| Which URL does a Tool hook open with a value? (its query, its anchor, its tags)               | `toolHooks.ts`, for `toolHookLinksAt` and `toolHookMarks` |
| Which text does a parameter by Text kind give? (the kind's, else `otherwise`, else none)      | `textOfKind` in `toolHooks.ts`                            |
| Which character does a Special character stand for? (a Custom dataset's of a tag wins)        | `datasets/specialCharacters.ts`                           |
| Which links of Tool hooks does the hover on a value show?                                     | `toolHookLinksAt` in `toolHooks.ts`                       |
| Which Marks do the Tool hooks of form `mark` put in a file? (by row or by Node, `{i}`)        | `toolHookMarks` in `toolHooks.ts`                         |
| Which file does a tool's icon give, if its `data:` URI decodes to a PNG or an SVG?            | `externalToolIconFile` in `datasets/externalTools.ts`     |
| Can the server load this file, and does another text of it say the same?                      | `readYaml` and `differenceOf` in `whatFileSays.ts`        |
| What does the formatter make of this file?                                                    | `formattedText` in `formatter.ts`                         |
| How is a collection in `[ ]` or `{ }` laid out, comments included?                            | `FlowRows` in `flowRows.ts`                               |
| Where does a Mechanic line break into rows, and how deep is each?                             | `rowsOfValue` in `mechanicLineLayout.ts`                  |
| Where are the brackets, `=`, `;` and entries of a Mechanic line, but those in a text?         | `partsOfLine` in `mechanicLine.ts`                        |
| Which stretches of a Mechanic line are texts in quotes, and which quotes have no partner?     | `quotesOf`, `quotesOfList` in `lineQuotes.ts`             |
| Which of its stretches does the layout keep as written, those in backticks included?          | `quotedTexts` in `lineQuotes.ts`                          |
| Is this version a Release's, and not a Nightly's or a Dev build's?                            | `isReleaseVersion` in `releaseVersion.ts`                 |

## Enums that draw from Nodes: `nodeSourcesOf`

`nodeSourcesOf` reads only the `nodes` parts of Composed Enums: an Enum that is not composed, and a name that no Enum has, draw from nothing.

## Comments and row breaks: `textPlaces.ts`

ESLint rejects a regex that finds a comment (`#`) or a row break anywhere in `src/` but `textPlaces.ts`: such a lint error means "ask `textPlaces.ts`, or move the rule there".

A ` #` in a scalar in quotes that opens and closes on one row starts no comment, as in YAML: in an entry, in the value of a key, and in a list or map in brackets that starts on that row. One after the closing quote does, and so does one in quotes that are a part of a plain text, as in `- message{m="Wave #1"} @self`. In a value over several rows (a text in quotes, after a `|` or a `>`, or a list in brackets), the module reads each row by itself and takes every ` #` for a comment, where YAML does not: `goesOnReader` tells those rows.

The quotes around a whole entry, as in `- 'message{m="Hi"} @self'`, also on a row below its dash, are YAML's, so the Reader in `mechanicLine.ts` gets the text with them blanked (`blankQuotesOfEntries`), as the `asRead` of a `TextOfLines`, and places stay where they are. The `blanked` of `fileTextOf` keeps them, as without them `- 'a: b'` would hold a key. An entry of an inline list keeps its quotes, on a row of its own too: YAML does not see it, and MythicMobs takes them for a part of the name: one in `'` is one name to the Reader too, as `'message{m=Hi} @self'`. A `\"` in an entry in `"`, or a `''` in one in `'`, stays in the text that the Reader gets, which takes it for one quote. Only the value of an attribute is given without it (`saidInEntry`): a name in a list keeps its `''`, as places are counted by its letters.

Two rules say what a key is. To find the quotes around a value, `textPlaces.ts` needs every key that YAML reads, with a blank or a `:` in it too, as in `a key: 'a #1'`. `keyOfLine` in `schemas/schemaElement.ts` says which keys MythicScribe reads, and takes none of those but the name of a Node: a row of a Mechanic line, such as `m=Wave one: go}`, is a key by YAML's rule for one row, and would end the line there.

## The core, its log and its settings: `src/core/`, `log.ts`, `settings.ts`

The core does not import `vscode`, the extension's modules or Node's built-ins ([ADR 0001](adr/0001-the-core-does-not-depend-on-vs-code.md)).
Its files are in `src/core/`, where ESLint rejects such an import, and any import of the rest of `src/`.
The core logs through `log.ts`, to the logger that `activate` gives it, and reads the settings through `settings.ts`, which `activate` fills in from `src/common/providers/configProvider.ts`.

## Places and URIs: `mechanicLine.ts`, `vscodeValues.ts`

The core's places are LSP `Range`s and `Position`s from `vscode-languageserver-types`, and it names documents by URI strings (`vscode-uri` where it needs a path).
`mechanicLine.ts` reads a text and an offset, not a VS Code document.
The extension turns the core's ranges and URIs into `vscode` ones, and a document's URI and the ranges of an edit into the core's, with `src/common/utils/vscodeValues.ts`, whose `fileTypeOf` gives the file type of a document, and `editorIndent` the indent of the editor.

## Completions: `completions.ts`, `completionProvider.ts`, `completionCommands.ts`

The core's completions are LSP `CompletionItem`s.
`completionsAt` in `completions.ts` takes a text, an offset, its file type, the character typed last (none when the user asks) and the Nodes in use, which every family is given (the metaskills and Lambda Mechanics that a Mechanic line can name, the values of a Composed Enum, the variables of a mob), with the editor's indent and the document's URI beside them, and gives the items of each family that the character asks for, or of every family when the user asks: on a Mechanic line those of `mechanicLineCompletions.ts` (the objects of a line, the grammar of conditions, the signs that can follow an object and the objects of each, metaskills, attributes and their values), on any other row the options and values of the Schema, from `schemas/schemaCompletions.ts`; in a placeholder those of the `completionsAt` of the set's `Placeholders`; in a comment those of `commentCompletions.ts` (the tags of a metaskill's comment, the Checks of a line comment).
`completionTriggerCharacters` lists the characters of every family.
The Mechanic-line family reads `attributeAliasUsedInCompletions` from the settings, and the metaskills from the Nodes in use; `doubledSemicolonAt` says which second `;` in braces the extension deletes before it asks again.
The Mechanics' are made at the first request after the Datasets load, in `datasets/ScribeMechanic.ts`, once every registry holds the parents that a Mechanic inherits Attributes from: a Mechanic with no Attributes, its own and inherited alike, completes as its name alone, any other with braces; those of the Mechanics that Enums name, of the Lambda Mechanics, of the Schema, of the rest of a Mechanic line, and the placeholders' (the `completionsAt` of the set's `Placeholders` in `datasets/ScribePlaceholder.ts`, from a row and a column, where every Meta keyword follows the name of a variable, `<scope>.var.[VariableName]` at any depth), at each request.
One provider, `src/common/completions/completionProvider.ts`, registered with `completionTriggerCharacters`, hands VS Code what `completions.ts` gives, through `toVsCompletionItem` in `src/common/utils/vscodeValues.ts`, which converts each item once and sets no trust flag on its Markdown.
The command that asks for completions again, `snippet`, the item of a snippet that runs it, and `overWritten`, which puts the items of a value, or of the name of an object, over what is written of it, prefix included, where an editor's word would start after its `.`, `:` or `!` (what is written with none of them is one word: `isOneWord`), are in `completionCommands.ts`; `src/common/constants.ts` passes that command on to the extension's own completions.
The colour Enums write their colour through the callback that `activate` gives to `setColorInserter` in `datasets/ScribeEnum.ts`.

## What is at an offset, hovers and Go to Definition: `whatIsAt.ts`, `hover.ts`

`whatIsAt` in `whatIsAt.ts` says what is at an offset of a text, from its file type and the Nodes in use, each part with where it is and read once it is asked for: the key of the Schema whose name the offset is on, with its element (`findElement`), the object of a Mechanic line (a `skill:Name` only when it is a Lambda Mechanic) or its attribute (`readMechanicLine`), the Link with the Nodes it names, one per file that defines the name, of the first of its kinds that a file defines (`findLinkAt`, `isLink`, `getNodes` of the Nodes in use), and the links of the Tool hooks on the value (`toolHookLinksAt`).
`hoverAt` in `hover.ts` turns it into the hover's Markdown, through `hoverText.ts`: none on a file type with no Schema; on a key, its element; else a Mechanic; else an attribute; else, and on a key the Schema does not know, the first Node that a Link names, then the links of the Tool hooks of form `hover`, written by `toolHookHoverText` through `markdownLink` in `outgoingUrls.ts`, after it or alone over the value, and no hover where none is.
It says whether the hover holds HTML to show (a Mechanic's does).
The hover provider, `src/common/cursorLocationActions/providers/hoverprovider.ts`, only converts what `hoverAt` gives: it wraps each part in a `MarkdownString`, sets `supportHtml` when told, and trusts none.
The definition provider, `providers/definitionProvider.ts` beside it, goes to each Node of the Link that `whatIsAt` finds.

## The values that a Tool hook matches: `toolHookValues` in `toolHooks.ts`

`toolHookValues` in `toolHooks.ts` reads the values that a Tool hook can match, through `findOptionValues` and the `attributes` of the `FileText` it is given (`readNodes` hands on its own, `toolHookLinksAt` makes one at each hover): those of an Option or an attribute whose Enum is named, or that is a Text (the `text` of the Datasets), each with the Text kind of its Option or attribute (their `textKind`, which `convertOption` in `datasets/schemaConversion.ts` and `MythicAttribute` in `datasets/ScribeMechanic.ts` keep, and `readAttribute` and `checkOption` in `datasets/customDatasetParser.ts` check in a Custom dataset: text, a kind that the extension does not know kept as written), a list Option as one value of all its elements, one on each row or in brackets on the key's row (`[a, b]`, read by the `yaml` package); `matchingToolHooks` keeps those of each External tool in use whose `match` matches the value and that `isToolHookShown`, which asks `MythicScribe.toolHooks`, through `toolHookShown` in `settings.ts`, at each hover, by the key `<tool>.<hook>`, else the Tool hook's `shown`.

## Texts in quotes on a Mechanic line: `lineQuotes.ts`

A Mechanic line has two kinds of quotes, `"` and `'`, and `quotesOf` pairs them up as MythicMobs does, over the whole line: first each `"` with the next one, then each `'` that is in none of those texts. A line is an entry with all its rows, without its comments. In a text in quotes nothing starts or ends: no object, attribute, entry or value. The Reader has the quotes of all its lines found before it reads them (`quotesOfList`), as only its partner makes a `'` a quote.
A `'` with no partner, as in `m=don't`, is a letter to the Reader, and a `"` with none hides the rest of the line, also while it is typed: a `'` after it is in its text, and is the partner of none before it. MythicMobs loses the rest of the line after either one, which [`dropped-text` reports](#what-mythicmobs-drops-of-a-line-droppedtextts). `quotesOf` gives them as `lone`.
In an entry in YAML's `'`, a quote of that kind is `''`, and a single `'` is YAML's, also where the entry closes on another row.
A text in `'` in a word outside braces is a part of the word, as in `skill:'My-Skill'`, where a `"` ends the word.
One known difference: in a group under the `Conditions` of a metaskill, as `(day{x=it's} && night{y=it's})`, MythicMobs pairs up the `'` of each condition by itself, and MythicScribe those of the whole line, so it takes the two for one text. After a `?` on a Mechanic line, MythicMobs too pairs up those of the whole line.

The formatter pairs the quotes up in the same way, with one kind more (`quotedTexts`): it keeps a text in backticks as written, which are letters to MythicMobs and to the Reader, and takes a `"` with no partner for a letter, so that it leaves a text in `'` around or after that one as written too.

## What MythicMobs drops of a line: `droppedText.ts`

The Reader in `mechanicLine.ts` hands `WordsOfLine` where each word of an entry starts and where its parentheses are, those in braces and in quotes too, and `fileTextOf` gives what comes of it as its `droppedTexts`, each with its message, which `readNodes` makes the Findings of `dropped-text`.
A parenthesis in an entry of an inline list counts in that entry and in each line around it, and is one Finding with the words that all of them lose. One in an entry that a `<#>` comments out counts for the lines around the list alone.
Its partner is one in the same braces, in any order, or for a `(` outside braces, the `)` there that closes it: MythicMobs only counts them, so one of other braces makes it split the line again, but too late. Two such in the braces of one group drop the conditions between them (`loneOnesOf`): it splits the group at no `&&` or `||` there.
Only the lines of mechanics and of conditions are read so (`countsParentheses`): MythicMobs splits any other at each space.
`WordsOfLine` also gives what a line drops by itself, a Finding each: a word that says something and starts after a tab, a blank row, a `}` or a `)` (`dropUnsplit`), braces after a blank on a line of mechanics (`addLooseBraces`), a `-` in a word of an inline list (`addWordOfList`), and what follows a `&&` or `||` in no parentheses (`dropRest`): the rest of a line of conditions, and on a Mechanic line the conditions with no sign up to the next word that says something to it, as `&& night` in `?day && night @self`.
A blank is a space only as `blanksReadBefore` in `textPlaces.ts` says: YAML reads a row break as one, but the break of a blank row stays. A tab or such a break before braces is in the name, so MythicMobs knows no such mechanic, and the Finding says that.
A quote with no partner is a Finding if something other than blanks follows it on the line (the `lone` of `quotesOfList`), one of each kind at most, and `droppedByQuote` says what it costs: where the partner is in a comment on its row, as in `- message{m="Wave #1 starts"} @self`, that the ` #` starts one. It counts the quotes of what YAML reads (`textOfEntry`), and not with the texts of the Reader, which keeps the quotes around an entry that closes on a later row. There it gives the same as on one row, and nothing for an entry that does not close, or for one after a `|` or a `>` with a ` #` in it. On the lines of mechanics, conditions, AI goals and AI targets (`pairsQuotes`): in a consume effect, a quote is a letter to MythicMobs.
Of what `dropRest` drops, `fileTextOf` gives no objects, attributes, `valueWords` or `actionArguments` (`isCut`); `readMechanicLine` still reads it, so completions and hovers work while the user writes the line and has yet to put the parentheses.

## What a condition casts: `mechanicLine.ts`

After a condition action whose argument can be any metaskill (`argumentEnum` of `datasets/conditionActions.ts`, `takesAnyMetaskill`), a `[` after a space opens an inline skill, up to its `]`: a list of mechanics as in an attribute, in which `readMechanicLine` says `lines: 'mechanic'`, so every reader takes it for one.
The action is the first word after the condition, or the second one, after a value, as to MythicMobs (`AfterCondition`): in `day true cast [ ... ]`, `true` is the action and `cast` its text. Each space starts a word, so there is an empty one between two spaces: `day cast  [ ... ]` casts nothing, nor does `day 5  cast [ ... ]`.
A condition in a list in a value casts no inline skill (`isCastBefore`): MythicMobs cuts that list at the dashes of the skill.
The word after an action is its argument, as `Foo` in `day cast Foo`: `fileTextOf` gives each in `actionArguments`, with the Enum that it is a value of, and `links.ts` makes the Links of those that name a Node.

## What MythicMobs takes but is bad practice: `badStyle.ts`

`badStyle.ts` makes each `BadStyle`: the stretch of the text, what the Finding of the Check `style` says, and what is `right` in its place, with which the file says the same to MythicMobs.
The Reader in `mechanicLine.ts` finds those of the lines, and reads them as MythicMobs does, so that `badStyles` of `fileTextOf` has just those that are read; `readNodes` makes the Findings, and [the formatter](#the-formatter-formatterts-flowrowsts-mechaniclinelayoutts-whatfilesaysts) writes what is right.

- A `-` with no blank after it starts an entry of an inline list that holds objects (`isBeforeKnownName`). To MythicMobs any `-` there does: here only one at the start of a word, before a name that the Datasets know for the Object type of the list, one of a disabled plugin included, or a Lambda Mechanic, `skill:Name` or `meta:Name`. Any other is part of its word, as in `-5`.
- Braces after a blank hold the attributes of the condition before them (`conditionBefore`), in a list of conditions and in a group. After a tab or a blank row they do not, as to MythicMobs those are in the name; nor on a Mechanic line, where they are a `dropped-text`.

`partsOfLine` reads both in the same way, so the formatter gives such an entry its own row, also where it leaves the spelling as it is.

The search of the Schema in `schemas/schemaElement.ts` finds the keys: see [the next section](#keys-in-any-case-keynamests).

## Keys in any case: `keyNames.ts`

MythicMobs finds a key by the name it asks for: the key spelled so, else the first of the section that differs only in case. `KeyNames` in `schemas/keyNames.ts` is that rule, and whatever finds a key by its name asks it:

- The search of the Schema (`lookup` in `schemas/schemaElement.ts`), for the Options and Aliases that the Schema spells out. A `SchemaKey` has the documented spelling as its `right`, which `fileTextOf` makes a `style`; or, where another key of the section is read for the Option, that key as `readInstead`, which `readNodes` makes a `duplicate-key`, and no element, so that nothing under it is read.
- The keys of Mechanic lines (`linesOfKeys` in `mechanicLine.ts`), and the types of the Triggers that they run on.
- The top-level options of a Node that `readNodes` keeps, the variables of a mob and the `where` of a Composed Enum: it finds them in the `keys` of the `FileText`.

A name that the user chooses is another name in another case: a Node, a key below `<name>`, a name that an Enum lists, and the variables of a mob, which are Options with `ofUser`.
The Datasets do not say which files a plugin reads by the exact key alone, so every file is read in this way, and the `style` on a key says what to write and not whether the plugin reads it.

## The store of Nodes and its Findings: `nodeStore.ts`, `checks.ts`, `heldFindings.ts`

The `NodeStore` class of `mythicnodes/nodeStore.ts` is in the core: it sends the Findings of each document to the `FindingsReport` it is given, only those of the Checks that are on and that no line comment silences, each with its level (`shownFindings` in `checks.ts`, with the rows that `readNodes` reads from the line comments; `packageData.ts` lists the names and levels, from which `pnpm run scripts` writes the setting), and `publishAll` sends those of every document again.
It gives `missing-node` and `name-case` only where every file was read (`checkNamesOnlyIn`): `WorkspaceSync` tells it to, once a scan ends, for the files of the workspace folders, and not while a file could not be read, which `UnreadFiles` (`mythicnodes/unreadFiles.ts`) has it try again.
It keys its documents by `keyOf`, which folds the case of a `file:` path when it is made with `pathsIgnoreCase`, as the extension's is on Windows and macOS, and keeps the URI it was given, under which the Findings go.
The one store of the extension, `nodeStore`, is in `src/common/providers/nodeStoreProvider.ts`.
Its Findings go to the Problems panel at the severity of their level, with their Check as code, through `reportFindingsTo` in `src/common/providers/diagnosticProvider.ts`, all of them again when `MythicScribe.checks` changes, and after an edit only once no file of Nodes was edited for 300 ms, at a save, or once a new set of Datasets has every document read again (`HeldFindings` in `mythicnodes/heldFindings.ts`, which `WorkspaceSync` tells of both); the quick fix of each, in `src/common/providers/lineCommentQuickFix.ts`, writes the line comment that `silenceCheck` in `textPlaces.ts` gives.

### The Nodes in use, as an argument: `NodesInUse` in `nodesInUse.ts`

Readers take the Nodes in use as an argument, and no module holds the store ([ADR 0007](adr/0007-the-nodes-in-use-are-passed-the-datasets-in-use-are-one-holder.md)): every reader that needs Nodes takes a `NodesInUse` (`mythicnodes/nodesInUse.ts`, apart so that the readers, those of the Datasets too, name it with no cycle through the store, with `NodeInUse`, the shape of a Node that they read), which the store implements: `readNodes`, `fileTextOf` (whose `FileText` hands them on to `findLinks` and the Tool hooks' values), `findLinkAt`, `isNamed`, `completionsAt`, the readers of `mechanicLine.ts`, the values of an Enum (`getDataset` and `has` in `datasets/ScribeEnum.ts`, which a Composed Enum gathers from them), the placeholders' cases (`completionsAt`, `parseWritten` and `nodeNamesIn` of `Placeholders`) and the search of the Schema (`SearchOptions` in `schemas/schemaElement.ts`, whose context asks them for the variables of a mob, `variablesOfMob`, which the store answers with `getMobVariables` in `schemas/actions/getMobVariables.ts`); the providers of `src/common` pass the extension's store.
A reader of a Dataset that no file adds to, such as the condition actions of a set (`ConditionActions` in `datasets/conditionActions.ts`) or the Enum that names a Mechanic, reads it with `noNodesInUse`.

### Lambda Mechanics, and the registries of mechanics: `ScribeMechanic.ts`

A registry of mechanics holds the Datasets' Mechanics: `mechanicNamed` and `mechanicOfClass` in `datasets/ScribeMechanic.ts` ask it first, then the Lambda Mechanics of the Nodes in use they are given.
A Node keeps the definition of its Lambda Mechanic as the comment gives it, and each registry builds its own Mechanic from it, so a new registry starts with none, and builds it again once a Lambda Mechanic that it extends has another definition.

### What the store reads again: `readAllAgain`, `changeDocument`

The store reads a document with a view of itself, its Lambda Mechanics with those of the document's new text in place of the old ones (`withLambdasOf`), and changes none of its own fields while it reads.
The store keeps the text of each document, and reads everything again, with no disk read, each time a set of Datasets is put in use: an open document from the editor's text, else from the text it keeps (`readAllAgain`, which `datasetsPutInUse` in `mythicnodes/workspaceSync.ts` calls with the open documents, on the loader's `onDidPutInUse`, wired in `src/common/mythicnodes/utils/NodeEvents.ts`).
An edit or a forget of a document reads again, from the text and the file type the store keeps, the other documents whose text calls a Lambda Mechanic of the document (as `metaskillCalls` in `mechanicLine.ts` spells a call) whose definition, as `lambdaMechanic` finds it, came, went or changed with it, or that extends one that did, at any depth (`changeDocument`): it reads them all, with the store as it is after the change, before it puts any of them in place, so that a read that throws leaves each as it was, and the log says so.
When two files define a Node or a Lambda Mechanic of one name, the first stays first through an edit of it: the new Nodes and Lambda Mechanics of a document take the places of the old ones.

### File types out of use: `kept`, `keepText`

A document whose File type goes out of use, as a Plugin turned off or a Custom dataset taken out can make it, keeps its text alone, with no Nodes, marks or Findings, in a map of its own (`kept`), so that the readers of Nodes never meet it; a save of it, or an edit with `parseOnModification`, keeps its new text (`keepText`), a delete or rename, or the close of one that the patterns leave out, forgets it as it forgets the others, and the set of Datasets that brings its File type back reads it from that text, or the editor's, with no scan and no disk read.

### The scan of the disk, and a new kind of Node: `datasetsPutInUse`

The scan of the disk runs at the first load, in `src/common/datasets/datasets.ts`, and a Node graph opened before it ends is drawn again when it does (`src/common/mythicnodes/utils/startupRead.ts`); after it, a set of Datasets that adds a kind of Node, as a Custom dataset's File type can, has `datasetsPutInUse` read the files of that kind alone from the disk, as the scan would; when the search for them fails, the next set tries again, and when a later set takes the kind out during the search, the set that adds it back searches again.

## File types: `fileType.ts` and `fileTypes.ts`

Two names are close:

- `fileType.ts` decides the file type of a document, and which names are kinds of Node: a Node's kind is its File type, and the File types whose `nodes` is true are the kinds, with no list of them in code ([ADR 0005](adr/0005-mythicmobs-knowledge-lives-in-the-datasets.md)).
  The list of file types comes with the Datasets: each set builds its own (`FileTypes`), with the Schemas of that set.
  A file type whose Plugin `MythicScribe.enabledPlugins` turns off is no kind of Node, and still matches its files, which then have no file type: a file type later in their path does not take them.
- `fileTypes.ts` says what a file type is and makes its regex.
  The build scripts read it too, so it uses nothing of VS Code.

## The Datasets in use: `datasetsInUse.ts`

`datasets/datasetsInUse.ts` holds the Datasets in use, one set, and `putInUse` there is the one way to change them ([ADR 0007](adr/0007-the-nodes-in-use-are-passed-the-datasets-in-use-are-one-holder.md)): it builds a whole new set from the files it is given, in order (the Object types, the Enums, the registries, the Schemas, the condition actions, the placeholders and Meta keywords, the Wiki sources, the External tools, the Special characters, the File types), and swaps it in whole, so that a build that throws leaves the set before in use: change there what is built, and in which order.
Each part is a class or a builder of its module that never reads the holder (`ObjectTypes`, `ScribeEnumHandlerImpl`, `Registries`, `Schemas`, `ConditionActions`, `Placeholders`, `WikiSources`, `externalToolsOf`, `SpecialCharacters`, `FileTypes`), given the parts of the same set that it reads: a Schema resolves its references against the Schemas being built, the condition actions are a view of their Enum, and a Composed Enum reads the Schemas, the registries and the kinds of Node of its set through the `ComposedEnumSources` it is made with, which the build fills as it makes them.
Readers take the part they need from the set in use, `datasetsInUse()`, and ask it.

### Which files a set is read from: `datasetLoader.ts`, `publishedDatasets.ts`

`datasets/datasetLoader.ts` reads the files of a set and hands them to `putInUse`, and logs a build that throws: change there what is read.
It reads the Custom datasets of the settings through `datasets/customDatasets.ts`, and the built-in ones through `datasets/datasetCopies.ts`, which chooses between the Bundled copy and the Downloaded copy and downloads newer data, and `datasets/publishedDatasets.ts`, which says what a Published datasets file is (its shape and its checks) and gives its Datasets in the sections that MythicChecker owns (its ADR 0004), each by its name: `BuiltInDatasets`, with every section there, an empty one in place of one that the file lacks.
A Custom dataset has the same sections: `sectionsOfFile` there checks the shape of both.

### The sections of a Custom dataset: `customDatasets.ts`, `customDatasetParser.ts`

`datasetsOfFile` in `datasets/customDatasets.ts` reads each section of a Custom dataset's file with the readers of `datasets/customDatasetParser.ts`, and gives its Datasets, each with its place in the file, such as `enums.mymode`, which the log names.
It leaves out `plugins`, `minecraftVersions` and a section of no known name, and `addCustomMechanics` the Mechanics of an Object type that no Dataset has, which the loader logs.

### Object types: `objectTypes.ts`

The Object types of the built-in Datasets and of every Custom dataset are built before anything else (`ObjectTypes` in `datasets/objectTypes.ts`), as each has its registry in `datasets/ScribeMechanic.ts` and the Schemas name them, so it does not matter which Custom dataset has a type and which its Mechanics.
A Custom dataset can add a type, and signs and followers to any; a sign that another type has, or of a character that no sign can have, is left out and logged.
A Mechanic line counts the signs of the types that its own type's `followedBy` names; where the Datasets say nothing of what follows, every sign counts: in an entry of a type with no `followedBy`, and in a list of no known type.
Completions offer none of them in the first; in the second, where it is a list in a value, they offer those that can follow the type of the line around it, and under a key that holds no lines, none.
In a group after the sign of a condition, as `?(day && night)`, no sign counts: each name there is a condition (`Group` in `mechanicLine.ts`).

### What a Custom dataset merges into or replaces: `schemaDatasets.ts`, `wikiSources.ts`, `externalTools.ts`

A Custom dataset's Schemas merge into the built-in ones by Option (`withCustomSchemas` in `datasets/schemaDatasets.ts`), and its File types by key, an entry replacing the whole built-in one.
Its Wiki sources merge into those of the built-in Datasets by their name, then by Plugin, a later Custom dataset winning (`WikiSources` in `datasets/wikiSources.ts`).
Its External tools are added after the built-in ones, and one of the name of a tool before it takes that tool's place in the list, whole, with its Tool hooks (`externalToolsOf` in `datasets/externalTools.ts`); "Open External Tool" lists them (`src/common/externalTools/openExternalTool.ts`).

### Enums and Composed Enums: `composedEnums.ts`, `enumSources.ts`

`addEnumDataset` in `datasets/composedEnums.ts` adds an Enum, built-in or Custom: its parts, then its values for the Minecraft version, each after what an Enum of its name has, so that the later wins.
Which values an Enum has in a Minecraft version, from the `versions` of each value, is `valuesInVersion` in `datasets/enumSources.ts`, with the three Enums that the code builds as format (`boolean`, `color`, `rgbcolor`).
The build scripts read the file with it too, so it uses nothing of VS Code.
The `parts` of an Enum, which make it a Composed Enum, say what it is made of, from five sources (`nodes`, `enum`, `objects`, `options`, `values`); `datasets/composedEnums.ts` reads each source, gathers the values at each request, from the Nodes in use that the request gives, as they change with the files, looks a word up without gathering them (`composedEnumHoldsWord`, which the warnings ask of each Link, with the Nodes of the store that asks), and adds the parts of a Composed Enum at a name that an Enum has already to it, as a Custom dataset's do: an Enum with `values` alone becomes a Composed Enum.
The `values` that an Enum has beside its `parts`, and those of another Dataset at its name, are in it as a part of the code's own (`listed`, through `addEnum`).
Reading a file keeps the top-level options of a Node that a `nodes` part asks about (`where`, such as an item's `Type`), and the part follows them through the templates; the Node graph draws a Node with the picture of the first Enum, by name, that has an `icon` and holds it (`composedEnumHolds`, asked by `lookKeyOf` in `mythicnodes/nodeLook.ts`).

### The types of the Datasets: `datasets/types/`

The types of the Datasets are generated from `json-schemas/datasets-v4.shape.json`, the Dataset shape that MythicChecker writes, into `datasets/types/generated.ts` by `pnpm run scripts`; the files beside it, and `FileType` in `fileTypes.ts`, re-export each one under the name its callers import (`SchemaOption` for `SchemaElement`).
Why the types are generated: [ADR 0002](adr/0002-the-dataset-types-are-generated-from-the-dataset-shape.md).

### Datasets in the tests: `testDatasets.ts`, `useDatasets.ts`

The tests give Datasets by their kind and name, through `test/core/testDatasets.ts`, the one place in them that knows how a file of Datasets is written, and put a set in use only through `useDatasets` in `test/core/useDatasets.ts`, which builds it with `putInUse` from those Datasets, the sections of the shipped ones that it names (parsed once per process), and Custom datasets.

## Downloads and copies of Datasets: `DatasetHost`, `datasetCopies.ts`, `fetchWithFallback.ts`, `customDatasetCopies.ts`, `legacyDatasets.ts`

`readAndUseDatasets` in `datasetLoader.ts`, and `readPublishedDatasets`, `downloadNewerDatasets` and `deleteLeftoverStorage` in `datasetCopies.ts`, take a `DatasetHost` (`datasets/datasetHost.ts`): the folder of the Bundled copy, the storage folder, a file system over URI strings, the values kept from one run to the next, whether it is Test mode, whether it runs on the desktop or in the browser, and `fetch`.
The rules stay in the core: `datasetCopies.ts` writes a download as a part file, then renames it, keeps raw's ETag, downloads only with `GitHub` out of Test mode, and deletes what earlier versions and crashes left in the storage; `fetchWithFallback` in `datasets/fetchWithFallback.ts` says when a host failed (`429`, a `5xx`, no answer) and asks the copy elsewhere once, as the download of the Published datasets asks jsDelivr when raw fails; `customDatasets.ts` reads the files and URLs of the Custom datasets that the settings list (an entry without `elementType` by its content: a list is a Bundle, an object with `shape` a file of the Dataset shape), each path at the URI that `customDatasetUri` gives it (a Windows drive path is a file path, on every system; the commands show an entry's file through it too), each URL through `customDatasetCopies.ts`, which keeps the last copy of it that was read whole, with its ETag, in a folder of the storage, uses that copy when the download fails, is broken or holds a Dataset that cannot be read (the readers of `datasets/customDatasetParser.ts`, and `bundleEntries` for a Bundle, reject a Dataset with a field that putting it in use would fail on, such as a Mechanic without its names), and deletes a copy that no load has used for 30 days (the storage is shared by every window, so not by what this window's settings name), and `legacyDatasets.ts` those of the old shape, whose Attributes take their type from their Java class, and whose Enums `conditions` and `auracomponents` are lists of lines: an Attribute of the Dataset shape has the type that it writes.
The extension makes the host from its `ExtensionContext`, with `workspace.fs` and `globalState`, by `datasetHostOf` in `src/common/datasets/extensionDatasetHost.ts`.

## The commands of Custom datasets, and the Dataset catalog: `customDatasetCommands.ts`, `datasetCatalog.ts`

The commands that add, start, remove and bundle Custom datasets, and the setting that lists them, are the extension's, in `src/common/datasets/customDatasetCommands.ts`, which, as `addPluginsFound` in `src/common/providers/configProvider.ts` does, writes to the user settings when `hasWorkspaceSettings` in `src/common/utils/workspaceSettings.ts` says that no folder is open; the file that one starts is `startedCustomDataset` in `datasets/customDatasets.ts`, and the Dataset catalog that one lists is read by `datasets/datasetCatalog.ts`, which downloads it through `fetchWithFallback` and leaves out an entry that breaks the catalog's rules ([ADR 0003](adr/0003-the-dataset-catalog-links-to-custom-datasets-its-publishers-host.md)).

## Plugins on and off, and the settings that a load writes: `enabledPlugins.ts`, `datasetFiles.ts`, `configProvider.ts`

The registries of `datasets/ScribeMechanic.ts` leave out the Mechanics of the plugins that `MythicScribe.enabledPlugins` turns off, but keep their names for the Check `disabled-plugin-name` alone (`disabledPluginsOf`); `placeholdersOf` in `datasets/ScribePlaceholder.ts` leaves out their Placeholder Datasets, whose Plugin is the name they are under, and puts the Placeholders and Meta keywords of the Custom datasets over the built-in ones, merged among themselves in the order of the Custom datasets, a later one winning whatever its Plugin (the built-in Placeholders merge by their rank in the list of Plugins); `FileTypes` in `fileType.ts` gives the files of their File types none; `loadDatasetsWhenPluginsChange` in `src/common/datasets/datasets.ts` loads the Datasets again when the setting turns a plugin on or off (`pluginsTurnedOnOrOff`).
`enabledPlugins.ts` says what the setting means: a Plugin that it does not name is on (`pluginIsOn`, through which the extension's `isPluginEnabled` reads it, writing nothing), whether a change of it turns one on or off, and what a load adds to it (`withPluginsFound`).
Which Plugins it lists, and the fallback of the Minecraft version, come from the load: `readAndUseDatasets` gives a `LoadReport` (`reportOf` in `datasets/datasetFiles.ts`) once the set is in use, naming each Plugin of its Datasets, whatever the setting turns off (the built-in `plugins`, then the Plugins of the Custom datasets' Mechanics, Placeholders, File types and Schema options, `customPlugins` in `datasets/customDatasets.ts`), and whether `MythicScribe.minecraftVersion` named a version that the built-in Datasets lack, so that the newest is used (`builtInFileOf` in `datasets/datasetFiles.ts` chooses it, from the setting as written, which `settings.ts` gives).
`loadDatasets` in `src/common/datasets/datasets.ts` then writes the settings through `src/common/providers/configProvider.ts`: `resetMinecraftVersion` resets the version in the scope that set it and logs a warning, and `addPluginsFound` adds each Plugin that the setting does not name, as on, and writes it only when it added one.

## The workspace and the store: `WorkspaceSync` in `workspaceSync.ts`

`WorkspaceSync` in `mythicnodes/workspaceSync.ts` takes a `WorkspacePort`, as the loader takes a `DatasetHost`: it finds files, with the patterns of the settings, relative to the workspace folder, in the workspace or under a folder, says whether a URI is in a workspace folder, and whether a path is a file, a folder or gone, reads the bytes of a file, lists the open documents with their text, and hears the time of each step of a scan through `timings`.
The rules stay in the core: which text it reads (the open document's, else the bytes, decoded by their BOM, with the file type the file has once they are read), and what a file or folder created, deleted or renamed, a document saved, edited or closed, does to the store.
Its reads of the disk run one after the other (`inTurn`), so that the newest text is the one stored last.

### Changes on disk: `changedOnDisk`, `diskBatches.ts`

From the scan on, it also hears from a watcher each path that any program creates, changes or deletes (`changedOnDisk`), VS Code included, whose own events come as well: the paths are read in batches, once they pause (`DiskBatches` in `mythicnodes/diskBatches.ts`), with at most one batch that waits while another is read, and the marks are drawn once per batch.
What is at a path when its batch is read counts, not what the watcher said of it; a path that cannot be looked at, such as a locked one, keeps what the store holds, and is looked at again with the next batch.
The disk is asked only of the paths that matter (`pathsThatMatter`), so that a log that a server keeps writing costs nothing: those of files of Nodes, those of documents held or open, and a path created where the store holds documents or under a MythicMobs folder.
Any other path created while the store is empty can be a folder with the first files of Nodes, such as a server folder moved in, which the watcher tells as one path: those wait for a longer pause (`LONG_WAIT`), then one search tells what is under them (`readFirstFolders`), so that a build or an install of packages in a workspace with no file of Nodes costs no look at each path.
A file that the store holds is read again with no search; for the files of Nodes it does not hold, and for folders, one search of the workspace says which the patterns take.
Before the scan, nothing is watched.

### Open documents

An open document that the store holds keeps the editor's text, so that a save still follows `parseOnSave`; with `parseOnSave` on, a batch reads it if it has the new text of its file, which `parseOnModification` off did not bring to the store (`readOpenAsSaved`).
If its file is gone, it is forgotten when it closes (`documentClosed`), and one opened with another text than the store holds, as its file changed just before, is read then (`documentOpened`).

### Files that the patterns leave out: `mayBeLeftOut`

A file in a workspace folder that a search with the patterns does not find is left out: created, moved or renamed in VS Code, it is not read, and edited or saved, it is read while it is open and forgotten once it closes, with no scan too.
The sync keeps the files that its searches found, until the patterns change (`foundFiles`, `mayBeLeftOut`), so that only a document that none found yet costs a search when it closes, in the batch; one open again by then, as after a change of language, is left alone.
The patterns are not asked about a file in no workspace folder, as a search of the workspace never finds it: edited, saved or created, it is read, and stays known once it closes.
Only a folder there, created, moved or renamed in VS Code, has its files searched for, from itself and with the patterns.

### The extension's port and events: `NodeEvents.ts`

The extension's port and its events are in `src/common/mythicnodes/utils/NodeEvents.ts`, which writes the steps of the scan to the log, where `scripts/bench/scan.ts` reads them, and draws the marks again when an event says they changed, or when `MythicScribe.decorationOptions` or `MythicScribe.toolHooks` does.
It passes on the edits of files alone: a `git:` document of a diff has the path of the file, so its text would enter the store beside the file's.

### The workspaces of the tests and of `check-configs`: `memoryWorkspace.ts`, `checkFolder.ts`

The tests read a workspace in memory, `test/core/memoryWorkspace.ts`.
`pnpm run check-configs` reads a folder on disk, with no open documents, in `scripts/core/checkFolder.ts`.

## Marks: `markKinds` in `readNodes.ts`, `NodeDecorations.ts`, `externalToolIcons.ts`

The store keeps every mark, shown or not, and `shownMarksOf` gives those that the settings show; `edited` drops those that an edit made wrong, with `parseOnModification` off.
Neither names a kind: each kind of mark has one record beside where `readNodes` makes it (`markKinds` in `mythicnodes/readNodes.ts`), which says which edits make a mark of it wrong (its row moved, its row typed in, the rows that a Tool hook's Mark `reads`) and whether the settings show it: `MythicScribe.decorationOptions` for a delay or a metaskill's CodeLens, through `decorationShown` of the core's settings, and `MythicScribe.toolHooks` for a Tool hook's Mark, asking `isToolHookShown` in `toolHooks.ts`; `NodeDecorations` in `src/common/mythicnodes/utils/NodeDecorations.ts` draws each with its tool's icon, which `ExternalToolIcons` in `src/common/externalTools/externalToolIcons.ts` writes once to the extension's storage, from the file that `externalToolIconFile` gives.

## URLs to other sites: `outgoingUrls.ts`, `openUrl.ts`

`outgoingUrl` in `outgoingUrls.ts` makes every URL that the extension sends to a site it does not run: it adds the tags of where the URL is shown (`utm_campaign`, the feature, and `utm_content`, where the click was) after the URL's own query and before its anchor, and none to MythicScribe's own GitHub.
The extension opens a URL only through `openUrl` in `src/common/utils/openUrl.ts`, which asks `outgoingUrl` for it: "Open External Tool" in `src/common/externalTools/openExternalTool.ts`, the `external` options of the logger, and the CodeLens of a Tool hook's Mark, whose command, `MythicScribe.openToolHook`, hands it the tool's URL, `{ campaign: 'tools', content: 'mark' }` and the parameters.

### The URL of a Tool hook, and Special characters: `toolHooks.ts`, `specialCharacters.ts`

The link of a Tool hook is made by `toolHookUrl` in `toolHooks.ts`, through `outgoingUrl`, in the campaign `tools` with the Tool hook's form as its content, from the parameters of its `query` and its `anchor`: the value, another attribute of the value's Mechanic line, by any of its names, or else its default value in the Datasets (`attributeValueOf` in `mechanicLine.ts`; none for an Option's value), a constant, or the text that a map gives the value's Text kind, else its `otherwise`, else none (`textOfKind`), each value of a Mark of scope `node` by its own kind.
A `value` parameter is sent with each Special character turned back into its character by the `turnedBack` of the set's `SpecialCharacters` in `datasets/specialCharacters.ts`, in one pass from the left, as MythicMobs reads them: what a tag gives is not read again, so `<^dot2>` gives `<^dot>`.
The Special characters in use are those of the built-in Datasets, with the Custom datasets' merged in by tag, a later Custom dataset winning (`SpecialCharacters`, built with the set); with none, a value is sent as written.

### Links in hovers and completions, and the Wiki source: `outgoingMarkdown`, `wikiSources.ts`

The links that VS Code opens itself, those of a hover and of a completion's Markdown documentation, are made when the text is: `outgoingMarkdown` in `outgoingUrls.ts` gives each `[text](url)` of an `http:` or `https:` URL the URL that `outgoingUrl` makes, in the campaign `wiki` (its escapes read first, so `\)` is a `)` of the URL, and written back escaped where Markdown needs it), and leaves an image as it is (`![alt](url)`, `<img src>`), as it loads without a click, and what is shown as written: a link in a code span, a fenced code block or an indented one (also in a list item), or after an escaped `\[`.
Before the tags, it puts each link on the Wiki source that `MythicScribe.wikiSource` chooses, through the `onChosen` of the set's `WikiSources` in `datasets/wikiSources.ts`: a link made absolute (`new URL`, so a `..` climbs out) that starts with a base of a Plugin's wiki of a Wiki source in use, the longest that it starts with, gets the chosen source's first base for that Plugin in its place, unless the chosen source does not publish that Plugin's wiki or no source in use has its name.
It reads the setting through `settings.ts` at each link, so a change reaches the next hover, and the Placeholders' completions, made at each request, with nothing loaded again.
The Wiki sources in use are those of the built-in Datasets, with the Custom datasets' merged in by `WikiSources`, built with the set.
Every hover text of `hoverText.ts` is made through its `hoverText`, which sends it through `outgoingMarkdown`; every completion item leaves the core through `completionsAt`, which sends its Markdown documentation through it, whatever family made it.
The `detail` of a completion, and any documentation given as a plain string, are plain text, with no link to click: they stay as the data writes them.

## Providers: `registerProviders.ts`

Providers register once, in `src/common/providers/registerProviders.ts`, and answer only for MythicMobs files.

## The formatter: `formatter.ts`, `flowRows.ts`, `mechanicLineLayout.ts`, `whatFileSays.ts`

`formattedText` lays out the YAML tokens of a file, blanks and comments included: what is a key, a comment or a value in quotes is what the YAML reader of `whatFileSays.ts` says, and the text is not searched for them again. So the formatter does not ask `textPlaces.ts` what is a comment. The two agree on a text in quotes on one row; in one over several rows, that module takes a ` #` for a comment ([why](#comments-and-row-breaks-textplacests)), and the formatter would cut the text there. `src/common/formatter/` only hands it the document, with the indent that VS Code gives for it. It works through `formattedSafely` in `whatFileSays.ts`, which gives nothing, and logs the row, when the server cannot load the file, when `readYaml` cannot read all of it, or when the formatted text would say something else: `formattedText` then gives the text as it was.

`partsOfLine` is the reader of Mechanic lines, telling its brackets. It takes the braces after any word for those of an object, unlike the other readings, and a bracket with no partner for a part of a text. A text in quotes inside a plain value is what `quotedTexts` gives, those in backticks included ([why](#texts-in-quotes-on-a-mechanic-line-linequotests)). The formatter keeps such a text as written, its rows too, and `whatFileSays.ts` compares it letter for letter. The brackets of the inline skill that a condition casts are parts of a `cast`, and the space before its `[` stays: without it MythicMobs reads no skill, which `differenceOf` does not see.

The formatter writes right what the Check `style` reports, at any level, by asking the `badStyles` of `fileTextOf`: not in a file with no file type, one that `isParsingOff` says not to read, or on a row where a line comment silences `style`. It does so in the text that it has laid out, where each key is as the reader of the rows finds it (`skills :` is `skills:` there), and lays that out again. `repaired` in `whatFileSays.ts` takes such a change only where its `isInPlace` says that the YAML has the same thing there as the rows, as a row of a text in quotes can look like a key: under the same keys (`under` of a `PlacedBadStyle`), a whole key, read for that name by `KeyNames` among all those of its section, or blanks in a value outside its texts in quotes. In a file with an alias it takes none, as the alias says a section again in another place. What it does not take stays as written, and the rest of the file is formatted. `differenceOf` lets each part of the formatted text be as in the file or as in what `repaired` gives.

For `differenceOf`, a blank between two words is part of what a file says. Only a plain value may differ in its layout, outside its texts in quotes: in how many blanks there are, in those beside a bracket or a `;`, and in a `;` before a closing bracket (`withoutLayout`). That there is a blank between a word and a `{` is no layout: MythicMobs drops the braces of a mechanic after one. Nor is one after a `}`, but before an entry: without it MythicMobs drops what follows the braces. Nor is a tab, but one before an entry with no `<#>` before it: MythicMobs splits a line at spaces alone, and runs the entry after a `<#>` and a tab, so `mechanicLineLayout.ts` breaks no row there. A blank is a space, a tab or a row break, as in YAML: a no-break space is a letter. So a rule in `mechanicLineLayout.ts` may break a row only at such a blank, or beside a bracket or a `;`. The formatter adds no blank without a purpose: a collection in brackets that stays on one row keeps its own (`flowRows.ts`).

`whatFileSays.ts` takes what SnakeYAML takes, not what the `yaml` package does by itself: a key written twice in a section, the rows inside `[ ]`, `{ }` and quotes at any indent, and a value on its own row below a comment such as `#c`, whose column says nothing about the next row. For the last two it sets fields of the package's `Lexer` that the package keeps private, so a new version of `yaml` can break it: the tests in `test/core/suite/whatfilesays.test.ts` tell. What is below a `? ` key with no `:` the package drops with no error, where SnakeYAML takes a text there for the value of the key: `readYaml` does not read it, but gives a fault with `isDropped`, so that the formatter leaves the file alone and the log does not say that the server cannot load it.
