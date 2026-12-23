// `pnpm run check`: runs the checks of CI on this machine, the steps of the `checks` job of ci.yml
// up to `Upload the coverage report`. The output of each command goes to a log in a new temporary
// folder. It exits 1 when a command failed, and then names those it did not run.
import { type ChildProcess, spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * The commands of the `checks` job in ci.yml up to `Upload the coverage report`, as they are
 * written there: a test holds the two equal.
 */
export const CI_COMMANDS = {
    /** One after the other, before the rest: `scripts` writes files that the others read. */
    generated: ['pnpm run scripts', 'pnpm run check-generated'],
    /** All at the same time. */
    statics: ['pnpm run check-types', 'pnpm run lint:check', 'pnpm run deps', 'pnpm run unused'],
    /** One after the other, as both build into `dist/`. */
    tests: ['xvfb-run -a pnpm run test:coverage', 'pnpm run test:web'],
};

/** The name of a command's script in package.json. */
const nameOf = (command: string) => command.slice(command.lastIndexOf(' ') + 1);

interface Outcome {
    exitCode: number;
    /** The file with the output of the command. */
    log: string;
}

/** Runs every check through `run`, prints how each one ended, and returns the exit code. */
export async function runChecks(
    run: (command: string) => Promise<Outcome>,
    print: (line: string) => void
): Promise<number> {
    let failed = false;
    const check = async (command: string) => {
        const start = performance.now();
        const { exitCode, log } = await run(command);
        const seconds = ((performance.now() - start) / 1000).toFixed(1);
        const line = `${nameOf(command).padEnd(16)}exit ${exitCode}${seconds.padStart(8)} s`;
        print(exitCode === 0 ? line : `${line}  ${log}`);
        failed ||= exitCode !== 0;
    };
    const oneByOne = async (commands: string[]) => {
        for (const command of commands) {
            await check(command);
        }
    };
    await oneByOne(CI_COMMANDS.generated);
    await Promise.all(CI_COMMANDS.statics.map(check));
    if (failed) {
        print(`Not run: ${CI_COMMANDS.tests.map(nameOf).join(', ')}`);
    } else {
        await oneByOne(CI_COMMANDS.tests);
    }
    return failed ? 1 : 0;
}

const isWindows = process.platform === 'win32';
const running = new Set<ChildProcess>();

/** Runs a command at the root of the checkout, with its output in the file `log`. */
export function runCommand(command: string, log: string): Promise<Outcome> {
    // On Linux VS Code runs under xvfb-run, as in CI. Elsewhere there is none, and it opens windows.
    const here = process.platform === 'linux' ? command : command.replace(/^xvfb-run -a /, '');
    const output = fs.openSync(log, 'w');
    const child = spawn(here, {
        cwd: path.join(__dirname, '..'),
        // Left set in a terminal, TEST_GREP would run only some of the VS Code tests.
        env: { ...process.env, TEST_GREP: undefined },
        stdio: ['ignore', output, output],
        // On Windows, `pnpm` is a .cmd file, which only a shell runs.
        shell: true,
        // Elsewhere, the head of its own process group, which `stopRunning` ends as a whole.
        detached: !isWindows,
    });
    fs.closeSync(output);
    running.add(child);
    return new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code) => {
            running.delete(child);
            resolve({ exitCode: code ?? 1, log });
        });
    });
}

// Called by its full path, not looked up on the PATH, which anyone may have changed.
const TASKKILL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');

/** Ends a command with the processes it started, such as VS Code. */
function stopCommand(pid: number) {
    if (isWindows) {
        spawnSync(TASKKILL, ['/pid', String(pid), '/T', '/F']);
    } else {
        process.kill(-pid, 'SIGTERM');
    }
}

/** Ends every running command through `stop`. */
export function stopRunning(stop = stopCommand) {
    for (const { pid } of running) {
        if (pid === undefined) {
            continue;
        }
        try {
            stop(pid);
        } catch {
            // It ended just now, and `process.kill` throws. The others must still be stopped.
        }
    }
}

async function main() {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        process.on(signal, () => {
            stopRunning();
            process.exit(130);
        });
    }
    const logs = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-check-'));
    console.log(`Logs: ${logs}`);
    process.exitCode = await runChecks(
        (command) =>
            runCommand(command, path.join(logs, `${nameOf(command).replace(':', '-')}.log`)),
        console.log
    );
}

if (require.main === module) {
    void main();
}
