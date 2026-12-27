import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { downloadPublishedDatasets } from '../../../scripts/suite/publishedDatasets';
import { readShippedFile } from '../shippedDatasets';

// How `pnpm run data`, and `pnpm run scripts` in a checkout with no Bundled copy, download it.
suite('The download of the Published datasets by the scripts', () => {
    let folder: string;
    let file: string;
    let published: string;

    suiteSetup(() => {
        published = JSON.stringify(readShippedFile());
    });

    setup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        file = path.join(folder, 'datasets.json');
        fs.writeFileSync(file, 'the earlier file');
    });

    teardown(() => {
        fs.rmSync(folder, { recursive: true });
    });

    const refused = () => new Response(null, { status: 503, statusText: 'Backend.max_conn' });

    /** Downloads with these answers of raw, one for each try, on a clock that only the pauses move. */
    async function download(answers: (() => Response)[]) {
        let seconds = 0;
        const askedAt: number[] = [];
        const lines: string[] = [];
        const outcome = await downloadPublishedDatasets({
            fetchAnswer: async () => {
                const answer = answers[askedAt.length];
                askedAt.push(seconds);
                return answer();
            },
            pause: async (milliseconds) => {
                seconds += milliseconds / 1000;
            },
            print: (line) => lines.push(line),
            file,
        }).then(
            () => 'written',
            (error: Error) => error.message
        );
        return { outcome, askedAt, log: lines.join('\n'), text: fs.readFileSync(file, 'utf8') };
    }

    test('asks again after a 503, which the log names, and writes the file', async () => {
        const { outcome, askedAt, log, text } = await download([
            refused,
            () => new Response(published),
        ]);
        assert.strictEqual(outcome, 'written');
        assert.strictEqual(askedAt.length, 2);
        assert.match(log, /503 Backend\.max_conn/);
        assert.ok(text === published, 'the file is the download');
    });

    test('asks again when there is no answer', async () => {
        const { outcome, log } = await download([
            () => {
                throw new TypeError('fetch failed');
            },
            () => new Response(published),
        ]);
        assert.strictEqual(outcome, 'written');
        assert.match(log, /fetch failed/);
    });

    test('fails with the last answer after three 503s, with a longer pause each time', async () => {
        const { outcome, askedAt, text } = await download([
            refused,
            refused,
            () => new Response(null, { status: 503, statusText: 'The last one' }),
        ]);
        assert.match(outcome, /^Cannot download https:.*: the server answered 503 The last one$/);
        assert.deepStrictEqual(askedAt, [0, 5, 20]);
        assert.strictEqual(text, 'the earlier file');
    });

    test('fails at once at a 404', async () => {
        const { outcome, askedAt, text } = await download([
            () => new Response(null, { status: 404, statusText: 'Not Found' }),
        ]);
        assert.match(outcome, /^Cannot download https:.*: the server answered 404 Not Found$/);
        assert.strictEqual(askedAt.length, 1);
        assert.strictEqual(text, 'the earlier file');
    });

    test('fails at once at a file that cannot be read', async () => {
        const { outcome, askedAt, text } = await download([
            () => new Response(published.slice(0, 1000)),
        ]);
        assert.match(outcome, /^The download of https:.* is unusable: /);
        assert.strictEqual(askedAt.length, 1);
        assert.strictEqual(text, 'the earlier file');
    });
});
