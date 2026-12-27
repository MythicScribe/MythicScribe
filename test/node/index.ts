/* eslint-disable no-console */
import * as assert from 'assert';
import * as path from 'path';
import { inspect } from 'util';

import { globSync } from 'glob'; // Use globSync for synchronous file matching
import Mocha from 'mocha';
import * as vscode from 'vscode';
import * as sinon from 'sinon';

/** How long a test or a hook may run, unless it says otherwise. */
const TEST_TIMEOUT = 60000;

/**
 * Runs once before the tests: from run() below, and from VS Code's Testing view,
 * which loads this file as a preload (see .vscode-test.mjs).
 */
export async function mochaGlobalSetup(): Promise<void> {
    // The tests run on the data of this checkout, not on what GitHub has.
    await vscode.workspace
        .getConfiguration('MythicScribe')
        .update('datasetSource', 'Local', vscode.ConfigurationTarget.Global);
}

export async function run(): Promise<void> {
    await mochaGlobalSetup();

    // Create the Mocha test runner
    const mocha = new Mocha({
        ui: 'tdd',
        color: true,
    });

    // Well over the waits that a test chains, so that a slow `waitFor` fails with its message
    // before Mocha stops the test: up to six of 5 s. Keep `.vscode-test.mjs` in step.
    mocha.timeout(TEST_TIMEOUT);

    // Only the tests whose title matches, to work on one suite: CONTRIBUTING.md, "Test".
    const { TEST_GREP } = process.env;
    if (TEST_GREP) {
        mocha.grep(TEST_GREP);
    }

    // Get the path to the test files
    const testsRoot = path.resolve(__dirname, '../test/suite');
    // Log every file in the testsRoot directory

    // Find all test files using globSync
    const files = globSync('**/*.test.js', { cwd: testsRoot });

    // Add each test file to Mocha
    files.forEach((file) => {
        mocha.addFile(path.resolve(testsRoot, file));
    });

    // Return a promise to run the tests
    return new Promise((resolve, reject) => {
        try {
            // Run the tests
            const runner = mocha.run((failures) => {
                if (failures > 0) {
                    reject(new Error(`${failures} tests failed.`));
                } else if (runner.total === 0) {
                    reject(new Error(`No test matches TEST_GREP: ${TEST_GREP}`));
                } else {
                    resolve();
                }
            });
        } catch (err) {
            console.error(err);
            reject(err);
        }
    });
}

/**
 * Asks until `ok` holds, and returns that answer: the extension scans, loads its Datasets and
 * runs its commands in the background, so a test waits for what it checks. When `ok` does not hold
 * within `ms`, fails with `what` it waited for and the last answer, rather than handing that answer
 * on to an assertion that would fail without saying why.
 */
export async function waitFor<T, Found extends T>(
    what: string,
    ask: () => T | PromiseLike<T>,
    ok: (found: T) => found is Found,
    ms?: number
): Promise<Found>;
export async function waitFor<T>(
    what: string,
    ask: () => T | PromiseLike<T>,
    ok: (found: T) => boolean,
    ms?: number
): Promise<T>;
export async function waitFor<T>(
    what: string,
    ask: () => T | PromiseLike<T>,
    ok: (found: T) => boolean,
    ms = 5000
): Promise<T> {
    const deadline = Date.now() + ms;
    for (;;) {
        const found = await ask();
        if (ok(found)) {
            return found;
        }
        if (Date.now() >= deadline) {
            const last = inspect(found, { depth: 3, breakLength: Infinity }).slice(0, 500);
            assert.fail(`waited ${ms} ms for ${what}; the last answer was ${last}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
}

/**
 * Waits until the extension has switched the document to MythicScript, which it does when the
 * document becomes the active editor.
 */
export async function waitForMythicScript(document: vscode.TextDocument) {
    await waitFor(
        `${path.basename(document.uri.path)} to be in MythicScript`,
        () => document.languageId,
        (language) => language === 'mythicscript'
    );
}

/**
 * Waits until a key typed in the editor reaches the document, whose editor has the focus, and takes
 * the key back. In some windows, when several VS Code test windows run at once, the editor takes no
 * keys, and `type` and the commands of the suggestions do nothing there and throw nothing: a test
 * that uses them calls this first, so that it fails saying why. `state.focused` does not tell.
 */
export async function waitForKeys(document: vscode.TextDocument, ms?: number): Promise<void> {
    const before = document.getText();
    const send = async (command: string, argument?: object) => {
        await vscode.commands.executeCommand(command, argument);
        return document.getText();
    };
    await waitFor(
        `a typed key to reach ${path.basename(document.uri.path)}: the editor takes no keys, ` +
            'and another VS Code window may have the focus',
        // A `%` opens no completions, is in no shortcut, and the editor adds no partner to it.
        () => send('type', { text: '%' }),
        (text) => text !== before,
        ms
    );
    await waitFor(
        'the typed key to be undone',
        () => send('undo'),
        (text) => text === before
    );
}

export function getDocumentLastPosition(document: vscode.TextDocument) {
    return document.positionAt(document.getText().length);
}

export function getStubDocument(text: string[]) {
    return {
        getText: sinon.stub().callsFake((range?: vscode.Range) => {
            if (!range) {
                return text.join('\n');
            }
            return text
                .slice(range.start.line, range.end.line + 1)
                .join('\n')
                .substring(
                    range.start.character,
                    range.end.character + range.end.line - range.start.line
                );
        }),
        lineAt: sinon.stub().callsFake((line) => {
            return {
                text: text[line],
            };
        }),
        uri: {} as vscode.Uri,
        fileName: '',
        isUntitled: false,
        languageId: '',
        version: 1,
        isDirty: false,
        isClosed: false,
        save: sinon.stub().resolves(true),
        eol: vscode.EndOfLine.LF,
        lineCount: text.length,
    } as unknown as vscode.TextDocument;
}
