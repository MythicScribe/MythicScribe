import * as assert from 'assert';

import * as vscode from 'vscode';
import * as sinon from 'sinon';

import { openExternalTool } from '../../../src/common/externalTools/openExternalTool';
import { getLogger } from '../../../src/core/log';
import { type ExternalTool } from '../../../src/core/datasets/types/generated';
import { useDatasets } from '../../core/useDatasets';
import { useShippedDatasets } from '../editorProviders';

suite('Open External Tool', () => {
    teardown(() => sinon.restore());
    suiteTeardown(() => useShippedDatasets());

    /** Puts in use a set with these External tools alone. */
    const useTools = (externalTools: ExternalTool[]) => useDatasets({ externalTools });

    const tool = (name: string): ExternalTool => ({
        name,
        author: `${name}'s author`,
        url: `https://${name}.example/page`,
        description: `What ${name} does`,
    });

    test('lists each External tool loaded with its name, author and description, and opens the one picked, tagged as from the command', async () => {
        useTools([tool('first'), tool('second')]);
        const pick = (sinon.stub(vscode.window, 'showQuickPick') as sinon.SinonStub).callsFake(
            (items: readonly vscode.QuickPickItem[]) => Promise.resolve(items[1])
        );
        const opened = sinon.stub(vscode.env, 'openExternal').resolves(true);

        await openExternalTool();

        const items = pick.firstCall.args[0] as vscode.QuickPickItem[];
        assert.deepStrictEqual(
            items.map(({ label, description, detail }) => [label, description, detail]),
            [
                ['first', "by first's author", 'What first does'],
                ['second', "by second's author", 'What second does'],
            ]
        );
        const url = new URL(String(opened.firstCall.args[0]));
        assert.strictEqual(url.origin + url.pathname, 'https://second.example/page');
        assert.strictEqual(url.searchParams.get('utm_campaign'), 'tools');
        assert.strictEqual(url.searchParams.get('utm_content'), 'command');
    });

    test('opens nothing when no External tool is picked', async () => {
        useTools([tool('first')]);
        sinon.stub(vscode.window, 'showQuickPick').resolves(undefined);
        const opened = sinon.stub(vscode.env, 'openExternal').resolves(true);

        await openExternalTool();

        sinon.assert.notCalled(opened);
    });

    test('with no External tool loaded, says so and shows no list', async () => {
        useTools([]);
        const pick = sinon.stub(vscode.window, 'showQuickPick');
        const said = sinon.stub(getLogger(), 'info');

        await openExternalTool();

        sinon.assert.notCalled(pick);
        sinon.assert.calledOnce(said);
    });
});
