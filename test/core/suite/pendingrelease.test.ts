import * as assert from 'assert';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { pendingRelease } from '../../../scripts/pendingRelease';

// What a push to `main` releases (docs/releasing.md). The repository whose tags it reads is a folder
// on this machine.
suite('The Release that waits to be published', () => {
    let repository: string;

    const git = (...args: string[]) =>
        execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@test', ...args], {
            cwd: repository,
            stdio: 'pipe',
        });

    suiteSetup(() => {
        repository = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        git('init', '--quiet');
        git('commit', '--quiet', '--allow-empty', '--no-gpg-sign', '--message', 'release: 1.7.8');
        git('tag', '--no-sign', 'v1.7.8');
        git('tag', '--no-sign', 'v1.8.0-beta');
        git('branch', 'v1.9.0');
    });

    suiteTeardown(() => {
        fs.rmSync(repository, { recursive: true, force: true });
    });

    test('is none when the version has its tag', () => {
        assert.strictEqual(pendingRelease('1.7.8', repository), undefined);
    });

    test('is the version when it has no tag', () => {
        assert.strictEqual(pendingRelease('1.8.0', repository), '1.8.0');
    });

    test('is the version when only a branch has its name', () => {
        assert.strictEqual(pendingRelease('1.9.0', repository), '1.9.0');
    });

    test('stops when the tags cannot be read', () => {
        const nowhere = path.join(repository, 'nowhere');
        assert.throws(() => pendingRelease('1.8.0', nowhere), /Cannot read the tag v1\.8\.0/);
        assert.throws(() => pendingRelease('1.7.8', nowhere), /Cannot read the tag v1\.7\.8/);
    });

    for (const version of ['1.8.0-dev', '1.8.0-dev.1050+sha.88d6a6f', '1.8.1000', '1.8.1050']) {
        test(`is none for ${version}, which is not the version of a Release`, () => {
            assert.strictEqual(pendingRelease(version, repository), undefined);
        });
    }
});
