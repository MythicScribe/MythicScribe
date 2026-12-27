import * as assert from 'assert';

import * as vscode from 'vscode';
import * as sinon from 'sinon';

import { waitFor } from '..';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { removeBracketsTextListener } from '../../../src/common/textchanges/bracketsremover';
import { setSettings } from '../../../src/core/settings';
import { newFile, useEditorDatasets, useShippedDatasets } from '../editorProviders';

type SelectionListener = (event: vscode.TextEditorSelectionChangeEvent) => void;

/**
 * The listener that `removeBracketsTextListener` registers, caught instead of registered: VS Code
 * catches what a listener throws, so a test that only moves the cursor would not see it.
 */
function caughtListener(): SelectionListener {
    const stub = sinon
        .stub(vscode.window, 'onDidChangeTextEditorSelection')
        .returns({ dispose: () => undefined });
    try {
        removeBracketsTextListener();
        return stub.firstCall.args[0];
    } finally {
        stub.restore();
    }
}

suite('The listener that removes empty braces', () => {
    let listener: SelectionListener;
    let now = Date.now();

    suiteSetup(() => {
        setSettings(extensionSettings);
        useEditorDatasets();
        listener = caughtListener();
    });
    suiteTeardown(() => useShippedDatasets());

    teardown(async () => {
        // In a test run VS Code asks nothing: it closes without saving.
        await vscode.window.tabGroups.close(
            vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs)
        );
    });

    /** Tells the listener that the keyboard moved the cursor to this column of a new file's row. */
    async function moveTo(column: number, text: string): Promise<vscode.TextDocument> {
        const document = await newFile(text);
        const editor = await vscode.window.showTextDocument(document, { preview: false });
        const selection = new vscode.Selection(0, column, 0, column);
        editor.selection = selection;
        // The listener works at most twice a second.
        now += 1000;
        const clock = sinon.stub(Date, 'now').returns(now);
        try {
            listener({
                textEditor: editor,
                selections: [selection],
                kind: vscode.TextEditorSelectionChangeKind.Keyboard,
            });
        } finally {
            clock.restore();
        }
        return document;
    }

    for (const column of [0, 1]) {
        test(`it does nothing with the cursor in column ${column}`, async () => {
            const document = await moveTo(column, '{}');
            assert.strictEqual(document.getText(), '{}');
        });
    }

    // Column 2 is the first one with room for the braces before the cursor.
    for (const before of ['', '  - damage']) {
        test(`it writes a space over the braces of \`${before}{}\``, async () => {
            const document = await moveTo(before.length + 2, `${before}{} @self`);
            const text = await waitFor(
                'the braces to be removed',
                () => document.getText(),
                (found) => !found.includes('{}')
            );
            assert.strictEqual(text, `${before}  @self`);
        });
    }
});
