import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { parse } from 'yaml';

import { CI_COMMANDS, runChecks, runCommand, stopRunning } from '../../../scripts/check';
import { checkoutRoot } from '../shippedDatasets';

const ciYml = path.join(checkoutRoot(), '.github/workflows/ci.yml');

/** What the `checks` job does before its checks: a step that is not here must be a check. */
const SET_UP = [
    'actions/checkout',
    'pnpm/action-setup',
    'actions/setup-node',
    'pnpm install --frozen-lockfile',
];

/** Each command and each action of the steps of the `checks` job that are its checks. */
function checksOfCi(): string[] {
    const steps: { name?: string; run?: string; uses?: string }[] = parse(
        fs.readFileSync(ciYml, 'utf8')
    ).jobs.checks.steps;
    const end = steps.findIndex((step) => step.name === 'Upload the coverage report');
    assert.notStrictEqual(end, -1, 'the checks job has no step `Upload the coverage report`');
    return steps
        .slice(0, end)
        .flatMap(({ run, uses }) => run?.trim().split('\n') ?? [uses?.split('@')[0] ?? ''])
        .filter((commandOrAction) => !SET_UP.includes(commandOrAction));
}

/** Runs the checks with commands that only end, with these exit codes by name, or else with 0. */
async function checkWith(exitCodes: Record<string, number>) {
    const events: string[] = [];
    const lines: string[] = [];
    const exitCode = await runChecks(
        async (command) => {
            const name = command.split(' ').at(-1) ?? '';
            events.push(`start ${name}`);
            await new Promise((resolve) => setImmediate(resolve));
            events.push(`end ${name}`);
            return { exitCode: exitCodes[name] ?? 0, log: `${name} log` };
        },
        (line) => lines.push(line)
    );
    const started = events.flatMap((event) => event.match(/(?<=^start ).+/)?.[0] ?? []);
    return { events, started, lines, exitCode };
}

suite('`pnpm run check`', () => {
    test('runs each check of the `checks` job in ci.yml, once', () => {
        const { generated, statics, tests } = CI_COMMANDS;
        assert.deepStrictEqual([...generated, ...statics, ...tests].sort(), checksOfCi().sort());
    });

    test('runs the generated files first, then the static checks together, then the tests one by one', async () => {
        const { events, exitCode } = await checkWith({});
        assert.deepStrictEqual(events, [
            'start scripts',
            'end scripts',
            'start check-generated',
            'end check-generated',
            'start check-types',
            'start lint:check',
            'start deps',
            'start unused',
            'end check-types',
            'end lint:check',
            'end deps',
            'end unused',
            'start test:coverage',
            'end test:coverage',
            'start test:web',
            'end test:web',
        ]);
        assert.strictEqual(exitCode, 0);
    });

    test('prints one line for each command: its name, exit code and time, and the log of a failed one', async () => {
        const { lines, exitCode } = await checkWith({ deps: 3 });
        const lineOf = (name: string) => lines.filter((line) => line.startsWith(`${name} `));
        assert.strictEqual(lineOf('unused').length, 1);
        assert.match(lineOf('unused')[0], /^unused +exit 0 +\d+\.\d s$/);
        assert.strictEqual(lineOf('deps').length, 1);
        assert.match(lineOf('deps')[0], /^deps +exit 3 +\d+\.\d s {2}deps log$/);
        assert.strictEqual(exitCode, 1);
    });

    for (const failing of ['scripts', 'check-generated', 'check-types']) {
        test(`when ${failing} fails, the static checks still run, and the tests do not start and are named`, async () => {
            const { started, lines, exitCode } = await checkWith({ [failing]: 2 });
            assert.deepStrictEqual(started, [
                'scripts',
                'check-generated',
                'check-types',
                'lint:check',
                'deps',
                'unused',
            ]);
            assert.strictEqual(lines.at(-1), 'Not run: test:coverage, test:web');
            assert.strictEqual(exitCode, 1);
        });
    }

    test('when the first tests fail, the others still run', async () => {
        const { started, lines, exitCode } = await checkWith({ 'test:coverage': 1 });
        assert.deepStrictEqual(started.slice(-2), ['test:coverage', 'test:web']);
        assert.ok(!lines.some((line) => line.startsWith('Not run')));
        assert.strictEqual(exitCode, 1);
    });
});

suite('A command of `pnpm run check`', () => {
    let folder: string;
    suiteSetup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
    });
    suiteTeardown(() => fs.rmSync(folder, { recursive: true }));

    /** Runs this code in Node as a check, and gives how it ended and what is in its log. */
    async function runCode(code: string) {
        const log = path.join(folder, 'command.log');
        const outcome = await runCommand(`node -e "${code}"`, log);
        return { outcome, log, output: fs.readFileSync(log, 'utf8') };
    }

    test('has its exit code, and all it printed in its log', async () => {
        const { outcome, log, output } = await runCode(
            "console.log('out'); console.error('err'); process.exitCode = 3"
        );
        assert.deepStrictEqual(outcome, { exitCode: 3, log });
        assert.match(output, /out/);
        assert.match(output, /err/);
    });

    test('gets VSCODE_TEST_CACHE, and not TEST_GREP, which would leave tests out', async () => {
        const { VSCODE_TEST_CACHE, TEST_GREP } = process.env;
        Object.assign(process.env, { VSCODE_TEST_CACHE: 'a folder', TEST_GREP: 'a title' });
        try {
            const { output } = await runCode(
                'console.log([process.env.VSCODE_TEST_CACHE, process.env.TEST_GREP])'
            );
            assert.match(output, /'a folder', undefined/);
        } finally {
            restore('VSCODE_TEST_CACHE', VSCODE_TEST_CACHE);
            restore('TEST_GREP', TEST_GREP);
        }
    });

    test('that cannot be stopped leaves none of the others running', async () => {
        const commands = ['one', 'other'].map((name) =>
            runCommand('node -e "process.exitCode = 0"', path.join(folder, `${name}.log`))
        );
        const stopped: number[] = [];
        try {
            stopRunning((pid) => {
                stopped.push(pid);
                throw new Error('it has ended');
            });
        } finally {
            await Promise.all(commands);
        }
        assert.strictEqual(new Set(stopped).size, 2);
    });
});

function restore(name: string, value: string | undefined) {
    if (value === undefined) {
        Reflect.deleteProperty(process.env, name);
    } else {
        process.env[name] = value;
    }
}
