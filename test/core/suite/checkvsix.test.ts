import * as assert from 'assert';

import { VSIX_FILES, wrongFiles } from '../../../scripts/checkVsix';

// CI and the release check the files of the .vsix they packaged (docs/releasing.md).
suite('The files of a .vsix', () => {
    test('those it should have are right, in any order', () => {
        assert.deepStrictEqual(wrongFiles(VSIX_FILES), []);
        assert.deepStrictEqual(wrongFiles([...VSIX_FILES].reverse()), []);
    });

    test('a file that it should not have is named', () => {
        assert.deepStrictEqual(wrongFiles([...VSIX_FILES, 'extension/.nvmrc']), [
            'Not expected: extension/.nvmrc',
        ]);
    });

    test('a file that it lacks is named', () => {
        const withoutData = VSIX_FILES.filter((file) => file !== 'extension/datasets-v4.json');
        assert.deepStrictEqual(wrongFiles(withoutData), [
            'Missing:      extension/datasets-v4.json',
        ]);
    });
});
