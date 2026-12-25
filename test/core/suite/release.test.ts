import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { prepareRelease } from '../../../scripts/release';

const PACKAGE_JSON = `{
  "name": "mythicscribe",
  "version": "1.7.8",
  "files": ["a", "b"],
    "engines": { "vscode": "^1.93.0" },
  "contributes": { "version": "1.7.8" }
}
`;

const CHANGELOG = `# Changelog

## [Unreleased]

### Added
- A Check

## [1.7.8]

### Fixed
- An issue
`;

// `pnpm run release <version>` (docs/releasing.md).
suite('Preparing a release', () => {
    let folder: string;

    setup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        write('package.json', PACKAGE_JSON);
        write('CHANGELOG.md', CHANGELOG);
    });

    teardown(() => {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    const write = (file: string, text: string) => fs.writeFileSync(path.join(folder, file), text);
    const read = (file: string) => fs.readFileSync(path.join(folder, file), 'utf8');

    test('writes the version in package.json, and keeps its formatting', () => {
        prepareRelease('1.8.0', folder);
        assert.strictEqual(
            read('package.json'),
            `{
  "name": "mythicscribe",
  "version": "1.8.0",
  "files": ["a", "b"],
    "engines": { "vscode": "^1.93.0" },
  "contributes": { "version": "1.7.8" }
}
`
        );
    });

    test('gives the Unreleased section to the version, and opens an empty one above it', () => {
        prepareRelease('1.8.0', folder);
        assert.strictEqual(
            read('CHANGELOG.md'),
            `# Changelog

## [Unreleased]

## [1.8.0]

### Added
- A Check

## [1.7.8]

### Fixed
- An issue
`
        );
    });

    test('keeps the line endings of the changelog', () => {
        write('CHANGELOG.md', CHANGELOG.replaceAll('\n', '\r\n'));
        prepareRelease('1.8.0', folder);
        const changelog = read('CHANGELOG.md');
        assert.ok(changelog.includes('\r\n## [Unreleased]\r\n\r\n## [1.8.0]\r\n\r\n### Added\r\n'));
        assert.doesNotMatch(changelog, /(?<!\r)\n/);
    });

    // A patch is above too, and a version is compared by its numbers, not as text.
    for (const version of ['1.7.9', '1.7.10', '1.7.999', '1.10.0', '2.0.0']) {
        test(`takes ${version}, which is above 1.7.8`, () => {
            prepareRelease(version, folder);
            assert.strictEqual(JSON.parse(read('package.json')).version, version);
        });
    }

    const refuses = (
        version: string,
        reason: RegExp,
        { packageJson = PACKAGE_JSON, changelog = CHANGELOG } = {}
    ) => {
        write('package.json', packageJson);
        write('CHANGELOG.md', changelog);
        assert.throws(() => prepareRelease(version, folder), reason);
        assert.strictEqual(read('package.json'), packageJson);
        assert.strictEqual(read('CHANGELOG.md'), changelog);
    };

    for (const version of [
        '',
        '1.8',
        'v1.8.0',
        '1.08.0',
        '1.8.0-dev',
        '1.8.0+sha.88d6a6f',
        '1.8.0\n',
    ]) {
        test(`refuses ${JSON.stringify(version)}, which is not major.minor.patch`, () => {
            refuses(version, /major\.minor\.patch/);
        });
    }

    test("refuses a patch of 1000 or more, which is a Nightly's", () => {
        refuses('1.8.1000', /patch below 1000/);
    });

    for (const version of ['1.7.8', '1.7.7', '1.6.9', '0.9.9']) {
        test(`refuses ${version}, which is not above 1.7.8`, () => {
            refuses(version, /is not above 1\.7\.8/);
        });
    }

    test('refuses when the version in package.json is no Release', () => {
        const packageJson = PACKAGE_JSON.replaceAll('1.7.8', '1.7.9-dev');
        refuses('1.8.0', /package\.json.*1\.7\.9-dev/, { packageJson });
    });

    test('refuses a version that has a heading already', () => {
        const changelog = `${CHANGELOG}\n## [1.8.0] - 2025-07-01\n\n- A fix\n`;
        refuses('1.8.0', /already has a `## \[1\.8\.0\]` heading/, { changelog });
    });

    test('refuses when the Unreleased section is empty', () => {
        const changelog = CHANGELOG.replace('- A Check\n', '');
        refuses('1.8.0', /\[Unreleased\].*is empty/, { changelog });
    });

    test('refuses when there is no Unreleased section', () => {
        const changelog = CHANGELOG.replace('## [Unreleased]', '## Unreleased');
        refuses('1.8.0', /has no `## \[Unreleased\]` heading/, { changelog });
    });
});
