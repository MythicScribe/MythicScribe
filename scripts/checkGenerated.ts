// `pnpm run check-generated [path...]`: whether the files that `pnpm run scripts` writes are the
// ones of the commit, but for the menu of `MythicScribe.minecraftVersion` in package.json, which
// newer Published datasets change with no commit: packaging writes it (CONTRIBUTING.md). With
// paths, it checks every file under them in place of the generated ones: `.` is the whole
// checkout. It exits 1 when a file differs or git does not have it, and shows the difference;
// 2 when it cannot run.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { messageOf } from './messageOf';

const checkout = path.join(__dirname, '..');
const PACKAGE_JSON = 'package.json';
const GENERATED_FILES = [PACKAGE_JSON, 'src/core/datasets/types/generated.ts'];

/** `package.json` as the generator formats it, and its menu of Minecraft versions taken out. */
function takeMenuOut(text: string): { formatted: string; menu: unknown; rest: string } {
    const packageJson = JSON.parse(text);
    const format = () => JSON.stringify(packageJson, null, 2);
    const formatted = format();
    const setting =
        packageJson.contributes?.configuration?.properties?.['MythicScribe.minecraftVersion'];
    const menu: unknown = setting?.enum;
    if (Array.isArray(menu)) {
        setting.enum = [];
    }
    return { formatted, menu, rest: format() };
}

/**
 * How the text of `package.json` that the generator wrote differs from the committed one: not at
 * all, in the menu of `MythicScribe.minecraftVersion` alone (its `enum`: a version added, removed
 * or moved), or in more than that, its formatting included.
 */
export function comparePackageJson(committed: string, written: string): 'same' | 'menu' | 'more' {
    if (committed === written) {
        return 'same';
    }
    const [before, after] = [takeMenuOut(committed), takeMenuOut(written)];
    const inMenuAlone =
        before.formatted === committed &&
        after.formatted === written &&
        Array.isArray(before.menu) &&
        Array.isArray(after.menu) &&
        before.rest === after.rest;
    return inMenuAlone ? 'menu' : 'more';
}

function git(...args: string[]): string {
    return execFileSync('git', args, { cwd: checkout, encoding: 'utf8' });
}

/** The files under these paths that differ from the commit, or that git neither has nor ignores. */
function changedFiles(paths: string[]): { status: string; file: string }[] {
    const options = ['--porcelain', '-z', '--no-renames', '--untracked-files=all'];
    return git('status', ...options, '--', ...paths)
        .split('\0')
        .filter(Boolean)
        .map((entry) => ({ status: entry.slice(0, 2), file: entry.slice(3) }));
}

/** Whether `package.json` differs from the commit in the menu of Minecraft versions alone. */
function menuAloneDiffers(): boolean {
    const written = path.join(checkout, PACKAGE_JSON);
    return (
        fs.existsSync(written) &&
        comparePackageJson(
            git('show', `HEAD:${PACKAGE_JSON}`),
            fs.readFileSync(written, 'utf8')
        ) === 'menu'
    );
}

/** Checks the files under these paths, says what it found, and returns the exit code. */
function check(paths: string[]): number {
    let changed = changedFiles(paths);
    if (changed.some(({ file }) => file === PACKAGE_JSON) && menuAloneDiffers()) {
        changed = changed.filter(({ file }) => file !== PACKAGE_JSON);
        console.log(
            `${PACKAGE_JSON} differs from the commit only in the Minecraft versions that ` +
                'MythicScribe.minecraftVersion lists: that needs no commit, as packaging writes them.'
        );
    }
    if (changed.length === 0) {
        console.log(`Nothing to commit in ${paths.join(', ')}`);
        return 0;
    }
    console.log(git('diff', 'HEAD', '--', ...changed.map(({ file }) => file)));
    console.error('These files differ from the commit, or are not in it:');
    for (const { status, file } of changed) {
        console.error(`${status} ${file}`);
    }
    console.error('Run `pnpm run scripts`, and commit what it changes.');
    return 1;
}

if (require.main === module) {
    // `pnpm run check-generated -- <path>` passes the `--` on.
    const paths = process.argv.slice(2).filter((arg) => arg !== '--');
    try {
        process.exitCode = check(paths.length > 0 ? paths : GENERATED_FILES);
    } catch (error) {
        console.error(messageOf(error));
        process.exitCode = 2;
    }
}
