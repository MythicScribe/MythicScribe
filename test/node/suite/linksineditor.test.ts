import * as assert from 'assert';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { waitFor, waitForMythicScript } from '..';
import { asWorkspaceFolder } from '../asWorkspaceFolder';

// The extension itself runs here, on the data it ships with: Go to Definition and the warnings
// find Links with one module, as the hover does (test/core/suite/hover.test.ts).
suite('Links in the editor', () => {
    const MOB = 'mobs/testmob.yml';
    const SKILL = 'skills/testskill.yml';
    const DROPS = 'droptables/testdroptable.yml';
    const root = path.resolve(__dirname, '../../../test/fixtures/mythicmobs');
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');

    async function open(
        file: string,
        text: string,
        column?: vscode.ViewColumn
    ): Promise<vscode.TextDocument> {
        const document = await vscode.workspace.openTextDocument(
            vscode.Uri.file(path.join(root, file))
        );
        const editor = await vscode.window.showTextDocument(document, column);
        // The extension switches a document to MythicScript when its editor becomes the active one.
        await waitFor(
            `${file} to be the active editor`,
            () => vscode.window.activeTextEditor?.document.uri.toString(),
            (active) => active === document.uri.toString()
        );
        await waitForMythicScript(document);
        await editor.edit((edit) =>
            edit.replace(new vscode.Range(0, 0, document.lineCount, 0), text)
        );
        return document;
    }

    /** Where the `at`th match of `word` starts, plus one character. */
    function find(document: vscode.TextDocument, word: string, at = 0): vscode.Position {
        let offset = -1;
        for (let i = 0; i <= at; i++) {
            offset = document.getText().indexOf(word, offset + 1);
        }
        assert.ok(offset >= 0, `no ${word}`);
        return document.positionAt(offset + 1);
    }

    /** The lines that Go to Definition jumps to, as `<file name>:<line>`. */
    async function targets(document: vscode.TextDocument, at: vscode.Position) {
        const found = await vscode.commands.executeCommand<
            (vscode.Location | vscode.LocationLink)[]
        >('vscode.executeDefinitionProvider', document.uri, at);
        return found.map((target) => {
            const [uri, range] =
                'targetUri' in target
                    ? [target.targetUri, target.targetRange]
                    : [target.uri, target.range];
            return `${path.basename(uri.fsPath)}:${range.start.line}`;
        });
    }

    function warnings(document: vscode.TextDocument): string[] {
        return vscode.languages.getDiagnostics(document.uri).map(({ message }) => message);
    }

    /** Opens the text, and waits until the scan found the Link at the `at`th `word`. */
    async function scanned(file: string, text: string, word: string, at = 0) {
        const document = await open(file, text);
        const found = await waitFor(
            `the scan to find the Link at ${word}`,
            () => targets(document, find(document, word, at)),
            (lines) => lines.length > 0
        );
        assert.strictEqual(found.length, 1, `the scan did not find ${word}`);
        return document;
    }

    /** Replaces the first `from` with `to`. The text is not saved. */
    async function change(document: vscode.TextDocument, from: string, to: string) {
        const start = document.positionAt(document.getText().indexOf(from));
        const editor = await vscode.window.showTextDocument(document);
        await editor.edit((edit) =>
            edit.replace(new vscode.Range(start, start.translate(0, from.length)), to)
        );
    }

    /** Writes a new file, as the user would from the explorer. */
    async function createFile(file: string, text: string): Promise<vscode.Uri> {
        const uri = vscode.Uri.file(path.join(root, file));
        const edit = new vscode.WorkspaceEdit();
        edit.createFile(uri, { overwrite: true, contents: Buffer.from(text) });
        await vscode.workspace.applyEdit(edit);
        return uri;
    }

    async function deleteFile(uri: vscode.Uri): Promise<void> {
        const edit = new vscode.WorkspaceEdit();
        edit.deleteFile(uri, { ignoreIfNotExists: true });
        await vscode.workspace.applyEdit(edit);
    }

    suiteSetup(async function () {
        this.timeout(60000);
        await vscode.extensions.getExtension('Lxlp.mythicscribe')!.activate();
    });

    suite('The last scan has the Nodes, the text on screen has the Links', () => {
        setup(() => settings().update('fileParsingPolicy', { parseOnModification: true }, global));
        teardown(() => settings().update('fileParsingPolicy', undefined, global));

        test('an option that names a mob: `Mount: Zed`', async () => {
            const text = 'Zed:\n  Health: 1\nRider:\n  Template: Zed\n';
            const document = await scanned(MOB, text, 'Zed', 1);
            await settings().update('fileParsingPolicy', { parseOnModification: false }, global);
            await change(document, 'Template', 'Mount');

            const zed = find(document, 'Zed', 1);
            assert.deepStrictEqual(await targets(document, zed), ['testmob.yml:0']);
        });

        test('an option of spells names metaskills: `ChildSpells`', async () => {
            const text = 'Child:\n  Skills:\n  - delay 1\nParent:\n  Skills:\n  - skill:Child\n';
            const document = await scanned(SKILL, text, 'Child', 1);
            await settings().update('fileParsingPolicy', { parseOnModification: false }, global);
            await change(document, 'Skills:\n  - skill:Child', 'ChildSpells:\n  - Child');

            // The second `Child` is now in `ChildSpells`.
            const child = find(document, 'Child', 2);
            assert.deepStrictEqual(await targets(document, child), ['testskill.yml:0']);
        });

        test('a condition action is a whole word (B16)', async () => {
            const text =
                'Tgt:\n  Skills:\n  - delay 1\nA:\n  Conditions:\n' +
                '  - incombat true cast Tgt\n  - incombat true recast Tgt\n';
            const document = await scanned(SKILL, text, 'Tgt', 1);
            assert.deepStrictEqual(await targets(document, find(document, 'Tgt', 2)), []);
        });

        test('a droptable named in `Drops`', async () => {
            const text = 'MyTable:\n  Drops:\n  - STONE 1\nOther:\n  Drops:\n  - MyTable 1\n';
            const document = await open(DROPS, text);
            const found = await waitFor(
                'the Link at the second `MyTable`',
                () => targets(document, find(document, 'MyTable', 1)),
                (lines) => lines.length > 0
            );
            assert.deepStrictEqual(found, ['testdroptable.yml:0']);
        });

        test('a metaskill with parameters has a CodeLens on its name that documents them', async () => {
            const text =
                'Other:\n  Skills:\n  - delay 1\nAsk:\n  Skills:\n  - message{m=<skill.who>}\n';
            const document = await open(SKILL, text);
            const lenses = () =>
                vscode.commands.executeCommand<vscode.CodeLens[]>(
                    'vscode.executeCodeLensProvider',
                    document.uri
                );
            const found = await waitFor(
                'the CodeLens of the metaskill',
                async () =>
                    (await lenses()).map(
                        ({ range, command }) => `${range.start.line} ${command?.title}`
                    ),
                (shown) => shown.length > 0
            );
            assert.deepStrictEqual(found, ['3 🛈 Create Metaskill Documentation']);

            const [{ command }] = await lenses();
            await vscode.commands.executeCommand(command!.command, ...command!.arguments!);
            const written = await waitFor(
                'the documentation to be written above `Ask:`',
                () => document.lineAt(3).text,
                (line) => line !== 'Ask:'
            );
            assert.strictEqual(written, '# @mechanic  ');
            assert.match(document.lineAt(6).text, /^# @param \{ParameterType\} who /);
        });

        test('the CodeLens documents its own metaskill while another editor is active', async () => {
            const skill = await open(SKILL, 'Ask:\n  Skills:\n  - message{m=<skill.who>}\n');
            const [lens] = await waitFor(
                'the CodeLens of the metaskill',
                () =>
                    vscode.commands.executeCommand<vscode.CodeLens[]>(
                        'vscode.executeCodeLensProvider',
                        skill.uri
                    ),
                (lenses) => lenses.length > 0
            );
            const mobText = 'Zed:\n  Health: 1\n';
            const mob = await open(MOB, mobText, vscode.ViewColumn.Two);
            try {
                await vscode.commands.executeCommand(
                    lens.command!.command,
                    ...lens.command!.arguments!
                );
                const written = await waitFor(
                    'the documentation to be written above `Ask:`',
                    () => skill.lineAt(0).text,
                    (line) => line !== 'Ask:'
                );
                assert.strictEqual(written, '# @mechanic  ');
                assert.strictEqual(mob.getText(), mobText);
            } finally {
                // Left open, the second column can stay active in the tests after this one, as
                // the side-by-side test of filetypeofdocument.test.ts says.
                await vscode.window.tabGroups.close(
                    vscode.window.tabGroups.all.filter(
                        ({ viewColumn }) => viewColumn !== vscode.ViewColumn.One
                    )
                );
            }
        });

        test('Go to Definition lists each file that defines the name', async () => {
            const second = await createFile('mobs/secondmob.yml', 'Zed:\n  Health: 2\n');
            try {
                const document = await open(MOB, 'Zed:\n  Health: 1\nRider:\n  Mount: Zed\n');
                const found = await waitFor(
                    'the Links to both files that define `Zed`',
                    () => targets(document, find(document, 'Zed', 1)),
                    (lines) => lines.length > 1
                );
                assert.deepStrictEqual(found.sort(), ['secondmob.yml:0', 'testmob.yml:0']);
            } finally {
                await deleteFile(second);
            }
        });
    });

    suite('Warnings', () => {
        const atWarning = {
            'duplicate-template': 'warning',
            'duplicate-entry': 'warning',
            'missing-node': 'warning',
        };

        let inWorkspace: sinon.SinonStub[];

        setup(async () => {
            const { findFiles } = vscode.workspace;
            inWorkspace = [
                asWorkspaceFolder(root),
                // A file created there is read only if a search of the workspace finds it.
                sinon
                    .stub(vscode.workspace, 'findFiles')
                    .callsFake((include, exclude) =>
                        findFiles(
                            typeof include === 'string'
                                ? new vscode.RelativePattern(vscode.Uri.file(root), include)
                                : include,
                            exclude
                        )
                    ),
            ];
            await settings().update('fileParsingPolicy', { parseOnModification: true }, global);
            await settings().update('checks', atWarning, global);
        });
        teardown(async () => {
            inWorkspace.forEach((stub) => stub.restore());
            await settings().update('fileParsingPolicy', undefined, global);
            await settings().update('checks', undefined, global);
        });

        /** The entries of the Problems panel for a document, as `<severity> <code>: <message>`. */
        function entries(document: vscode.TextDocument): string[] {
            return vscode.languages
                .getDiagnostics(document.uri)
                .map(
                    ({ severity, code, message }) =>
                        `${vscode.DiagnosticSeverity[severity]} ${String(code)}: ${message}`
                );
        }

        test('a change of the level of a Check shows at once, with the Check as code', async () => {
            const document = await open(MOB, 'a:\n  Mount: NoSuchNode\n');
            const missing = 'missing-node: Unresolved mob at a -> NoSuchNode';
            const shown = await waitFor(
                'the Finding of `NoSuchNode`',
                () => entries(document),
                (found) => found.length > 0
            );
            assert.deepStrictEqual(shown, [`Warning ${missing}`]);

            await settings().update('checks', { ...atWarning, 'missing-node': 'error' }, global);
            const errors = await waitFor(
                'the Finding to be an error',
                () => entries(document),
                (found) => found.some((entry) => entry.startsWith('Error'))
            );
            assert.deepStrictEqual(errors, [`Error ${missing}`]);

            await settings().update('checks', { ...atWarning, 'missing-node': 'off' }, global);
            const none = await waitFor(
                'the Finding to go, its Check off',
                () => entries(document),
                (found) => found.length === 0
            );
            assert.deepStrictEqual(none, []);
        });

        test('turning a plugin off and on again brings the Finding of its name and takes it away', async function () {
            // Well over its waits: the two of `open`, 5 s each, and three of 30 s.
            this.timeout(150000);
            const checks = { 'unknown-name': 'warning', 'disabled-plugin-name': 'warning' };
            await settings().update('checks', checks, global);
            const plugins = settings().inspect('enabledPlugins')?.globalValue;
            const document = await open(SKILL, 'a:\n  Skills:\n  - model{m=x} @self\n');
            /** Waits until the entries satisfy `ok`: a load of the Datasets takes seconds. */
            const shown = (what: string, ok: (found: string[]) => boolean) =>
                waitFor(what, () => entries(document), ok, 30000);
            try {
                assert.deepStrictEqual(
                    await shown('no Finding', (found) => found.length === 0),
                    []
                );

                await settings().update(
                    'enabledPlugins',
                    { ...(plugins as object), ModelEngine: false },
                    global
                );
                const disabled = 'the Finding of `model`, its plugin off';
                assert.deepStrictEqual(await shown(disabled, (found) => found.length > 0), [
                    'Warning disabled-plugin-name: `model` is a mechanic of ModelEngine, which is disabled in `MythicScribe.enabledPlugins`.',
                ]);

                await settings().update('enabledPlugins', plugins, global);
                assert.deepStrictEqual(
                    await shown('the Finding to go, its plugin on', (found) => found.length === 0),
                    []
                );
            } finally {
                await settings().update('enabledPlugins', plugins, global);
            }
        });

        test('the quick fix of a Finding writes the line comment, which silences it', async () => {
            const document = await open(MOB, 'a:\n  Mount: NoSuchNode\n  Health: 1\n');
            const [diagnostic] = await waitFor(
                'the Finding of `NoSuchNode`',
                () => vscode.languages.getDiagnostics(document.uri),
                (found) => found.length > 0
            );
            const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
                'vscode.executeCodeActionProvider',
                document.uri,
                diagnostic.range
            );
            const fix = actions.find(({ title }) => title === 'Disable missing-node for this line');
            assert.ok(fix?.edit, 'no quick fix');

            await vscode.workspace.applyEdit(fix.edit);
            assert.strictEqual(
                document.getText(),
                'a:\n  # mythicscribe-disable-next-line missing-node\n  Mount: NoSuchNode\n  Health: 1\n'
            );
            const left = await waitFor(
                'the Finding to go, silenced by the line comment',
                () => entries(document),
                (found) => found.length === 0
            );
            assert.deepStrictEqual(left, []);
        });

        /** The warnings of the text, once the one about `NoSuchNode` is there. */
        async function warningsOf(file: string, text: string): Promise<string[]> {
            const document = await open(file, text);
            return waitFor(
                'the Finding of `NoSuchNode`',
                () => warnings(document),
                (messages) => messages.some((message) => message.includes('NoSuchNode'))
            );
        }

        test('deleting a file takes its warnings away (B10)', async () => {
            const uri = await createFile('mobs/deletedmob.yml', 'a:\n  Mount: NoSuchNode\n');
            const shown = await waitFor(
                'the Finding of the new file',
                async () => warnings(await vscode.workspace.openTextDocument(uri)),
                (messages) => messages.length > 0
            );
            assert.deepStrictEqual(shown, ['Unresolved mob at a -> NoSuchNode']);

            await deleteFile(uri);
            const left = await waitFor(
                'the Findings of the deleted file to go',
                () => vscode.languages.getDiagnostics(uri).map(({ message }) => message),
                (messages) => messages.length === 0
            );
            assert.deepStrictEqual(left, []);
        });

        test('a comment that only looks like a Link gives none (B15)', async () => {
            const found = await warningsOf(
                MOB,
                'a:\n  # @model: x\n  # @iteration: y\n  Mount: NoSuchNode\n'
            );
            assert.deepStrictEqual(
                found.filter((message) => /-> [xy]$/.test(message)),
                []
            );
        });

        test('a drop type or a droptable in `Drops` gives no warning', async () => {
            const known = (found: string[]) =>
                found.filter((message) => /-> (exp|money|MyTable|STONE)$/.test(message));
            const tables = await warningsOf(
                DROPS,
                'MyTable:\n  Drops:\n  - STONE 1\nOther:\n  Drops:\n' +
                    '  - exp 10\n  - MyTable 1\n  - NoSuchNode 1\n'
            );
            assert.deepStrictEqual(known(tables), []);
            const mobs = await warningsOf(
                MOB,
                'a:\n  Drops:\n  - exp 10\n  - money 5\n  - MyTable 1\n  - NoSuchNode 1\n'
            );
            assert.deepStrictEqual(known(mobs), []);
        });

        test('a Built-in reagent gives no warning (B17)', async () => {
            const found = await warningsOf(
                SKILL,
                'a:\n  Skills:\n  - modifyresource{resource=HEALTH}\n  - skill:NoSuchNode\n'
            );
            assert.deepStrictEqual(
                found.filter((message) => message.endsWith('-> HEALTH')),
                []
            );
        });
    });
});
