import * as assert from 'assert';

import * as vscode from 'vscode';

import { waitForKeys } from '..';

suite('waitForKeys', () => {
    // In a test run VS Code asks nothing: it closes without saving.
    const closeAll = () =>
        vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs));

    setup(closeAll);
    teardown(closeAll);

    test('leaves the text and the cursor as they were', async () => {
        const text = 'Ask:\n  Skills:\n  - c.foo';
        const document = await vscode.workspace.openTextDocument({ content: text });
        const editor = await vscode.window.showTextDocument(document);
        const cursor = new vscode.Position(1, 2);
        editor.selection = new vscode.Selection(cursor, cursor);
        const texts: string[] = [];
        const listener = vscode.workspace.onDidChangeTextDocument((event) => {
            if (event.document === document && event.contentChanges.length > 0) {
                texts.push(document.getText());
            }
        });

        try {
            await waitForKeys(document);
        } finally {
            listener.dispose();
        }

        assert.deepStrictEqual(texts, ['Ask:\n  %Skills:\n  - c.foo', text]);
        assert.ok(editor.selection.isEqual(new vscode.Selection(cursor, cursor)));
    });

    test('says that the editor takes no keys when none arrives', async () => {
        const document = await vscode.workspace.openTextDocument({ content: 'A:' });

        await assert.rejects(waitForKeys(document, 200), {
            name: 'AssertionError',
            message: /the editor takes no keys.*another VS Code window may have the focus/,
        });
        assert.strictEqual(document.getText(), 'A:');
    });
});
