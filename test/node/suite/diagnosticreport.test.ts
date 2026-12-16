import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import type { ShownFinding } from '../../../src/core/checks';
import type { FindingsReport } from '../../../src/core/mythicnodes/nodeStore';
import { reportFindingsTo } from '../../../src/common/providers/diagnosticProvider';

const uri = 'file:///pack/Mobs/mobs.yml';
const vsUri = vscode.Uri.parse(uri);

const finding: ShownFinding = {
    check: 'missing-node',
    level: 'warning',
    range: { start: { line: 1, character: 4 }, end: { line: 1, character: 12 } },
    message: 'No Mob is named Zombie',
};

suite('The Findings in the Problems panel', () => {
    let collection: vscode.DiagnosticCollection;
    let set: sinon.SinonSpy;
    let remove: sinon.SinonSpy;
    let report: FindingsReport;

    setup(() => {
        collection = vscode.languages.createDiagnosticCollection('mythicscribe-test');
        set = sinon.spy(collection, 'set');
        remove = sinon.spy(collection, 'delete');
        report = reportFindingsTo(collection);
    });

    teardown(() => {
        sinon.restore();
        collection.dispose();
    });

    test('no Findings for a document that shows none send nothing to the panel', () => {
        report.report(uri, []);

        assert.strictEqual(set.callCount, 0, 'set was called');
        assert.strictEqual(remove.callCount, 0, 'delete was called');
    });

    test('a Finding shows in the panel', () => {
        report.report(uri, [finding]);

        assert.strictEqual(set.callCount, 1);
        assert.strictEqual(collection.get(vsUri)?.length, 1);
    });

    test('no Findings after a Finding take the document out of the panel', () => {
        report.report(uri, [finding]);
        report.report(uri, []);

        assert.strictEqual(collection.has(vsUri), false);
    });

    test('no Findings again send nothing more to the panel', () => {
        report.report(uri, [finding]);
        report.report(uri, []);
        set.resetHistory();
        remove.resetHistory();

        report.report(uri, []);

        assert.strictEqual(set.callCount, 0, 'set was called');
        assert.strictEqual(remove.callCount, 0, 'delete was called');
    });
});
