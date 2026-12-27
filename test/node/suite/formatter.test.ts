import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { getFormatter } from '../../../src/common/formatter/formatter';
import { getLogger } from '../../../src/common/providers/loggerProvider';
import { setLogger } from '../../../src/core/log';
import { formatterOf, newFile, useEditorDatasets, useShippedDatasets } from '../editorProviders';

// What the formatter makes of a file is tested in `test/core/suite/formatter.test.ts`.
suite('Formatting a document', () => {
    suiteSetup(() => useEditorDatasets());
    suiteTeardown(() => useShippedDatasets());

    teardown(() => sinon.restore());

    /** The edits for a document whose indent, for VS Code, has these columns. */
    async function editsFor(
        document: vscode.TextDocument,
        tabSize: number
    ): Promise<vscode.TextEdit[]> {
        const edits = await formatterOf(getFormatter).provideDocumentFormattingEdits(
            document,
            { tabSize, insertSpaces: true },
            new vscode.CancellationTokenSource().token
        );
        return edits ?? [];
    }

    test('a document that is not in the active editor is formatted with its own indent', async () => {
        const document = await newFile(
            ['Zed:', '  Skills:', '    - skill{s=[ - delay 5 ]} @self # c', ''].join('\n')
        );
        const active = await vscode.window.showTextDocument(await newFile('Bob:\n  Health: 20\n'));
        active.options = { tabSize: 2, insertSpaces: true };

        const edit = new vscode.WorkspaceEdit();
        edit.set(document.uri, await editsFor(document, 4));
        await vscode.workspace.applyEdit(edit);

        assert.deepStrictEqual(document.getText().split(/\r?\n/), [
            'Zed:',
            '    Skills:',
            '    - skill{',
            '            s=[',
            '                - delay 5',
            '            ]} @self # c',
            '',
        ]);
        assert.deepStrictEqual(await editsFor(document, 4), []);
        assert.match(active.document.getText(), /^Bob:\r?\n {2}Health: 20\r?\n$/);
    });

    test('a document that the server cannot load gets no edit and shows no message', async () => {
        setLogger(getLogger());
        const log = sinon.spy(getLogger(), 'log');
        const document = await newFile('Zed:\n    Display: "Zed" the mob\n    Health:    20   ');
        const formatter = formatterOf(getFormatter);
        // The formatter answers at once, so a message between the two lines is its own, and not one
        // of the extension that starts beside the tests.
        const messages = (
            ['showInformationMessage', 'showWarningMessage', 'showErrorMessage'] as const
        ).map((method) => sinon.stub(vscode.window, method).resolves());
        const answer = formatter.provideDocumentFormattingEdits(
            document,
            { tabSize: 2, insertSpaces: true },
            new vscode.CancellationTokenSource().token
        );
        const shown = messages.flatMap((message) => message.args);
        messages.forEach((message) => message.restore());

        assert.deepStrictEqual(await answer, []);
        assert.deepStrictEqual(shown, []);
        const warnings = log
            .getCalls()
            .filter(({ args }) => args[1] === vscode.LogLevel.Warning)
            .map(({ args }) => String(args[0]));
        assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        assert.match(warnings[0], /^Not formatted: .+, row 2: the server cannot load it/);
    });
});
