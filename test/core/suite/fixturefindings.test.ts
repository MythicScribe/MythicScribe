import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { findingsOfFolder, loadDatasets, settingsFor } from '../../../scripts/core/checkFolder';
import { setNodesInFiles } from '../../../src/core/datasets/composedEnums';
import { setLambdaMechanics } from '../../../src/core/datasets/ScribeMechanic';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { checkoutRoot } from '../shippedDatasets';

const checkout = checkoutRoot();
const root = path.join(checkout, 'test/fixtures/mythicmobs');
const saved = path.join(checkout, 'test/fixtures/mythicmobs-findings.txt');

suite(
    'The Findings of the fixture folder. To change the saved list on purpose, run ' +
        '`UPDATE_FIXTURE_FINDINGS=1 pnpm run test:core`: it writes test/fixtures/mythicmobs-findings.txt',
    () => {
        let storage: string;

        // The data the extension ships with, loaded as `pnpm run check-configs` loads it, with
        // every Check at `"warning"`.
        suiteSetup(async function () {
            this.timeout(60000);
            storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
            setSettings(settingsFor(root));
            await loadDatasets(storage, checkout, true);
        });
        // The core's suites share one process: the next ones get stores of their own.
        suiteTeardown(() => {
            setSettings(defaultSettings());
            setLambdaMechanics(new NodeStore());
            setNodesInFiles(new NodeStore());
            fs.rmSync(storage, { recursive: true });
        });

        test('are the saved ones', async () => {
            const { findings } = await findingsOfFolder(root);
            const found =
                findings
                    .map(
                        ({ file, line, check, message }) => `${file}:${line}: ${check}: ${message}`
                    )
                    .join('\n') + '\n';
            if (process.env.UPDATE_FIXTURE_FINDINGS) {
                fs.writeFileSync(saved, found);
            }
            assert.strictEqual(found, fs.readFileSync(saved, 'utf8').replace(/\r\n/g, '\n'));
        });
    }
);
