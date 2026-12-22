import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { removeTestFolder } from '../removeTestFolder';

// `fs.rmSync` fails here on Windows alone: elsewhere it deletes a file that is open.
suite('The folder of a test', () => {
    test('is deleted when this process still has a file open there', async () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        const descriptor = fs.openSync(path.join(folder, 'open.txt'), 'w');
        const closed = new Promise<void>((resolve) => {
            setTimeout(() => {
                fs.closeSync(descriptor);
                resolve();
            }, 200);
        });

        try {
            await removeTestFolder(folder);
            assert.ok(!fs.existsSync(folder));
        } finally {
            await closed;
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});
