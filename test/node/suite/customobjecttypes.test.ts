import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { waitFor, waitForMythicScript } from '..';
import { checkoutRoot } from '../../core/shippedDatasets';
import { removeTestFolder } from '../removeTestFolder';

// The extension itself runs here, with a Custom dataset in the settings that adds the Object types
// `objective` and `reward`, whose sign is `$`, and the File type of quests.
suite('A Custom Object type in the editor', () => {
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');
    let folder: string;
    let file: vscode.Uri;

    suiteSetup(async function () {
        this.timeout(60000);
        await vscode.extensions.getExtension('Lxlp.mythicscribe')!.activate();
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        const questFolder = path.join(folder, 'MythicMobs', 'Quests');
        fs.mkdirSync(questFolder, { recursive: true });
        file = vscode.Uri.file(path.join(questFolder, 'q.yml'));
        fs.writeFileSync(file.fsPath, '');
        const dataset = 'test/fixtures/datasets/good/object-types.mythicdatasets.json';
        const pathOrUrl = vscode.Uri.file(path.join(checkoutRoot(), dataset)).toString();
        // A plugin that the setting lacks would be added to it, which fails with no folder open.
        await settings().update('enabledPlugins', { MyQuests: true }, global);
        await settings().update('customDatasets', [{ source: 'File', pathOrUrl }], global);
        await vscode.commands.executeCommand('MythicScribe.loadDatasets');
    });

    suiteTeardown(async function () {
        this.timeout(60000);
        await vscode.window.showTextDocument(file);
        await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
        await settings().update('customDatasets', undefined, global);
        await settings().update('enabledPlugins', undefined, global);
        await vscode.commands.executeCommand('MythicScribe.loadDatasets');
        removeTestFolder(folder);
    });

    /** Puts the text in the editor of the quest file, with the cursor at its `|`. */
    async function write(textWithCursor: string): Promise<vscode.TextDocument> {
        const [before, after, ...more] = textWithCursor.split('|');
        assert.ok(after !== undefined && more.length === 0, 'the text has one `|`, the cursor');
        const document = await vscode.workspace.openTextDocument(file);
        const editor = await vscode.window.showTextDocument(document);
        await waitForMythicScript(document);
        await editor.edit((edit) =>
            edit.replace(new vscode.Range(0, 0, document.lineCount, 0), before + after)
        );
        const above = before.split('\n');
        const cursor = new vscode.Position(above.length - 1, above.at(-1)!.length);
        editor.selection = new vscode.Selection(cursor, cursor);
        return document;
    }

    test('a hover on an object of it has its title, its description and its attributes', async () => {
        const document = await write('A:\n  Objectives:\n  - kill{mob=B} $mon|ey{a=50}\n');
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            'vscode.executeHoverProvider',
            document.uri,
            vscode.window.activeTextEditor!.selection.active
        );
        const text = hovers
            .flatMap(({ contents }) => contents as vscode.MarkdownString[])
            .map(({ value }) => value)
            .join('\n');
        assert.match(text, /### \[Reward\]/);
        assert.match(text, /Gives money/);
        assert.match(text, /amount/);
    });

    test('its sign opens the completions as it is typed', async () => {
        const document = await write('A:\n  Objectives:\n  - kill{mob=B} |\n');
        await vscode.commands.executeCommand('type', { text: '$' });
        const expected = '  - kill{mob=B} $money{}';
        const line = await waitFor(
            'the one reward, taken from the completions that `$` opened',
            async () => {
                await vscode.commands.executeCommand('acceptSelectedSuggestion');
                return document.lineAt(2).text;
            },
            (found) => found === expected
        );
        assert.strictEqual(line, expected);
    });
});
