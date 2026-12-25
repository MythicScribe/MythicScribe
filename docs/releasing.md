# Releasing

Pushing a `v<version>` tag runs `.github/workflows/main.yml`, which packages the extension and publishes it to GitHub and the VS Code Marketplace. Before it packages anything, it stops if the tag does not match `version` in `package.json`, or if `CHANGELOG.md` has no `## [<version>]` heading. It packs the newest Published datasets, `datasets-v4.json`: it stops if their download fails or is not whole, valid JSON of the shape this version reads, with a build number, or if they do not fit the Dataset shape, `json-schemas/datasets-v4.shape.json` ([CONTRIBUTING.md](../CONTRIBUTING.md#check-before-you-push) says what to run). It also stops if they change a tracked file when packaging runs `pnpm run scripts` (`package.json`), in more than the Minecraft versions that `MythicScribe.minecraftVersion` lists: run `pnpm run scripts`, commit, push, then move the tag to that commit: `git tag -f v<version>`, then `git push -f origin v<version>`. The tagged commit can list fewer Minecraft versions than its `.vsix`, which is expected; the release stops if the `.vsix` does not list exactly those of its `datasets-v4.json`.

Steps, in order:

1. In `package.json`, set `version` to that of the release (for example `1.7.8` becomes `1.8.0`), with a patch below 1000.
2. In `CHANGELOG.md`, rename `## [Unreleased]` to `## [<version>]`, exactly that, with no date. Above it, open a new empty `## [Unreleased]`.
3. Commit, for example `release: 1.8.0`.
4. Tag that commit `v<version>`, for example `git tag v1.8.0`.
5. Push the commit, then the tag: `git push`, then `git push origin v<version>`.

## Signing in to the Marketplace

The `release` job signs in with [Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension), and no token is stored: `vsce publish --oidc` exchanges the job's GitHub OIDC token for a Marketplace login that lasts 15 minutes. The Marketplace accepts it through a policy of the publisher `Lxlp`, under "Trusted Publishing" on [its management page](https://marketplace.visualstudio.com/manage), which must name exactly:

- Repository owner: `MythicScribe`
- Repository: `MythicScribe`
- Workflow: `main.yml`
- Environment: `vscode-marketplace`

When you rename any of the four, check the policy before the next release.

The Marketplace step comes after the GitHub release, so when the sign-in fails, the version is on GitHub and not on the Marketplace. The error says what to fix:

- `Marketplace OIDC token exchange failed with ...`: the Marketplace refused the sign-in. Compare the policy with the names above.
- `... failed: ...`, with no HTTP status: GitHub or the Marketplace could not be reached. There is nothing to fix.
- `GitHub Actions did not provide an OIDC token request URL and token`: the `release` job has lost its `id-token: write`.

Then finish the release with "Re-run failed jobs" on the run's page, which also runs the `wiki` job. It is safe with the GitHub release there: the job packages again, with the Published datasets of that moment, and replaces the `.vsix` of that release with the one it publishes. A re-run keeps the `main.yml` of its commit, so when the fix is a commit, move the tag to it instead, as above.

When the error is `... already exists.`, the Marketplace has the version already, and a re-run fails the same way. Only the wiki is left: run `wiki.yml` by hand on the tag (see [below](#mythicscribes-wiki)).

## The frozen `master` branch

The default branch is `main`. `master`, its name before, is still on GitHub, frozen where `main` began: nothing is merged or pushed there. Do not delete or rename it. The versions up to 1.7.8 download their data from its `data/` folder, and their README shows images from its `demos/`, through `raw.githubusercontent.com`, which does not redirect the files of a renamed branch.

## MythicScribe's wiki

After the `release` job publishes, the `wiki` job of `main.yml` calls `.github/workflows/wiki.yml`, which makes MythicScribe's GitHub wiki exactly the files of `wiki/`: a page the folder lacks is deleted, and an edit made in the browser is overwritten. It commits as `github-actions[bot]`, with the source commit's SHA in the message, and commits nothing when the wiki already matches. A failed publish does not undo the release: run `wiki.yml` by hand on the tag (Actions tab, "Run workflow", choose the tag).

`wiki.yml` can be run by hand on any branch or tag, for a fix that cannot wait for a release. Run on `main`, it publishes whatever `main` says, unreleased features included, so pick when. If the push is refused, the organization does not let `GITHUB_TOKEN` write: change that setting of the organization.

## The version of each build

`version` in `package.json` is that of the last Release. `scripts/buildVersion.ts` makes the others from it and the commit number, `git rev-list --count HEAD`. With `1.8.0` in `package.json`, at commit number 1050:

| Build                       | Version                                                                               | Example                        |
| --------------------------- | ------------------------------------------------------------------------------------- | ------------------------------ |
| Release                     | any `major.minor.patch` with a patch below 1000                                       | `1.8.1`, `1.9.0`               |
| Nightly                     | the major and minor of the last Release, with the commit number as the patch          | `1.8.1050`                     |
| Dev build of `main`         | the next minor, `-dev.<commit number>`, `+sha.<short SHA>`                            | `1.9.0-dev.1050+sha.88d6a6f`   |
| Dev build of a pull request | the next minor, `-pr.<number>.<commit number>`, `+sha.<short SHA of its last commit>` | `1.9.0-pr.57.1050+sha.88d6a6f` |

They follow [SemVer](https://semver.org), and sort in this order: 1.8.0, 1.8.1, the Nightly, the Dev builds of `main`, those of pull requests, 1.9.0. The SHA does not count in the order. The Marketplace takes no version with a prerelease part, so that of a Nightly has none, and only its patch, 1000 or more, tells it from a Release (`isReleaseVersion` in `src/core/releaseVersion.ts`). No workflow publishes Nightlies yet.

## Dev builds

`.github/workflows/ci.yml` publishes the dev builds. On a pull request and on a push to `main`, its `checks` job packages the extension with the version of a Dev build ([above](#the-version-of-each-build)), and uploads it as an artifact named `mythicscribe-<version>`. `package.json` keeps its version, and nothing is committed or tagged: `vsce package` takes the version with `--no-update-package-json`. The version of a pull request's build has the number of the pull request, because the merge commit that CI checks out can have the commit number of a later build of `main`; its SHA is that of the pull request's last commit. The daily run and the release run package as a check only: they stamp and upload nothing.

On a push to `main` whose checks pass, the `dev-release` job moves the `dev` tag to the commit through the GitHub REST API, and replaces `mythicscribe-dev.vsix` on the "Dev Build" prerelease, whose notes give the version and the commit number. It publishes nothing when `dev` already points at a newer commit, as builds of quick pushes can finish in either order, and it stops when it cannot read an existing `dev` tag. One `dev-release` job runs at a time, and a pending one gives way to the next push's, so after quick pushes `dev` can stay one commit behind until the next push. A pull request publishes nothing: its .vsix is only the artifact of its run.
