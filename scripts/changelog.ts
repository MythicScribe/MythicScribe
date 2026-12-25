// Where a version's section is in CHANGELOG.md: under `## [<version>]`, up to the next version.
//
//     tsx ./scripts/changelog.ts <version>
//
// prints the section, the notes of the GitHub release, and fails when it is missing or empty.
import * as fs from 'fs';
import * as path from 'path';

import { messageOf } from './messageOf';

/** Where the heading of a version starts, and where what stands under it starts and ends. */
function findSection(changelog: string, name: string) {
    const headings = [...changelog.matchAll(/^## \[([^\]\r\n]*)\].*$/gm)];
    const index = headings.findIndex((heading) => heading[1] === name);
    if (index === -1) {
        return undefined;
    }
    const heading = headings[index];
    return {
        heading: heading.index,
        start: heading.index + heading[0].length,
        end: headings[index + 1]?.index ?? changelog.length,
    };
}

/** As `findSection`, with its text. It throws when there is no section, or only headings in it. */
function filledSection(changelog: string, name: string) {
    const section = findSection(changelog, name);
    if (!section) {
        throw new Error(`CHANGELOG.md has no \`## [${name}]\` heading`);
    }
    const text = changelog.slice(section.start, section.end).trim();
    if (text.split('\n').every((line) => /^(#+ .*)?$/.test(line.trim()))) {
        throw new Error(`The section \`## [${name}]\` of CHANGELOG.md is empty`);
    }
    return { ...section, text };
}

/** What stands under the heading of a version. It throws when nothing does. */
export function sectionOf(changelog: string, name: string): string {
    return filledSection(changelog, name).text;
}

/**
 * The changelog with its Unreleased section given to `version`, and an empty one above it. It throws
 * when there is nothing to give, or when the version has a heading already.
 */
export function releaseUnreleased(changelog: string, version: string): string {
    if (findSection(changelog, version)) {
        throw new Error(`CHANGELOG.md already has a \`## [${version}]\` heading`);
    }
    const unreleased = filledSection(changelog, 'Unreleased');
    const eol = changelog.startsWith('\r\n', unreleased.start) ? '\r\n' : '\n';
    return (
        changelog.slice(0, unreleased.heading) +
        `## [Unreleased]${eol}${eol}## [${version}]` +
        changelog.slice(unreleased.start)
    );
}

if (require.main === module) {
    const versions = process.argv.slice(2);
    if (versions.length === 1) {
        try {
            const changelog = path.resolve(__dirname, '..', 'CHANGELOG.md');
            console.log(sectionOf(fs.readFileSync(changelog, 'utf8'), versions[0]));
        } catch (error) {
            console.error(messageOf(error));
            process.exitCode = 1;
        }
    } else {
        console.error('Usage: tsx ./scripts/changelog.ts <version>');
        process.exitCode = 2;
    }
}
