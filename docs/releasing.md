# Releasing

Merging a pull request that changes `version` in `package.json` publishes the release: nobody pushes a tag. The steps, in order:

1. On a branch, run `pnpm run release <version>`, for example `pnpm run release 1.8.0`. It writes the version in `package.json` and gives it the Unreleased section of `CHANGELOG.md`, which becomes the notes of the GitHub release as it is. The version is above the last one, with a patch below 1000.
2. Commit both files, for example `release: 1.8.0`, and open a pull request to `main`.
3. Merge it when CI passes. The merge is the approval: nothing asks again.

Every night the same workflow publishes `main` as a [Nightly](#nightlies).

## What the workflow does

`.github/workflows/release.yml` runs on every push to `main`, which can publish only a Release, and every night and when started by hand, which can publish only a [Nightly](#nightlies). Its jobs, in order, for a Release:

1. `version` finds the version to release: the one in `package.json`, when it is that of a Release and has no `v<version>` tag (`scripts/pendingRelease.ts`). On most pushes there is none, and the run ends here. It fails when it cannot read the tags, or when `CHANGELOG.md` has nothing under the version's heading.
2. `checks` calls `ci.yml`.
3. `package` makes the `.vsix` with the newest Published datasets, and keeps it with the notes as the artifact `vsix` of the run.
4. `publish` sends that `.vsix` to the VS Code Marketplace. Only this job can sign in there, so it runs no build and no install script of a dependency.
5. `live` asks the Marketplace, signed out, until it lists the version as validated (`scripts/marketplace.ts`). It gives up after 90 minutes.
6. `github-release` tags the commit that was packaged, and creates the GitHub release with the same `.vsix`.
7. `wiki` publishes [MythicScribe's wiki](#mythicscribes-wiki) from that commit.

One run goes at a time, Releases and Nightlies alike, and the others wait for it in their order: a push during a release waits, then finds the tag and ends. A release merged while a Nightly runs waits for its end too, which can take two hours when the Marketplace is slow.

The `package` job stops when:

- the download of the Published datasets, `datasets-v4.json`, fails, 3 times in a row when GitHub's host is at fault, or is not whole, valid JSON of the shape this version reads, with a build number;
- they do not fit the Dataset shape, `json-schemas/datasets-v4.shape.json` ([CONTRIBUTING.md](../CONTRIBUTING.md#check-before-you-push) says what to run);
- they change a tracked file when packaging runs `pnpm run scripts` (`package.json`), in more than the Minecraft versions that `MythicScribe.minecraftVersion` lists: run `pnpm run scripts`, and commit in a pull request;
- the `.vsix` has a file that `VSIX_FILES` in `scripts/checkVsix.ts` does not list, or lacks one that it does: name a file that the extension does not need in `.vscodeignore`, and list one that it does. The CI run of a pull request checks the same;
- the `.vsix` does not list exactly the Minecraft versions of its `datasets-v4.json`. The commit can list fewer, which is expected;
- a Nightly lacks the Marketplace's pre-release mark, or a Release has it.

## When a release fails

When there is nothing to fix in the code, use "Re-run failed jobs" on the run's page: it goes on from the job that failed, with the same `.vsix`. Never use "Re-run all jobs", which packages another one. A re-run uses the workflow and the scripts of its own commit, and GitHub allows it for 30 days.

When the fix needs a commit, open a pull request with it. Its merge starts the release again, as the version still has no tag. It cannot fix a version that the Marketplace already has: finish the run that published it, or release the next version.

Finish or fix a failed release before you merge anything else. Until the version has its tag, every push to `main` starts the release again from its own commit, also one that waited behind the failed run. When the Marketplace has the version, such a run fails in `publish` with `... already exists.` When it does not, that commit becomes the release, with whatever was merged since, which the notes may not name.

By the job that failed:

- **`publish`**, signing in: see [below](#signing-in-to-the-marketplace).
- **`publish`**, with `... already exists.`: the Marketplace has the version, and a re-run fails the same way. When an earlier run published it, use "Re-run failed jobs" on that run. When it was this run, in an attempt that failed after the upload, wait until the version is live, download the artifact `vsix` of the run, and finish by hand: `gh release create v<version> --target <commit of the run> --title v<version> --notes-file release-notes.md mythicscribe-<version>.vsix`, then `wiki.yml` on the tag.
- **`live`**, when the Marketplace has the version but has not validated it: [its management page](https://marketplace.visualstudio.com/manage) says why. When it is only slow, "Re-run failed jobs" waits again. When it refused the version, release the next one.
- **`live`**, when the Marketplace never listed the version: `vsce` can say "Published" for an upload that was lost ([microsoft/vscode-vsce#1354](https://github.com/microsoft/vscode-vsce/issues/1354)). When the management page does not show the version either, run the `publish` job again with the button beside it, which also runs the jobs after it. "Re-run failed jobs" only waits again.
- **`github-release`**, when GitHub refuses the tag: it can refuse one on a commit whose workflow files are no longer those of `main`. Push it by hand, `git tag v<version> <commit of the run>` and `git push origin v<version>`, then use "Re-run failed jobs": the job accepts a tag that is already on that commit.
- **`wiki`**: the release is out. Use "Re-run failed jobs", or run `wiki.yml` by hand on the tag.

## Nightlies

`release.yml` runs every day at 05:17 UTC, after the daily CI run. To start one sooner, such as for a fix that the users of Nightlies wait for: Actions tab, "Release", "Run workflow", on `main`. On another branch it publishes nothing.

Such a run never makes a Release, a tag, a GitHub release or a wiki, also when the version in `package.json` waits to be released. It goes through the jobs above up to `live`, with these differences:

- `version` makes the [version](#the-version-of-each-build) from the commit number. When the Marketplace already has that version, validated or not, `main` has no commit since the last Nightly: the run says so and ends. It asks five times before it takes a no, and fails when it cannot read an answer (`scripts/marketplace.ts`).
- `package` stamps the version into the `.vsix` only, and marks it as a pre-release. A Nightly has no notes, so `CHANGELOG.md` needs no section for it.

A Nightly rehearses a release. It catches what would stop one in the checks, in packaging with the newest data, in the sign-in, and in the Marketplace's own checks and scans. It misses:

- the jobs that only a Release has: the tag, the GitHub release, its notes, and the wiki;
- whatever breaks while `main` has no new commit: such a night does not even sign in.

So read a failed Nightly as a failed release: the same cause would stop the next one. GitHub mails the failure to one person, and turns the schedule off after a while: see [CONTRIBUTING.md](../CONTRIBUTING.md#check-before-you-push). The list [above](#when-a-release-fails) says what the failure of each job means, but a Nightly needs less:

- Fix the cause, in a pull request when it is in the code. The next night tries again, with another number when `main` has a new commit. To know sooner, use "Re-run failed jobs" when nothing changed in the code, or start a run by hand.
- When the Marketplace has the version, but refused it or is still validating it, the next nights skip that number. After a refusal, the next commit on `main` gets another one.
- In `publish`, `... already exists.` means that the Nightly is there: there is nothing to finish by hand.

## Signing in to the Marketplace

The `publish` job signs in with [Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension), and no token is stored: `vsce publish --oidc` exchanges the job's GitHub OIDC token for a Marketplace login that lasts 15 minutes. The Marketplace accepts it through a policy of the publisher `Lxlp`, under "Trusted Publishing" on [its management page](https://marketplace.visualstudio.com/manage), which must name exactly:

- Repository owner: `MythicScribe`
- Repository: `MythicScribe`
- Workflow: `release.yml`
- Environment: `vscode-marketplace`

Before you rename any of the four, change the policy. When the sign-in fails, nothing was published, and the error says what to fix:

- `Marketplace OIDC token exchange failed with ...`: the Marketplace refused the sign-in. Compare the policy with the names above, then use "Re-run failed jobs".
- `... failed: ...`, with no HTTP status: GitHub or the Marketplace could not be reached. There is nothing to fix: use "Re-run failed jobs".
- `GitHub Actions did not provide an OIDC token request URL and token`: the `publish` job has lost its `id-token: write`. Give it back in a pull request.

## The frozen `master` branch

The default branch is `main`. `master`, its name before, is still on GitHub, frozen where `main` began: nothing is merged or pushed there. Do not delete or rename it. The versions up to 1.7.8 download their data from its `data/` folder, and their README shows images from its `demos/`, through `raw.githubusercontent.com`, which does not redirect the files of a renamed branch.

## MythicScribe's wiki

After the GitHub release, the `wiki` job of `release.yml` calls `.github/workflows/wiki.yml`, which makes MythicScribe's GitHub wiki exactly the files of `wiki/`: a page the folder lacks is deleted, and an edit made in the browser is overwritten. It commits as `github-actions[bot]`, with the source commit's SHA in the message, and commits nothing when the wiki already matches. To run it by hand on the tag of a release: Actions tab, "Run workflow", choose the tag.

`wiki.yml` can be run by hand on any branch or tag, for a fix that cannot wait for a release. Run on `main`, it publishes whatever `main` says, unreleased features included, so pick when. If the push is refused, the organization does not let `GITHUB_TOKEN` write: change that setting of the organization.

## The version of each build

`version` in `package.json` is that of the last Release. `scripts/buildVersion.ts` makes the others from it and the commit number, `git rev-list --count HEAD`. With `1.8.0` in `package.json`, at commit number 1050:

| Build                       | Version                                                                               | Example                        |
| --------------------------- | ------------------------------------------------------------------------------------- | ------------------------------ |
| Release                     | any `major.minor.patch` with a patch below 1000                                       | `1.8.1`, `1.9.0`               |
| Nightly                     | the major and minor of the last Release, with the commit number as the patch          | `1.8.1050`                     |
| Dev build of `main`         | the next minor, `-dev.<commit number>`, `+sha.<short SHA>`                            | `1.9.0-dev.1050+sha.88d6a6f`   |
| Dev build of a pull request | the next minor, `-pr.<number>.<commit number>`, `+sha.<short SHA of its last commit>` | `1.9.0-pr.57.1050+sha.88d6a6f` |

They follow [SemVer](https://semver.org), and sort in this order: 1.8.0, 1.8.1, the Nightly, the Dev builds of `main`, those of pull requests, 1.9.0. The SHA does not count in the order. The Marketplace takes no version with a prerelease part, so that of a Nightly has none, and only its patch, 1000 or more, tells it from a Release (`isReleaseVersion` in `src/core/releaseVersion.ts`).

## Dev builds

`.github/workflows/ci.yml` publishes the dev builds. On a pull request and on a push to `main`, its `checks` job packages the extension with the version of a Dev build ([above](#the-version-of-each-build)), and uploads it as an artifact named `mythicscribe-<version>`. `package.json` keeps its version, and nothing is committed or tagged: `vsce package` takes the version with `--no-update-package-json`. The version of a pull request's build has the number of the pull request, because the merge commit that CI checks out can have the commit number of a later build of `main`; its SHA is that of the pull request's last commit. The daily run, and a run that `release.yml` called for a Release or a Nightly, package as a check only: they stamp and upload nothing.

On a push to `main` whose checks pass, the `dev-release` job moves the `dev` tag to the commit through the GitHub REST API, and replaces `mythicscribe-dev.vsix` on the "Dev Build" prerelease, whose notes give the version and the commit number. It publishes nothing when `dev` already points at a newer commit, as builds of quick pushes can finish in either order, and it stops when it cannot read an existing `dev` tag. One `dev-release` job runs at a time, and a pending one gives way to the next push's, so after quick pushes `dev` can stay one commit behind until the next push. A pull request publishes nothing: its .vsix is only the artifact of its run.
