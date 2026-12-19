import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { ExternalToolIcons } from '../../../src/common/externalTools/externalToolIcons';
import { loadNodeEvents } from '../../../src/common/mythicnodes/utils/NodeEvents';
import { scribeCodeLensProvider } from '../../../src/common/providers/codeLensProvider';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { nodeStore } from '../../../src/common/providers/nodeStoreProvider';
import { fileTypeOf, fromVsUri } from '../../../src/common/utils/vscodeValues';
import { openUrl } from '../../../src/common/utils/openUrl';
import { type ExternalTool } from '../../../src/core/datasets/types/generated';
import { type NodeFileType } from '../../../src/core/mythicnodes/readNodes';
import { setSettings } from '../../../src/core/settings';
import { OPEN_TOOL_HOOK } from '../../../src/core/toolHooks';
import { waitFor } from '..';
import { newFile, useEditorDatasets, useShippedDatasets } from '../editorProviders';
import { removeTestFolder } from '../removeTestFolder';

/** The 8 bytes that every PNG starts with, and one more, in base64. */
const PNG = 'data:image/png;base64,iVBORw0KGgoA';

/** A tool of these tests, whose one Tool hook marks each row with a Text. */
const tool: ExternalTool = {
    name: 'Zzz Marks',
    author: 'Zzz',
    url: 'https://zzz.example/',
    description: '',
    icon: PNG,
    hooks: [
        {
            name: 'preview',
            form: 'mark',
            scope: 'line',
            title: 'Preview in Zzz',
            shown: true,
            match: { text: true },
            query: { input: { value: true } },
        },
    ],
};

const settings = () => vscode.workspace.getConfiguration('MythicScribe');
const global = vscode.ConfigurationTarget.Global;

/** A mob file with a Text on row 2, read by the store of this copy of the extension. */
async function readMob(): Promise<vscode.TextDocument> {
    const document = await newFile('Zed:\n  Skills:\n  - zzzsay{m=Hi}\n');
    nodeStore.replaceDocument(
        fromVsUri(document.uri),
        fileTypeOf(document) as NodeFileType,
        document.getText()
    );
    return document;
}

/** Puts in use these External tools, with a mechanic whose `message` is a Text. */
function useTools(externalTools: ExternalTool[]): void {
    useEditorDatasets({
        objects: {
            mechanic: {
                MythicMobs: [
                    {
                        class: 'ZzzSay',
                        name: ['zzzsay'],
                        description: 'Says a text',
                        link: '',
                        attributes: [
                            {
                                name: ['message', 'm'],
                                text: true,
                                description: 'The text',
                                default_value: '',
                            },
                        ],
                    },
                ],
            },
        },
        externalTools,
    });
}

/** The CodeLenses of the document, as `<row> <title>`. */
function lensesOf(document: vscode.TextDocument): string[] {
    return scribeCodeLensProvider
        .provideCodeLenses(document)
        .map(({ range, command }) => `${range.start.line} ${command?.title}`);
}

suite('Tool hook Marks in the editor', () => {
    suiteSetup(() => setSettings(extensionSettings));
    suiteTeardown(() => useShippedDatasets());
    teardown(async () => {
        sinon.restore();
        await settings().update('toolHooks', undefined, global);
    });

    test('a Tool hook of form mark has a CodeLens with its title, that opens its External tool with the value', async () => {
        await vscode.extensions.getExtension('Lxlp.mythicscribe')!.activate();
        useTools([tool]);
        const document = await readMob();
        const opened = sinon.stub(vscode.env, 'openExternal').resolves(true);

        const [lens, ...more] = scribeCodeLensProvider.provideCodeLenses(document);
        assert.deepStrictEqual(more, []);
        assert.strictEqual(lens.range.start.line, 2);
        assert.strictEqual(lens.command?.title, 'Preview in Zzz');
        assert.strictEqual(lens.command.command, OPEN_TOOL_HOOK);
        assert.ok((await vscode.commands.getCommands(true)).includes(OPEN_TOOL_HOOK));
        await openUrl(...(lens.command.arguments as Parameters<typeof openUrl>));

        assert.strictEqual(
            opened.firstCall.args[0] as unknown as string,
            'https://zzz.example/?input=Hi&utm_source=mythicscribe&utm_medium=referral&utm_campaign=tools&utm_content=mark'
        );
    });

    test('an External tool whose icon does not decode keeps the CodeLens of its Mark', async () => {
        useTools([{ ...tool, icon: 'data:image/png;base64,!!!' }]);

        assert.deepStrictEqual(lensesOf(await readMob()), ['2 Preview in Zzz']);
    });

    // This one wires the events of the test's own copy of the extension.
    test('MythicScribe.toolHooks turns the Mark off, and on again, drawing the Marks each time', async () => {
        useTools([tool]);
        const document = await readMob();
        const subscriptions: vscode.Disposable[] = [];
        const context = { subscriptions } as unknown as vscode.ExtensionContext;
        let drawn = 0;
        const counting = scribeCodeLensProvider.onDidChangeCodeLenses(() => drawn++);
        try {
            loadNodeEvents(context);

            await settings().update('toolHooks', { 'Zzz Marks.preview': false }, global);
            await waitFor(
                'the Marks to be drawn again',
                () => drawn,
                (times) => times > 0
            );
            assert.deepStrictEqual(lensesOf(document), []);

            drawn = 0;
            await settings().update('toolHooks', undefined, global);
            await waitFor(
                'the Marks to be drawn again',
                () => drawn,
                (times) => times > 0
            );
            assert.deepStrictEqual(lensesOf(document), ['2 Preview in Zzz']);
        } finally {
            counting.dispose();
            subscriptions.forEach((subscription) => subscription.dispose());
        }
    });
});

suite("The icons of the External tools' Marks", () => {
    let folder: string;
    setup(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-icons-'));
    });
    teardown(() => removeTestFolder(folder));

    test('an icon is written once to the storage, and its file then given', async () => {
        let written = 0;
        const icons = new ExternalToolIcons(
            vscode.Uri.file(path.join(folder, 'toolIcons')),
            () => written++
        );

        assert.strictEqual(icons.fileOf(PNG), undefined);
        assert.strictEqual(icons.fileOf(PNG), undefined);
        const file = await waitFor('the icon to be written', () => icons.fileOf(PNG), Boolean);

        assert.deepStrictEqual(
            [...fs.readFileSync(file!.fsPath)],
            [137, 80, 78, 71, 13, 10, 26, 10, 0]
        );
        assert.strictEqual(fs.readdirSync(path.join(folder, 'toolIcons')).length, 1);
        assert.strictEqual(written, 1);
    });

    test('an icon that does not decode is not written, and has no file', async () => {
        let written = 0;
        const icons = new ExternalToolIcons(
            vscode.Uri.file(path.join(folder, 'toolIcons')),
            () => written++
        );
        const broken = 'data:image/png;base64,aGVsbG8=';

        assert.strictEqual(icons.fileOf(broken), undefined);
        // Written after the broken one: once it is, the broken one would be too.
        await waitFor('another icon to be written', () => icons.fileOf(PNG), Boolean);

        assert.strictEqual(icons.fileOf(broken), undefined);
        assert.strictEqual(written, 1);
        assert.strictEqual(fs.readdirSync(path.join(folder, 'toolIcons')).length, 1);
    });
});
