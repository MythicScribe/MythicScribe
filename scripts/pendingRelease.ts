// What a push to `main` releases: the version in package.json, when it is a Release's and has no tag
// yet, as release.yml makes the tag at the end (docs/releasing.md).
//
//     tsx ./scripts/pendingRelease.ts
//
// prints that version, or nothing when there is none to release, and says why on stderr. It fails
// when it cannot read the tags of `origin`.
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { isReleaseVersion } from '../src/core/releaseVersion';
import { messageOf } from './messageOf';

/** Whether the repository at `remote` has this tag. It throws when it cannot read the tags. */
function hasTag(tag: string, remote: string): boolean {
    const args = ['ls-remote', '--exit-code', '--tags', remote, `refs/tags/${tag}`];
    const { status, stderr, error } = spawnSync('git', args, { encoding: 'utf8' });
    // With --exit-code, 2 says that the repository was read, and has no such tag.
    if (status === 0 || status === 2) {
        return status === 0;
    }
    throw new Error(`Cannot read the tag ${tag} of ${remote}: ${error?.message ?? stderr.trim()}`);
}

/** `version`, from package.json, when it waits to be released, or undefined. */
export function pendingRelease(version: string, remote: string): string | undefined {
    return isReleaseVersion(version) && !hasTag(`v${version}`, remote) ? version : undefined;
}

if (require.main === module) {
    const packageJson = path.resolve(__dirname, '..', 'package.json');
    const { version } = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
    try {
        const pending = pendingRelease(version, 'origin');
        console.error(
            pending
                ? `To release: ${version}, which has no tag yet`
                : `Nothing to release: ${version} has its tag, or is not the version of a Release`
        );
        console.log(pending ?? '');
    } catch (error) {
        console.error(messageOf(error));
        process.exitCode = 1;
    }
}
