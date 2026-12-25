# Merging a release pull request publishes the release, and a nightly rehearses it

A release starts when `main` gets a version in `package.json` that has no tag, which only a merged pull request brings; before, the maintainer pushed a tag. The workflow publishes to the Marketplace first, waits until the Marketplace lists the version, and only then makes the tag, the GitHub release and MythicScribe's wiki. Every night the same workflow file, environment and Marketplace policy publish `main` as a Marketplace pre-release, so what would stop a release (the sign-in, the Marketplace's scans, its rules) stops a Nightly first.

Decided on 2026-12-25.

## Considered Options

- **Pushing a tag by hand**: we did this, and dropped it. The release commit went to `main` with no pull request, a failed release meant moving its tag, and GitHub had the release before the Marketplace had accepted it.
- **Changesets**: rejected. It writes its own headings in the changelog in place of Added, Changed and Fixed, its prerelease mode fits this repository's builds badly, and only one file here holds the version.
- **An approval of each release in GitHub**: rejected. The one maintainer would approve their own merge, and Nightlies would need another environment and policy, so they would no longer test the ones a release uses.
- **Nightlies in a workflow file of their own**: rejected. A Marketplace policy names one workflow file, so they would test another policy.
- **A nightly sign-in that publishes nothing**: rejected. It misses the Marketplace's scans and content rules.
- **Even minor numbers for releases and odd ones for Nightlies**: rejected. VS Code recommends it, but its update code only compares versions and reads the pre-release mark, and releases would skip every other number.

## Consequences

- The Marketplace takes no version with a prerelease part, so a Nightly has a plain one: the last release's, with the commit number as the patch (1.8.1050 after 1.8.0). A patch of 1000 or more is therefore a Nightly's, never a release's.
- A release that only raises the patch (1.8.1) sorts below the Nightlies before it. Their users stay on the Nightly, and get the fix with the next one.
- `package.json` on `main` holds the version of the last release, never the next one.
- Renaming the workflow file or the environment needs a new policy on the Marketplace first.
