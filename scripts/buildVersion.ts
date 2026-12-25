// The version of a build that is not a Release, from package.json's version, which is that of the
// last Release, and the commit number. What each form says, and how the builds are published, is in
// docs/releasing.md ("The version of each build").
//
//     tsx ./scripts/buildVersion.ts nightly <commit number>
//     tsx ./scripts/buildVersion.ts dev <commit number> <commit SHA>
//     tsx ./scripts/buildVersion.ts pull-request <commit number> <commit SHA> <pull request number>
//
// prints the version, and changes no file.
import * as fs from 'fs';
import * as path from 'path';

import { isReleaseVersion } from '../src/core/releaseVersion';
import { messageOf } from './messageOf';

/** A Nightly, or a Dev build of `main` or of a pull request, with the SHA of its commit. */
export type Build =
    | { kind: 'nightly' }
    | { kind: 'dev'; sha: string }
    | { kind: 'pull-request'; sha: string; number: number };

function checkWholeNumber(value: number, what: string): void {
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new Error(`The ${what} must be a whole number above 0, not ${value}`);
    }
}

/** The build metadata of a Dev build: the first 7 characters of the SHA of its commit. */
function commitMetadata(sha: string): string {
    if (!/^[0-9a-f]{40}$/.test(sha)) {
        throw new Error(`The commit's SHA must be 40 hexadecimal digits, not "${sha}"`);
    }
    return `+sha.${sha.slice(0, 7)}`;
}

/** The version of this build, after `lastRelease`, the version in package.json. */
export function buildVersion(lastRelease: string, commitNumber: number, build: Build): string {
    if (!isReleaseVersion(lastRelease)) {
        throw new Error(
            `The version in package.json must be that of a Release, major.minor.patch with a patch below 1000, not "${lastRelease}"`
        );
    }
    checkWholeNumber(commitNumber, 'commit number');
    const [major, minor] = lastRelease.split('.').map(Number);
    const nextMinor = `${major}.${minor + 1}.0`;
    switch (build.kind) {
        case 'nightly': {
            const version = `${major}.${minor}.${commitNumber}`;
            if (isReleaseVersion(version)) {
                throw new Error(
                    `A Nightly of commit number ${commitNumber} would be ${version}, which looks like a Release: the number must be 1000 or more`
                );
            }
            return version;
        }
        case 'dev':
            return `${nextMinor}-dev.${commitNumber}${commitMetadata(build.sha)}`;
        case 'pull-request':
            checkWholeNumber(build.number, 'pull request number');
            return `${nextMinor}-pr.${build.number}.${commitNumber}${commitMetadata(build.sha)}`;
    }
}

/** The build that the command line names, or undefined when it names none. */
function buildOf(kind: string, rest: string[]): Build | undefined {
    const [sha, number] = rest;
    if (kind === 'nightly' && rest.length === 0) {
        return { kind };
    }
    if (kind === 'dev' && rest.length === 1) {
        return { kind, sha };
    }
    if (kind === 'pull-request' && rest.length === 2) {
        return { kind, sha, number: Number(number) };
    }
    return undefined;
}

if (require.main === module) {
    const [kind, commitNumber, ...rest] = process.argv.slice(2);
    const build = buildOf(kind, rest);
    if (build) {
        const packageJson = path.resolve(__dirname, '..', 'package.json');
        const { version } = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
        try {
            console.log(buildVersion(version, Number(commitNumber), build));
        } catch (error) {
            console.error(messageOf(error));
            process.exitCode = 1;
        }
    } else {
        console.error(
            'Usage: tsx ./scripts/buildVersion.ts nightly <commit number>\n' +
                '       tsx ./scripts/buildVersion.ts dev <commit number> <commit SHA>\n' +
                '       tsx ./scripts/buildVersion.ts pull-request <commit number> <commit SHA> <pull request number>'
        );
        process.exitCode = 2;
    }
}
