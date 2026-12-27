import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { waitFor, waitForKeys, waitForMythicScript } from '..';
import type { Datasets } from '../../../src/core/datasets/types/generated';
import { splitCursor } from '../../core/cursorMarker';
import { customDatasetFile } from '../../core/testDatasets';
import { removeTestFolder } from '../removeTestFolder';

const BOUND = 'prefixedvaluesbound';
const bound = { type: 'enum', enum: BOUND, description: '' } as const;

/** A Composed Enum with a prefix, and an option of a mob and an Attribute that take its values. */
const datasets: Datasets = {
    enums: {
        [BOUND]: {
            parts: [
                { source: 'values', values: ['HEALTH'], prefix: 'stat.' },
                { source: 'values', values: ['sharpness'], prefix: 'minecraft:' },
                { source: 'values', values: ['PLAIN'] },
            ],
        },
    },
    schemas: { mob: { PrefixedBound: bound } },
    objects: {
        mechanic: {
            MythicMobs: [
                {
                    class: 'PrefixedBind',
                    name: ['prefixedbind'],
                    description: '',
                    link: '',
                    attributes: [{ name: ['to'], default_value: null, ...bound }],
                },
            ],
        },
    },
};

// The extension itself runs here: which part of a value the editor writes over, and which items it
// keeps for what is written, is VS Code's own work.
suite('A value taken after its prefix', () => {
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');
    let folder: string;
    let file: vscode.Uri;

    suiteSetup(async () => {
        await vscode.extensions.getExtension('Lxlp.mythicscribe')!.activate();
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        const mobs = path.join(folder, 'MythicMobs', 'Mobs');
        fs.mkdirSync(mobs, { recursive: true });
        file = vscode.Uri.file(path.join(mobs, 'prefixed.yml'));
        fs.writeFileSync(file.fsPath, '');
        const custom = path.join(folder, 'prefixed.mythicdatasets.json');
        fs.writeFileSync(custom, JSON.stringify(customDatasetFile(datasets)));
        const pathOrUrl = vscode.Uri.file(custom).toString();
        await settings().update('customDatasets', [{ source: 'File', pathOrUrl }], global);
        await vscode.commands.executeCommand('MythicScribe.loadDatasets');
    });

    suiteTeardown(async () => {
        await vscode.window.showTextDocument(file);
        await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
        await settings().update('customDatasets', undefined, global);
        await vscode.commands.executeCommand('MythicScribe.loadDatasets');
        await removeTestFolder(folder);
    });

    /** The last row once the first item offered at the `|` of the text is taken. */
    async function taken(textWithCursor: string): Promise<string> {
        const { text, offset } = splitCursor(textWithCursor);
        const document = await vscode.workspace.openTextDocument(file);
        const editor = await vscode.window.showTextDocument(document);
        await waitForMythicScript(document);
        await waitForKeys(document);
        await editor.edit((edit) =>
            edit.replace(new vscode.Range(0, 0, document.lineCount, 0), text)
        );
        // Not an offset: the file may have Windows line ends.
        const above = text.slice(0, offset).split('\n');
        const cursor = new vscode.Position(above.length - 1, above.at(-1)!.length);
        editor.selection = new vscode.Selection(cursor, cursor);
        const lastRow = () => document.lineAt(document.lineCount - 1).text;
        const before = lastRow();
        await vscode.commands.executeCommand('editor.action.triggerSuggest');
        return waitFor(
            `an item to be taken at ${textWithCursor}`,
            async () => {
                await vscode.commands.executeCommand('acceptSelectedSuggestion');
                return lastRow();
            },
            (row) => row !== before
        );
    }

    const places = [
        { where: "a key's value", above: 'A:\n', row: '  PrefixedBound: ' },
        { where: 'an Attribute', above: 'A:\n  Skills:\n', row: '  - prefixedbind{to=' },
    ];
    const values = [
        { written: 'stat.he|', value: 'stat.HEALTH' },
        { written: 'minecraft:sh|', value: 'minecraft:sharpness' },
        { written: '"stat.he|"', value: '"stat.HEALTH"' },
        { written: 'PL|', value: 'PLAIN' },
    ];
    for (const { where, above, row } of places) {
        for (const { written, value } of values) {
            test(`in ${where}, \`${written}\` becomes \`${value}\``, async () => {
                assert.strictEqual(await taken(above + row + written), row + value);
            });
        }
    }
});
