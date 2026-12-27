import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { waitFor, waitForKeys, waitForMythicScript } from '..';
import { removeTestFolder } from '../removeTestFolder';

// The extension itself runs here: a shortcut reacts to the `=` typed in the active editor.
suite('Shortcuts', () => {
    let folder: string;

    suiteSetup(async () => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        await vscode.extensions.getExtension('Lxlp.mythicscribe')!.activate();
    });

    suiteTeardown(() => removeTestFolder(folder));

    teardown(async () => {
        // In a test run VS Code asks nothing: it closes without saving.
        await vscode.window.tabGroups.close(
            vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs)
        );
    });

    /** Opens a new metaskill file with the text, and the cursor at its end. */
    async function open(file: string, text: string): Promise<vscode.TextDocument> {
        const onDisk = path.join(folder, 'MythicMobs', 'Skills', file);
        fs.mkdirSync(path.dirname(onDisk), { recursive: true });
        fs.writeFileSync(onDisk, text);
        const document = await vscode.workspace.openTextDocument(onDisk);
        const editor = await vscode.window.showTextDocument(document, { preview: false });
        await waitFor(
            `${file} to be the active editor`,
            () => vscode.window.activeTextEditor?.document.uri.toString(),
            (active) => active === document.uri.toString()
        );
        await waitForMythicScript(document);
        await waitForKeys(document);
        const end = document.positionAt(text.length);
        editor.selection = new vscode.Selection(end, end);
        return document;
    }

    const typed = [
        { variable: 'c.foo', file: 'no-type-letter.yml' },
        { variable: 'c.i.foo', file: 'type-letter-i.yml' },
    ];
    for (const { variable, file } of typed) {
        test(`the \`=\` of \`- ${variable}=\` writes a setvariable of type INTEGER`, async () => {
            const before = 'Ask:\n  Skills:\n  - ';
            const document = await open(file, before + variable);

            await vscode.commands.executeCommand('type', { text: '=' });

            const text = await waitFor(
                'the shortcut to write its mechanic',
                () => document.getText(),
                (now) => now.includes('setvariable')
            );
            assert.strictEqual(text, `${before}setvariable{var=caster.foo;type=INTEGER;value=} `);
        });
    }
});
