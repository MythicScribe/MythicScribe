import * as assert from 'assert';
import { createRequire } from 'module';

import { Build, buildVersion } from '../../../scripts/buildVersion';

/** The `semver` of vsce, which reads the version of each .vsix. */
const semver: { compare(a: string, b: string): number } = createRequire(
    require.resolve('@vscode/vsce')
)('semver');

/** The regular expression that semver.org suggests, in its FAQ, for the text of a version. */
const SEMVER =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const SHA = '88d6a6f1c2b3a4958677675849302112f0e1d2c3';

const nightly: Build = { kind: 'nightly' };
const dev: Build = { kind: 'dev', sha: SHA };
function pullRequest(number: number): Build {
    return { kind: 'pull-request', sha: SHA, number };
}

// The version that CI gives each build (docs/releasing.md, "The version of each build").
suite('The version of a build', () => {
    test('a Nightly is the last Release with the commit number as its patch', () => {
        assert.strictEqual(buildVersion('1.7.8', 1050, nightly), '1.7.1050');
        assert.strictEqual(buildVersion('1.8.1', 1050, nightly), '1.8.1050');
        assert.strictEqual(buildVersion('2.0.0', 1050, nightly), '2.0.1050');
    });

    test('a Dev build of main is a prerelease of the next minor, with its commit', () => {
        assert.strictEqual(buildVersion('1.7.8', 1050, dev), '1.8.0-dev.1050+sha.88d6a6f');
        assert.strictEqual(buildVersion('1.8.1', 1050, dev), '1.9.0-dev.1050+sha.88d6a6f');
        assert.strictEqual(buildVersion('2.0.0', 1050, dev), '2.1.0-dev.1050+sha.88d6a6f');
        assert.strictEqual(buildVersion('1.9.0', 1050, dev), '1.10.0-dev.1050+sha.88d6a6f');
    });

    test('a Dev build of a pull request also has the number of the pull request', () => {
        const build = pullRequest(57);
        assert.strictEqual(buildVersion('1.7.8', 1050, build), '1.8.0-pr.57.1050+sha.88d6a6f');
        assert.strictEqual(buildVersion('1.8.1', 1050, build), '1.9.0-pr.57.1050+sha.88d6a6f');
        assert.strictEqual(buildVersion('2.0.0', 1050, build), '2.1.0-pr.57.1050+sha.88d6a6f');
    });

    test('every form follows SemVer, also when the SHA starts with digits only', () => {
        const digits = '0123456'.padEnd(40, '0');
        for (const build of [
            nightly,
            dev,
            pullRequest(57),
            { kind: 'dev', sha: digits },
            { kind: 'pull-request', sha: digits, number: 57 },
        ] satisfies Build[]) {
            assert.match(buildVersion('1.8.0', 1050, build), SEMVER);
        }
    });

    test('they sort between the last Release, with its patches, and the next one', () => {
        const inOrder = [
            '1.8.0',
            '1.8.1',
            buildVersion('1.8.0', 1050, nightly),
            buildVersion('1.8.0', 999, dev),
            buildVersion('1.8.0', 1050, dev),
            buildVersion('1.8.0', 1050, pullRequest(9)),
            buildVersion('1.8.0', 1050, pullRequest(57)),
            '1.9.0',
        ];
        for (let i = 1; i < inOrder.length; i++) {
            const [lower, higher] = [inOrder[i - 1], inOrder[i]];
            assert.strictEqual(semver.compare(lower, higher), -1, `${lower} < ${higher}`);
        }
    });

    test('a Nightly whose version would look like that of a Release is refused', () => {
        assert.throws(() => buildVersion('1.8.0', 999, nightly), /1\.8\.999.*Release/);
        assert.strictEqual(buildVersion('1.8.0', 1000, nightly), '1.8.1000');
    });

    test('a version in package.json that is not that of a Release is refused', () => {
        for (const version of ['1.8.0-dev', '1.8.1050', '1.8', '']) {
            for (const build of [nightly, dev, pullRequest(57)]) {
                assert.throws(() => buildVersion(version, 1050, build), /package\.json.*Release/);
            }
        }
    });

    // The command line gives the numbers and the SHA as text: a missing or broken one must not
    // reach the .vsix.
    test('a number that is not a whole number above 0 is refused', () => {
        for (const number of [Number.NaN, 0, -1, 5.5, Infinity, 1e21]) {
            for (const build of [nightly, dev, pullRequest(57)]) {
                assert.throws(() => buildVersion('1.8.0', number, build), /commit number/);
            }
            assert.throws(
                () => buildVersion('1.8.0', 1050, pullRequest(number)),
                /pull request number/
            );
        }
    });

    test('a SHA that is not a whole one is refused', () => {
        for (const sha of ['', '88d6a6f', 'main', `${SHA}\n`]) {
            assert.throws(() => buildVersion('1.8.0', 1050, { kind: 'dev', sha }), /SHA/);
        }
    });
});
