import * as fs from 'fs';

/**
 * Deletes a folder that a test made, and what is in it. VS Code may still watch the folder of a
 * document it opened or a file it read, and Windows refuses to delete it (EPERM) until VS Code
 * lets go, so this tries again for a few seconds. `fs.rmSync` would block this process meanwhile,
 * and the extension runs in it too: a file that it has open in the folder would stay open until
 * `rmSync` gave up. The asynchronous `rm` also deletes such a file while it is open.
 */
export async function removeTestFolder(folder: string): Promise<void> {
    await fs.promises.rm(folder, { recursive: true, maxRetries: 10 });
}
