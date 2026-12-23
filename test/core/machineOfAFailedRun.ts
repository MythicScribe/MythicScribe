import * as os from 'os';

import type { Runner } from 'mocha';

const GB = 1024 ** 3;

/**
 * Prints, after the report of a run with a failure, how the machine was: the free memory, for an
 * allocation that failed, and the CPU time of the process beside the time elapsed, where a low
 * share means that it waited, for a CPU or for the disk. `pnpm run test:core` loads this file with
 * `--require`. Mocha calls a global teardown once the report is printed, on the runner; a root
 * `afterAll` hook runs before the report.
 */
export function mochaGlobalTeardown(this: Runner): void {
    if (this.failures === 0) {
        return;
    }
    const free = (os.freemem() / GB).toFixed(1);
    const total = (os.totalmem() / GB).toFixed(1);
    // `maxRSS` is in KB.
    const peak = Math.round(process.resourceUsage().maxRSS / 1024);
    const { user, system } = process.cpuUsage();
    const cpu = ((user + system) / 1_000_000).toFixed(1);
    const elapsed = process.uptime().toFixed(1);
    process.stdout.write(
        `Machine: ${free} GB free of ${total} GB; process: peak memory ${peak} MB, ` +
            `CPU time ${cpu} s in ${elapsed} s elapsed\n`
    );
}
