import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { removeTestFolder } from '../removeTestFolder';

// Only Windows refuses to delete a folder whose file is open: elsewhere this passes either way.
suite('The folder of a test', () => {
    test('is deleted once this process closes a file it has open there', async () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        const open = fs.openSync(path.join(folder, 'open.txt'), 'w');
        const closed = new Promise<void>((resolve) => {
            setTimeout(() => {
                fs.closeSync(open);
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
