import * as assert from 'assert';

import * as vscode from 'vscode';
import * as sinon from 'sinon';

import { checkExtensionVersion } from '../../../src/MythicScribe';

suite('The update message', () => {
    let shown: sinon.SinonStub;

    setup(() => {
        shown = sinon.stub(vscode.window, 'showInformationMessage').resolves(undefined);
    });
    teardown(() => sinon.restore());

    /** Starts the extension at `installed`, when the version it saved last is `saved`. */
    const start = (saved: string, installed: string) => {
        const kept = new Map([['extensionVersion', saved]]);
        const context = {
            extension: { packageJSON: { version: installed } },
            globalState: {
                get: (key: string) => kept.get(key),
                update: (key: string, value: string) => Promise.resolve(void kept.set(key, value)),
            },
        } as unknown as vscode.ExtensionContext;
        const changed = checkExtensionVersion(context);
        return { changed, saved: kept.get('extensionVersion') };
    };

    for (const [from, to, build] of [
        ['1.8.0', '1.8.1050', 'a Nightly'],
        ['1.8.1050', '1.9.0-dev.1050+sha.88d6a6f', 'a Dev build'],
    ]) {
        test(`does not show for ${build}, whose version is saved and counts as a change`, () => {
            assert.deepStrictEqual(start(from, to), { changed: true, saved: to });
            sinon.assert.notCalled(shown);
        });
    }

    for (const [from, to, build] of [
        ['1.7.8', '1.8.0', 'another Release'],
        ['1.8.1050', '1.9.0', 'a Nightly'],
    ]) {
        test(`shows for a Release that comes after ${build}`, () => {
            assert.deepStrictEqual(start(from, to), { changed: true, saved: to });
            sinon.assert.calledOnceWithMatch(shown, `Updated MythicScribe to version ${to}`);
        });
    }

    test('does not show when the version is the one saved', () => {
        assert.deepStrictEqual(start('1.8.0', '1.8.0'), { changed: false, saved: '1.8.0' });
        sinon.assert.notCalled(shown);
    });
});
