# Custom datasets use the Dataset shape

A **Custom dataset** is written in the same format as the **Published datasets**: `{ "shape": 4, "datasets": { "enums": { "mymode": <Dataset> } } }`, where the section says what kind each **Dataset** is and the key is its name, and the **Dataset shape**'s rules apply to each Dataset as they are, so an author writes `""`, `null` or `[]` for what they have nothing to say about. At a built-in name it merges into the built-in Dataset, and its own entries win. We chose this so that a Custom dataset can add everything a built-in one can, Schemas and File types included, and every kind MythicChecker adds later, with no format of this repo's own to keep in step.

Decided on 2026-12-10. Research: `.scratch/dataset-hosting/research.md` §8. Shape 4, which replaced the file paths of shape 3 with sections and names, was decided on 2026-12-14: `.scratch/dataset-shape-4/spec.md`.

## Considered Options

- **One `elementType` per kind**, as the old format has for Mechanics and Enums: rejected. Each new kind would be a new format and new code here.
- **Fields made optional for Custom datasets**, in the shape or in a schema generated from it: rejected. In the shape, the built-in types would turn optional and the code would stop compiling; a generated schema cannot relax `required` through `$ref`, so it would be a transformed copy, and the loader needs the same values anyway.

## Consequences

- Custom datasets are tied to the shape number. The extension converts a file of the shape before its own and leaves out older ones. A change that would refuse a file the shape accepted before takes a new shape number, and the converter is written in the same change; within one number MythicChecker adds only optional fields and new sections.
- Shape 4 has no such converter: no stable release read shape 3, and the **Dataset catalog** was empty. A file of shape 3 is left out, and the log names it, its shape and the one that is read.
- Of the sections, a Custom dataset cannot have `plugins` and `minecraftVersions`, which list what the built-in Datasets are about.
- Authors get warnings from `json-schemas/custom-datasets-v4.schema.json`, a small root written by hand that points into the `$defs` of the shape beside it: the shape's own root requires `build` and refuses `$schema`. The loader runs no schema; it reads what it can.
- The old format (`elementType` and `{ "version": 2, "data": … }`) is still read, and nothing makes it any more.
