import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import { sectionOf } from '../../../scripts/changelog';

const root = path.resolve(__dirname, '../../..');

// The notes of a GitHub release are a section of CHANGELOG.md.
suite('A section of the changelog', () => {
    test('is what stands under the heading of the version, up to the next version', () => {
        const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
        assert.strictEqual(
            sectionOf(changelog, '1.7.8'),
            '### Fixed\n- Issue with badly formatted values when playing a non-complete sound mechanic via the NodeLens'
        );
    });

    test('that is missing is refused', () => {
        assert.throws(
            () => sectionOf('# Changelog\n\n## [1.7.7]\n\n- A fix\n', '1.7.8'),
            /has no `## \[1\.7\.8\]` heading/
        );
    });

    test('with nothing but headings in it is refused, as it is empty', () => {
        const changelog = '## [1.7.8]\n\n### Fixed\n\n## [1.7.7]\n\n- A fix\n';
        assert.throws(() => sectionOf(changelog, '1.7.8'), /`## \[1\.7\.8\]` .* is empty/);
    });
});
