import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { findingsOfFolder, loadDatasets, settingsFor } from '../../../scripts/core/checkFolder';
import { drawsFromEveryNodeOf, setNodesInFiles } from '../../../src/core/datasets/composedEnums';
import { getScribeEnumHandler } from '../../../src/core/datasets/ScribeEnum';
import { setLambdaMechanics } from '../../../src/core/datasets/ScribeMechanic';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { checkoutRoot } from '../shippedDatasets';

/** The BOM that some editors write at the start of a file. */
const BOM = '\uFEFF';

suite('pnpm run check-configs', () => {
    let storage: string;
    let packs: string;

    // The Datasets that the extension ships, loaded as the command loads them.
    suiteSetup(async function () {
        this.timeout(60000);
        storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        packs = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-packs-'));
        setSettings(settingsFor(packs));
        await loadDatasets(storage, checkoutRoot(), true);
    });
    suiteTeardown(() => {
        setSettings(defaultSettings());
        setLambdaMechanics(new NodeStore());
        setNodesInFiles(new NodeStore());
        fs.rmSync(storage, { recursive: true });
        fs.rmSync(packs, { recursive: true });
    });

    /**
     * Writes the files of a pack under `folder`, a path in a temp folder, and gives the Findings of
     * the pack, each as `<file>:<line>: <check>`.
     */
    async function findingsOfPack(folder: string, files: Record<string, string>) {
        const root = path.join(packs, folder);
        for (const [file, text] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
            fs.writeFileSync(path.join(root, file), text);
        }
        setSettings(settingsFor(root));
        const { findings } = await findingsOfFolder(root);
        return findings.map(({ file, line, check }) => `${file}:${line}: ${check}`);
    }

    suite('findingsOfFolder', () => {
        test('a Link to the first Node of a file with a BOM gives no Finding', async () => {
            const found = await findingsOfPack('bom/MythicMobs', {
                'Skills/first.yml': `${BOM}FirstSkill:\n  Skills:\n  - delay 1\n`,
                'Skills/caller.yml': [
                    'Caller:',
                    '  Skills:',
                    '  - skill{s=FirstSkill} @self',
                    '  - skill{s=NoSuchSkill} @self',
                    '',
                ].join('\n'),
            });
            assert.deepStrictEqual(found, ['Skills/caller.yml:4: missing-node']);
        });

        test('a missing metaskill in an attribute of a Lambda Mechanic gives one Finding', async () => {
            const metaskills = [...getScribeEnumHandler().enums.keys()].find((name) =>
                drawsFromEveryNodeOf(name, 'metaskill')
            );
            assert.ok(metaskills, 'a shipped Enum holds every metaskill');
            // The scan reads the files in the order of their paths, and a file knows the Lambda
            // Mechanics of those read before it: this one is defined first.
            const found = await findingsOfPack('lambda/MythicMobs', {
                'Skills/a-lambda.yml': [
                    '# @mechanic',
                    `# @param {${metaskills}} run The metaskill to run`,
                    'Runner:',
                    '  Skills:',
                    '  - skill{s=<skill.run>} @self',
                    'Target:',
                    '  Skills:',
                    '  - delay 1',
                    '',
                ].join('\n'),
                'Skills/caller.yml': [
                    'Caller:',
                    '  Skills:',
                    '  - skill:Runner{run=Target} @self',
                    '  - skill:Runner{run=NoSuchSkill} @self',
                    '',
                ].join('\n'),
            });
            assert.deepStrictEqual(found, ['Skills/caller.yml:4: missing-node']);
        });

        test('a pack at Mobs/pack/, with no MythicMobs folder in its path, gives the same Findings as one at MythicMobs/', async () => {
            const pack = {
                'Mobs/knight.yml': 'Knight:\n  Type: ZOMBIE\n  Skills:\n  - skill{s=NoSuchSkill}\n',
                'Skills/strike.yml': 'Strike:\n  Skills:\n  - summon{type=NoSuchMob} @self\n',
            };
            const inMythicMobs = await findingsOfPack('named/MythicMobs', pack);
            assert.deepStrictEqual(inMythicMobs, [
                'Mobs/knight.yml:4: missing-node',
                'Skills/strike.yml:3: missing-node',
            ]);
            assert.deepStrictEqual(await findingsOfPack('unnamed/Mobs/pack', pack), inMythicMobs);
        });
    });
});
