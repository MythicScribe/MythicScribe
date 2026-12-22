import * as assert from 'assert';

/** 50,000 blank rows: a regex whose `\s*` runs over rows from each of them takes seconds on it. */
export const blankRows = '\n'.repeat(50_000);

/** What `@types/node` 20 leaves out of the Node that runs the tests, and of VS Code's. */
const thisProcess = process as NodeJS.Process & {
    /** The CPU time of the thread that asks, in microseconds, since `previous`. */
    threadCpuUsage(previous?: NodeJS.CpuUsage): NodeJS.CpuUsage;
};

/**
 * Fails unless the reading takes under 500 ms of the CPU time of its thread. A slow regex spends
 * its time computing. The wall-clock time also counts the waits for a CPU, which go over the limit
 * for a quick reading on a busy machine.
 */
export function assertQuick(read: () => unknown): void {
    const start = thisProcess.threadCpuUsage();
    read();
    const { user, system } = thisProcess.threadCpuUsage(start);
    const took = (user + system) / 1000;
    assert.ok(took < 500, `the reading took ${Math.round(took)} ms of CPU time`);
}
