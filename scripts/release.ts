// `pnpm run release <version>`: prepares the pull request of a release (docs/releasing.md). It writes
// the version in package.json, gives it the Unreleased section of CHANGELOG.md, and does nothing
// else: no branch, commit or tag. When it refuses, both files stay as they were.
import * as fs from 'fs';
import * as path from 'path';

import { releaseUnreleased } from './changelog';
import { messageOf } from './messageOf';

/** Whether this is the version of a Release: `major.minor.patch`, with a patch below 1000. */
function isReleaseVersion(version: string): boolean {
    return /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d{0,2})$/.test(version);
}

/** Whether a Release's version is above another's. */
function isAbove(version: string, other: string): boolean {
    const others = other.split('.').map(Number);
    const differences = version.split('.').map((part, index) => Number(part) - others[index]);
    return (differences.find((difference) => difference !== 0) ?? 0) > 0;
}

/** Prepares the release of `version` in the checkout at `folder`. It throws when it refuses. */
export function prepareRelease(version: string, folder: string): void {
    const packageJson = path.join(folder, 'package.json');
    const changelog = path.join(folder, 'CHANGELOG.md');
    const packageText = fs.readFileSync(packageJson, 'utf8');
    const current: string = JSON.parse(packageText).version;

    if (!isReleaseVersion(version)) {
        throw new Error(
            `The version of a Release is major.minor.patch, with a patch below 1000, not "${version}"`
        );
    }
    if (!isReleaseVersion(current)) {
        throw new Error(`The version in package.json is not a Release's: "${current}"`);
    }
    if (!isAbove(version, current)) {
        throw new Error(`${version} is not above ${current}, the version in package.json`);
    }

    // Both texts are ready before either is written, so that a refusal changes nothing.
    const released = releaseUnreleased(fs.readFileSync(changelog, 'utf8'), version);
    const versioned = packageText.replace(/(?<="version"\s*:\s*")[^"]*/, version);
    fs.writeFileSync(changelog, released);
    fs.writeFileSync(packageJson, versioned);
}

if (require.main === module) {
    // `pnpm run release -- <version>` passes the `--` on.
    const versions = process.argv.slice(2).filter((arg) => arg !== '--');
    if (versions.length === 1) {
        const [version] = versions;
        try {
            prepareRelease(version, path.join(__dirname, '..'));
            console.log(
                `package.json and CHANGELOG.md are ready for ${version}. Next:\n` +
                    `1. Commit both: git commit -m "release: ${version}" package.json CHANGELOG.md\n` +
                    '2. Push the branch, and open a pull request to main.\n' +
                    '3. Merge it when CI passes.'
            );
        } catch (error) {
            console.error(messageOf(error));
            process.exitCode = 1;
        }
    } else {
        console.error('Usage: pnpm run release <version>');
        process.exitCode = 2;
    }
}
