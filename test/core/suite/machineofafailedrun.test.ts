import * as assert from 'assert';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import packageJson from '../../../package.json';
import { checkoutRoot } from '../shippedDatasets';

/** What `pnpm run test:core` prints when its folder of tests holds this one test, by line. */
function linesOfRunWith(test: string): string[] {
    const [mocha, ...args] = packageJson.scripts['test:core'].split(' ');
    assert.deepStrictEqual([mocha, args.pop()], ['mocha', 'test/core/suite']);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-run-'));
    try {
        fs.writeFileSync(path.join(folder, 'one.test.ts'), test);
        const { stdout } = spawnSync(
            process.execPath,
            ['node_modules/mocha/bin/mocha.js', '--no-color', ...args, folder],
            { cwd: checkoutRoot(), encoding: 'utf8' }
        );
        return stdout.trimEnd().split('\n');
    } finally {
        fs.rmSync(folder, { recursive: true });
    }
}

suite("A run of the core's tests", () => {
    test('with a failure ends with the memory and the CPU time, after the report', function () {
        this.timeout(60000);
        const lines = linesOfRunWith("test('fails', () => { throw new Error('made to fail'); });");
        const report = lines.findIndex((line) => line.includes('1 failing'));
        const error = lines.findIndex((line) => line.includes('Error: made to fail'));
        assert.ok(report !== -1 && report < error && error < lines.length - 1, lines.join('\n'));

        const figures =
            /^Machine: ([\d.]+) GB free of ([\d.]+) GB; process: peak memory (\d+) MB, CPU time ([\d.]+) s in ([\d.]+) s elapsed$/.exec(
                lines.at(-1) ?? ''
            );
        assert.ok(figures, lines.at(-1));
        const [free, total, peak, cpu, elapsed] = figures.slice(1).map(Number);
        assert.ok(free <= total, `${free} GB free of ${total} GB`);
        // A Node process that loads Mocha and tsx takes tens of MB: a wrong unit is 1024 times off.
        assert.ok(peak > 20 && peak < 2000, `a peak of ${peak} MB`);
        assert.ok(cpu > 0 && cpu < 60, `${cpu} s of CPU time`);
        assert.ok(elapsed > 0 && elapsed < 60, `${elapsed} s elapsed`);
    });

    test('that passes ends with the report', function () {
        this.timeout(60000);
        const lines = linesOfRunWith("test('passes', () => {});");
        assert.match(lines.at(-1) ?? '', /^ *1 passing/);
    });
});
