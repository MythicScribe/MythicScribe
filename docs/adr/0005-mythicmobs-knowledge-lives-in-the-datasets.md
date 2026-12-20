# MythicMobs knowledge lives in the Datasets, and MythicChecker writes all of it

What MythicScribe knows of MythicMobs and its sister plugins is vocabulary: names, and which name goes where, such as which File types hold **Nodes**, which Enums list which Nodes, which Options name a template, which **Object types** there are and which sign starts each. That vocabulary lives in the **Datasets**, and MythicChecker writes every fact of it, the hand-written ones included. The code keeps the grammar (how a **Mechanic line**, a placeholder or an inline condition is built, `skill:Name`) and the editor's behaviour (formatting, quick fixes, **Checks** and the wording of **Findings**, how the graph draws, the typing shortcuts). The measure: anything that would force a new MythicMobs feature into an extension release goes to the data. We chose this so that a new MythicMobs release needs a new data build and no extension release, and so that a **Custom dataset** can teach the extension everything a built-in Dataset can.

No copy of a moved fact stays in code, not even as a fallback: the **Bundled copy** always holds the shape the extension reads, and it is the only fallback. A fact is an optional field or a new section of the **Dataset shape**, and an absent field means what a Custom dataset gets today (a File type with no `nodes` holds no Nodes); its number goes up only when a fact takes the place of another, as in shape 4, which has the Object types as data and no inline condition among them. The first fact moved is the kinds of Node: a Node's kind is its File type, and the File types whose `nodes` is true are the kinds.

Decided on 2026-12-10. Spec: `.scratch/data-holds-the-facts/spec.md`, "What moves and what stays". Amended on 2026-12-14, when the Object types moved to the data: `.scratch/dataset-shape-4/spec.md`. Amended again on 2026-12-19, when the look of the Node graph moved to the data: a File type's `icon` (its picture, `image`, and its `color`) and an Enum's `icon` are data, and the code keeps how an absent one is drawn: `.scratch/node-graph-redesign/spec.md`.

## Considered Options

- **Hand-written data in this repo**, a data file of its own for the facts MythicChecker cannot read from the plugins' code: rejected. It would be a second source of Datasets beside the Published datasets, which this repo never edits, with its own format to keep in step with the shape, and a Custom dataset could not reach what it holds. MythicChecker writes those facts by hand in its own `datasets/` instead.
- **Facts kept in code**, as the 18 kinds of Node in `objectInfos.ts` were: rejected. Each new File type, Enum or template Option of MythicMobs would wait for an extension release, and a Custom dataset could not add one.
- **A fallback copy in code**, used when the data lacks a fact: rejected. Two copies drift, and the code would answer for a fact the data had dropped on purpose. The Bundled copy already holds every field the extension reads.

## Consequences

- MythicChecker must publish a fact before the code stops holding it: the tickets of `.scratch/data-holds-the-facts/` waited for build 4 of the Published datasets, which breaks the Links of the code before them, so they land together on one branch.
- A Custom dataset can add a File type with `nodes`, and its files hold Nodes, with Links and Findings, with no code change.
- A Custom dataset can add an Object type, with its sign, and its Mechanics get completions, hovers, Links and Findings, with no code change. The code names a type only for a rule of the grammar that no field can say, such as the `:` of a trigger or the operators of a condition.
- Which names are kinds of Node, and which Object types there are, is known only once the Datasets are in use: a test reads the Bundled copy or writes a Dataset of its own.
