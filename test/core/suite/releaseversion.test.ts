import * as assert from 'assert';

import { isReleaseVersion } from '@core/releaseVersion';

suite('Whether a version is a Release', () => {
    test('major.minor.patch with a patch below 1000 is one', () => {
        for (const version of ['1.8.0', '1.8.1', '2.0.0', '1.10.999', '0.0.1', '1000.1000.0']) {
            assert.strictEqual(isReleaseVersion(version), true, version);
        }
    });

    test('that of a Nightly or of a Dev build is not', () => {
        for (const version of [
            '1.8.1000',
            '1.8.1050',
            '1.9.0-dev.1050+sha.88d6a6f',
            '1.9.0-pr.57.1050+sha.88d6a6f',
            '1.8.0-dev',
            '1.8.0+sha.88d6a6f',
        ]) {
            assert.strictEqual(isReleaseVersion(version), false, version);
        }
    });

    test('a text that is no version is not', () => {
        for (const version of [
            '',
            '1.8',
            'v1.8.0',
            '1.8.0 ',
            '1.8.0\n',
            '1.08.0',
            '1.8.00',
            '1.8.0.1',
        ]) {
            assert.strictEqual(isReleaseVersion(version), false, JSON.stringify(version));
        }
    });
});
