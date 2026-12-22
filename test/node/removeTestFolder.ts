import * as fs from 'fs';

/**
 * Deletes a folder that a test made, and what is in it. VS Code may still watch the folder of a
 * document it opened or a file it read, and Windows refuses to delete it (EPERM) until VS Code
 * lets go, so this tries again for a few seconds. It does not block meanwhile, as `fs.rmSync`
 * would: the extension runs in this same process, and could not close a file it has open there.
 */
export async function removeTestFolder(folder: string): Promise<void> {
    await fs.promises.rm(folder, { recursive: true, maxRetries: 10 });
}
