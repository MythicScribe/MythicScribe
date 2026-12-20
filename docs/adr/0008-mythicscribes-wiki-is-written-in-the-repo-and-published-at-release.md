# MythicScribe's wiki is written in the repository and published at each release

The pages of MythicScribe's GitHub wiki are written in `wiki/` of this repository, and a workflow mirrors that folder to the wiki at each release, deleting what the folder does not have and overwriting edits made in the browser. We chose this so that a page changes in the same pull request as the code it describes, under review and CI (a test holds the Custom dataset examples of a page equal to fixtures), and so that the pages describe the version the Marketplace serves, not the unreleased work on `master`. The GitHub wiki edited by hand went stale for a year: nothing tied it to the code.

Decided on 2026-12-20. Spec: `.scratch/user-wiki/spec.md`.

## Considered Options

- **Editing the GitHub wiki by hand**: rejected. No review, no CI, and nothing reminds a change to update it.
- **Everything in the README**: rejected. The Marketplace page shows the whole file, and the reference for people who write Datasets buried the front page.
- **A `docs/` folder read on GitHub, without the wiki**: rejected. The maintainer keeps the wiki on, and `docs/` holds the contributor docs.
- **Publishing at every push to `master`**: rejected. The pages would describe features no release has yet.

## Consequences

- An edit made on the wiki in the browser is lost at the next publish; every page's footer says where to edit it.
- A fix to a page reaches readers at the next release, or when the maintainer runs the publish by hand.
