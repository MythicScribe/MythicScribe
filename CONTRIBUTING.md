# Contributing

## Set up

You need the Node version in [.nvmrc](.nvmrc) and [pnpm](https://pnpm.io).

```
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile
```

Without the variable, the install also downloads Chromium, which only `pnpm run openweb` and the web tests need. To get it later, run `pnpm rebuild @playwright/browser-chromium` without the variable.

The extension loads its built-in Datasets from `datasets-v4.json` at the root of the checkout, which git ignores. Get it once with `pnpm run data`, which always downloads the newest one; `pnpm run scripts` downloads it only when it is missing. When GitHub's host fails, both try again, 3 times in all; if a CI run still fails on it, re-run the job.

To try Datasets that you made yourself, run MythicChecker's `pixi run start` next to this checkout: it writes over the file, with build number 0. A development window loads them when `MythicScribe.datasetSource` is `Local` there. `pnpm run data` brings back the published one.

## Run the extension

Open the repo in VS Code and press F5, or pick a configuration in the Run and Debug view ([.vscode/launch.json](.vscode/launch.json)):

- **Run Extension (Desktop)** opens a window with the extension loaded.
- **Run Extension (Web)** does the same for the web build.
- **Run Extension Tests** runs the tests inside the debugger.

Each one first runs the default build task, `pnpm run build`. To rebuild whenever a TypeScript file under `src/` is saved, run `pnpm run w`. To try the web build in a browser, run `pnpm run openweb`: it needs Chromium (see [Set up](#set-up)).

## Test

The tests under `test/core/` check the core, the code that imports nothing of VS Code ([ADR 0001](docs/adr/0001-the-core-does-not-depend-on-vs-code.md)). They run in plain Node, with no build and no VS Code:

```
pnpm run test:core
```

They also check the highlighting grammar, `syntaxes/mythicscript.tmLanguage.json`, with the TextMate engine that VS Code uses (`vscode-textmate`), in `test/core/suite/grammar.test.ts`.

A run with a failure ends with a line on the machine: its free memory, the peak memory of the tests' process, and its CPU time beside the time elapsed. Little CPU time in a long run means that the process waited, for a CPU or for the disk. Quote the line in the ticket of a failure that a rerun does not repeat.

The tests under `test/node/` run in VS Code:

```
pnpm test
```

This builds, then downloads about 1 GB of VS Code into `.vscode-test/` the first time. To share one copy between several checkouts, set `VSCODE_TEST_CACHE` to a shared folder. VS Code prints many unrelated errors during the run: search the output for `passing|failing`.

While you work on one suite, set `TEST_GREP` to run only the tests whose full title, with those of the suites around it, matches that regular expression: `TEST_GREP='The graph view' pnpm test`, or in PowerShell `$env:TEST_GREP = 'The graph view'; pnpm test`, which keeps it set until `Remove-Item Env:TEST_GREP`.

Run one VS Code test window at a time: when several run at once, the editor of some takes no keys, and the tests that type in it fail there on sound code.

To time the extension's start and each step of its scan on a folder of config files, in that VS Code, run `pnpm run bench:scan -- <folder> [--runs N]` ([scripts/bench/scan.ts](scripts/bench/scan.ts)).

The tests under `test/web/` run the web build in VS Code for the Web, in a headless Chromium (see [Set up](#set-up)):

```
pnpm run test:web
```

This builds, then downloads VS Code for the Web into `.vscode-test-web/` the first time; with `VSCODE_TEST_CACHE` set, into its `web/` folder. The server always uses port 3000, so run one at a time.

## Check a folder of configs

To list the Findings in a folder of config files, such as a config pack or MythicChecker's fixtures, without VS Code, run:

```
pnpm run check-configs <folder> [--format text|github]
```

It scans the folder as the extension scans a workspace ([scripts/checkConfigs.ts](scripts/checkConfigs.ts)), with the Bundled copy, `datasets-v4.json` (see [Set up](#set-up)), and the default settings, every Check at `warning`: it reads no `.vscode/settings.json` and no Custom datasets. The folder counts as a MythicMobs folder wherever it is. Each Finding is a line, `file:line:column: message [check]`, or with `--format github` a warning that GitHub Actions shows on the file. It exits 1 when there is any Finding, and 2 when it cannot run or cannot check the whole folder: when `datasets-v4.json` cannot be read, or a file of Nodes or a folder in the folder cannot (it prints the Findings of the others, then the files and folders it could not read).

## Check before you push

```
pnpm run check
```

This runs the checks of the `checks` job of CI ([scripts/check.ts](scripts/check.ts)), and prints how each one ended and, for one that failed, the file with its output. The tests need Chromium (see [Set up](#set-up)) and, on Linux, `xvfb-run`. They do not start when a check before them failed.

The checks are the steps of that job in [.github/workflows/ci.yml](.github/workflows/ci.yml) up to `Upload the coverage report`; the steps after it build the dev build ([docs/releasing.md](docs/releasing.md)). A check added to the job goes into `scripts/check.ts` too: a test holds the two equal. Each command of a check also runs by itself, off Linux without `xvfb-run -a`.

CI also runs on `main` once a day, and on demand from the Actions tab, because each run tests the newest `datasets-v4.json`: a new build can break `main` with no push to show it. GitHub mails a failed scheduled run to whoever last changed the `cron` line, and turns the schedule off after 60 days with no activity in the repo. When that happens, turn it back on from the workflow's page in the Actions tab.

If you change the setting definitions, or newer data changes the lists in them, run `pnpm run scripts` to regenerate the contributions in `package.json`, and commit them. CI runs on the newest `datasets-v4.json`, and fails if they are out of date. Newer data that changes only the Minecraft versions, the `enum` of `MythicScribe.minecraftVersion`, needs no commit: packaging writes them into the `package.json` of the `.vsix`. The other lists, the Plugins and the `fileRegex` defaults, still do. After `pnpm run scripts`, `pnpm run check-generated` compares the generated files with the commit as CI does ([scripts/checkGenerated.ts](scripts/checkGenerated.ts)).

The Dataset types in `src/core/datasets/types/` are generated from `json-schemas/datasets-v4.shape.json`, the Dataset shape, which MythicChecker writes there, in this checkout. CI fails if the types are out of date. `pnpm run scripts` also checks `datasets-v4.json` against the shape, and fails when it does not fit, naming the first places that do not: MythicChecker has changed the shape and this repo has not taken it yet. When MythicChecker changes the shape, run `pixi run shape` there, then `pnpm run scripts` here, and commit both files. `pnpm run scripts` checks the data before it generates the types, so if your `datasets-v4.json` is older than the new shape, first run `pnpm run data` for the newest one, or MythicChecker's `pixi run start` for data you made yourself.

The schemas for those who write Custom datasets, `custom-datasets-v4.schema.json` and `custom-datasets-bundle.schema.json`, are written by hand in `json-schemas/`; `package.json` contributes them through `jsonValidation`, for the file endings that the commands save (`CUSTOM_DATASET_ENDING` and `BUNDLE_ENDING` in `src/core/packageData.ts`, which a test holds equal), and the first takes every Dataset rule by `$ref` from `datasets-v4.shape.json` beside it. `pnpm run scripts` checks the samples in `test/fixtures/datasets/`: each in `good/` must fit the schema of its file ending, and each in `bad/` must not. `good/wiki-example.mythicdatasets.json` and `good/wiki-object-types.mythicdatasets.json` are the two examples of `wiki/Custom-Datasets.md`, which a test holds equal. A new shape number gets a new Custom dataset schema, written by hand.

Follow [CODING_STANDARDS.md](CODING_STANDARDS.md), which also says when a change needs a line in `CHANGELOG.md`.

## Release

Maintainers only: see [docs/releasing.md](docs/releasing.md).
