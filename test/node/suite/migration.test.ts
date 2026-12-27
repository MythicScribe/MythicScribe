import * as assert from 'assert';

import * as vscode from 'vscode';
import * as sinon from 'sinon';

import {
    migrateConfiguration,
    changeCustomDatasetsSource,
    migrateDiagnosticsPolicy,
    runMigrations,
} from '../../../src/common/migration/migration';
import { getLogger } from '../../../src/common/providers/loggerProvider';
import { Check } from '../../../src/core/packageData';
import { waitFor } from '..';

suite('Config Migration', () => {
    let getConfigurationStub: sinon.SinonStub;
    let inspectStub: sinon.SinonStub;
    let updateStub: sinon.SinonStub;

    setup(() => {
        getConfigurationStub = sinon.stub(vscode.workspace, 'getConfiguration').returns({
            inspect: () => ({ key: 'someKey' }),
            get: () => ({}),
            update: () => Promise.resolve(),
            has: function (section): boolean {
                throw new Error('Function not implemented: has(' + section + ')');
            },
        });
        inspectStub = sinon.stub();
        updateStub = sinon.stub();
    });

    teardown(() => {
        sinon.restore();
    });

    suite('migrateConfiguration', () => {
        test('should not proceed if inspected is undefined', async () => {
            inspectStub.returns(undefined);
            getConfigurationStub.returns({ inspect: inspectStub });

            await migrateConfiguration(
                'oldKey',
                'newKey',
                'newProperty',
                vscode.ConfigurationTarget.Global
            );

            assert.strictEqual(updateStub.called, false);
        });

        test('should update global and workspace configurations', async () => {
            const inspected = {
                globalValue: 'globalValue',
                workspaceValue: 'workspaceValue',
            };
            inspectStub.returns(inspected);
            getConfigurationStub.returns({
                inspect: inspectStub,
                get: () => ({}),
                update: updateStub,
            });

            await migrateConfiguration(
                'oldKey',
                'newKey',
                'newProperty',
                vscode.ConfigurationTarget.Global
            );
            await migrateConfiguration(
                'oldKey',
                'newKey',
                'newProperty',
                vscode.ConfigurationTarget.Workspace
            );

            assert.strictEqual(updateStub.callCount, 4);
            assert.strictEqual(
                updateStub.calledWith(
                    'newKey',
                    { newProperty: 'globalValue' },
                    vscode.ConfigurationTarget.Global
                ),
                true
            );
            assert.strictEqual(
                updateStub.calledWith('oldKey', undefined, vscode.ConfigurationTarget.Global),
                true
            );
            assert.strictEqual(
                updateStub.calledWith(
                    'newKey',
                    { newProperty: 'workspaceValue' },
                    vscode.ConfigurationTarget.Workspace
                ),
                true
            );
            assert.strictEqual(
                updateStub.calledWith('oldKey', undefined, vscode.ConfigurationTarget.Workspace),
                true
            );
        });

        test('should handle undefined values correctly', async () => {
            const inspected = {
                globalValue: undefined,
                workspaceValue: 'workspaceValue',
            };
            inspectStub.returns(inspected);
            getConfigurationStub.returns({
                inspect: inspectStub,
                get: () => ({}),
                update: updateStub,
            });

            await migrateConfiguration(
                'oldKey2',
                'newKey2',
                'newProperty2',
                vscode.ConfigurationTarget.Global
            );
            await migrateConfiguration(
                'oldKey2',
                'newKey2',
                'newProperty2',
                vscode.ConfigurationTarget.Workspace
            );

            assert.strictEqual(updateStub.callCount, 2);
            assert.strictEqual(
                updateStub.calledWith(
                    'newKey2',
                    { newProperty2: 'workspaceValue' },
                    vscode.ConfigurationTarget.Workspace
                ),
                true
            );
            assert.strictEqual(
                updateStub.calledWith('oldKey2', undefined, vscode.ConfigurationTarget.Workspace),
                true
            );
        });
    });

    suite('changeCustomDatasetsSource', () => {
        test('should not proceed if inspected is undefined', async () => {
            inspectStub.returns(undefined);
            getConfigurationStub.returns({ inspect: inspectStub });

            await changeCustomDatasetsSource('customDatasets', /old/, 'new');

            assert.strictEqual(updateStub.called, false);
        });

        test('should update global and workspace configurations', async () => {
            const inspected = {
                globalValue: [{ source: 'oldValue' }],
                workspaceValue: [{ source: 'oldValue' }],
            };
            inspectStub.returns(inspected);
            getConfigurationStub.returns({
                inspect: inspectStub,
                get: () => ({}),
                update: updateStub,
            });

            await changeCustomDatasetsSource('customDatasets', /oldValue/, 'newValue');

            assert.strictEqual(updateStub.callCount, 2);
            assert.strictEqual(
                updateStub.calledWith(
                    'customDatasets',
                    [{ source: 'newValue' }],
                    vscode.ConfigurationTarget.Global
                ),
                true
            );
            assert.strictEqual(
                updateStub.calledWith(
                    'customDatasets',
                    [{ source: 'newValue' }],
                    vscode.ConfigurationTarget.Workspace
                ),
                true
            );
        });

        test('should handle undefined values correctly', async () => {
            const inspected = {
                globalValue: undefined,
                workspaceValue: [{ source: 'oldValue' }],
            };
            inspectStub.returns(inspected);
            getConfigurationStub.returns({
                inspect: inspectStub,
                get: () => ({}),
                update: updateStub,
            });

            await changeCustomDatasetsSource('customDatasets', /oldValue/, 'newValue');

            assert.strictEqual(updateStub.callCount, 1);
            assert.strictEqual(
                updateStub.calledWith(
                    'customDatasets',
                    [{ source: 'newValue' }],
                    vscode.ConfigurationTarget.Workspace
                ),
                true
            );
        });

        test('should not update if value is not an array', async () => {
            const inspected = {
                globalValue: 'notAnArray',
                workspaceValue: 'notAnArray',
            };
            inspectStub.returns(inspected);
            getConfigurationStub.returns({
                inspect: inspectStub,
                get: () => ({}),
                update: updateStub,
            });

            await changeCustomDatasetsSource('customDatasets', /oldValue/, 'newValue');

            assert.strictEqual(updateStub.called, false);
        });
    });

    suite('migrateDiagnosticsPolicy', () => {
        const global = vscode.ConfigurationTarget.Global;
        const workspace = vscode.ConfigurationTarget.Workspace;

        /** Settings whose scopes hold the values given, by key. */
        function givenSettings(
            values: Record<string, { globalValue?: unknown; workspaceValue?: unknown }>
        ) {
            getConfigurationStub.returns({
                inspect: (key: string) => ({ key, ...values[key] }),
                get: () => ({}),
                update: updateStub,
            });
        }

        test('enabled turns the three Checks of today to "warning", in each scope, and removes the old setting', async () => {
            givenSettings({
                diagnosticsPolicy: {
                    globalValue: { enabled: true },
                    workspaceValue: { enabled: true },
                },
                checks: { workspaceValue: { 'missing-node': 'error', 'unknown-name': 'warning' } },
            });

            await migrateDiagnosticsPolicy(global);
            await migrateDiagnosticsPolicy(workspace);

            assert.deepStrictEqual(updateStub.args, [
                [
                    'checks',
                    {
                        'duplicate-template': 'warning',
                        'duplicate-entry': 'warning',
                        'missing-node': 'warning',
                    },
                    global,
                ],
                ['diagnosticsPolicy', undefined, global],
                ['diagnosticsPolicy.enabled', undefined, global],
                [
                    'checks',
                    {
                        'duplicate-template': 'warning',
                        'duplicate-entry': 'warning',
                        'missing-node': 'error',
                        'unknown-name': 'warning',
                    },
                    workspace,
                ],
                ['diagnosticsPolicy', undefined, workspace],
                ['diagnosticsPolicy.enabled', undefined, workspace],
            ]);
        });

        test('disabled in a scope turns every Check "off" there, but one that has a level there, and removes the old setting', async () => {
            givenSettings({
                diagnosticsPolicy: {
                    globalValue: { enabled: true },
                    workspaceValue: { enabled: false },
                },
                checks: { workspaceValue: { 'missing-node': 'error' } },
            });

            await migrateDiagnosticsPolicy(global);
            await migrateDiagnosticsPolicy(workspace);

            assert.deepStrictEqual(updateStub.args, [
                [
                    'checks',
                    {
                        'duplicate-template': 'warning',
                        'duplicate-entry': 'warning',
                        'missing-node': 'warning',
                    },
                    global,
                ],
                ['diagnosticsPolicy', undefined, global],
                ['diagnosticsPolicy.enabled', undefined, global],
                [
                    'checks',
                    {
                        'duplicate-template': 'off',
                        'duplicate-entry': 'off',
                        'duplicate-key': 'off',
                        'missing-node': 'error',
                        'name-case': 'off',
                        'unknown-name': 'off',
                        'disabled-plugin-name': 'off',
                        'duplicate-attribute': 'off',
                        'dropped-text': 'off',
                        style: 'off',
                    },
                    workspace,
                ],
                ['diagnosticsPolicy', undefined, workspace],
                ['diagnosticsPolicy.enabled', undefined, workspace],
            ]);
        });

        test('a scope that does not set it is left as it is', async () => {
            givenSettings({ diagnosticsPolicy: { globalValue: { enabled: true } } });

            await migrateDiagnosticsPolicy(workspace);

            assert.strictEqual(updateStub.called, false);
        });

        test('a scope that cannot be written is logged, keeps no other from its migration, and is tried again at the next start', async () => {
            const off = { enabled: false };
            givenSettings({ diagnosticsPolicy: { globalValue: off, workspaceValue: off } });
            const logged = sinon.stub(getLogger(), 'error');
            const refused = new Error('settings.json has unsaved changes');
            updateStub.onFirstCall().rejects(refused);
            const written = () => updateStub.args.map(([key, , scope]) => [key, scope]);

            await runMigrations();

            sinon.assert.calledOnceWithMatch(logged, refused);
            assert.deepStrictEqual(written(), [
                ['checks', global],
                ['checks', workspace],
                ['diagnosticsPolicy', workspace],
                ['diagnosticsPolicy.enabled', workspace],
            ]);

            updateStub.reset();
            givenSettings({ diagnosticsPolicy: { globalValue: off } });
            await runMigrations();

            sinon.assert.calledOnce(logged);
            assert.deepStrictEqual(written(), [
                ['checks', global],
                ['diagnosticsPolicy', global],
                ['diagnosticsPolicy.enabled', global],
            ]);
        });
    });
});

// The real settings of the test host: VS Code refuses to write a key that no extension registers,
// so the test writes it into the user's settings.json as a user would, then runs the migration.
suite('The migration of diagnosticsPolicy in a real settings file', () => {
    const global = vscode.ConfigurationTarget.Global;
    const settings = () => vscode.workspace.getConfiguration('MythicScribe');

    /** Waits until the settings give `diagnosticsPolicy` a value in the user's scope, or not. */
    async function untilPolicyIs(set: boolean): Promise<void> {
        await waitFor(
            `diagnosticsPolicy ${set ? 'to be' : 'to leave'} the user's settings`,
            () => settings().inspect('diagnosticsPolicy')?.globalValue !== undefined,
            (isSet) => isSet === set
        );
    }

    /** The user's settings.json, once it is open: `<user data>/User/settings.json`. */
    function userSettings(): vscode.TextDocument | undefined {
        return vscode.workspace.textDocuments.find(({ uri }) =>
            uri.path.endsWith('/User/settings.json')
        );
    }

    teardown(async () => {
        await settings().update('checks', undefined, global);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    });

    /** Writes the old setting into the user's settings.json, runs the migration, and waits for it to go. */
    async function migrated(old: Record<string, unknown>): Promise<void> {
        await vscode.commands.executeCommand('workbench.action.openSettingsJson');
        // Found by its path, not as the active editor: that can still be another test's document.
        const document = await waitFor(
            'the user settings.json to open',
            userSettings,
            (found) => found !== undefined
        );
        const before = document.getText();
        const parsed = before.trim() === '' ? {} : (JSON.parse(before) as Record<string, unknown>);
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
            document.uri,
            new vscode.Range(0, 0, document.lineCount, 0),
            JSON.stringify({ ...parsed, ...old }, null, 4)
        );
        await vscode.workspace.applyEdit(edit);
        await document.save();
        await untilPolicyIs(true);

        await migrateDiagnosticsPolicy(global);

        await untilPolicyIs(false);
        assert.ok(
            !document.getText().includes('diagnosticsPolicy'),
            'the key is still in settings.json'
        );
    }

    test('removes the key from the user settings.json, and turns the Checks it turned on to "warning"', async function () {
        this.timeout(20000);
        await migrated({ 'MythicScribe.diagnosticsPolicy': { enabled: true } });
        assert.deepStrictEqual(settings().inspect('checks')?.globalValue, {
            'duplicate-template': 'warning',
            'duplicate-entry': 'warning',
            'missing-node': 'warning',
        });
    });

    test('removes the key written with a dot too, so that the next start does not turn the Checks off again', async function () {
        this.timeout(20000);
        await migrated({ 'MythicScribe.diagnosticsPolicy.enabled': false });
        assert.deepStrictEqual(
            settings().inspect('checks')?.globalValue,
            Object.fromEntries(Check.map((check) => [check, 'off']))
        );
    });
});
