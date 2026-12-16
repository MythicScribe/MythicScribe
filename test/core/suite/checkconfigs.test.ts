import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
    type FileFinding,
    findingsOfFolder,
    formatFinding,
    loadDatasets,
    settingsFor,
} from '../../../scripts/core/checkFolder';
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

    suite('formatFinding', () => {
        const finding: FileFinding = {
            file: 'skills/strike.yml',
            line: 12,
            column: 7,
            endLine: 13,
            check: 'missing-node',
            message: 'Unresolved metaskill at Typo -> Strik',
        };

        test('a text line is file:line:column: message [check], with the file in the folder', () => {
            assert.strictEqual(
                formatFinding(finding, 'text', 'test/fixtures/mythicmobs'),
                'skills/strike.yml:12:7: Unresolved metaskill at Typo -> Strik [missing-node]'
            );
        });

        test("a github line is a warning command, with the folder's path in the file", () => {
            assert.strictEqual(
                formatFinding(finding, 'github', 'test/fixtures/mythicmobs/'),
                '::warning file=test/fixtures/mythicmobs/skills/strike.yml,line=12,endLine=13,col=7,' +
                    'title=missing-node::Unresolved metaskill at Typo -> Strik'
            );
        });

        test('a github line escapes %, line breaks, and : and , in the properties', () => {
            const odd = { ...finding, file: '100%/a,b.yml', message: '100% here:\r\nthen, there' };
            assert.strictEqual(
                formatFinding(odd, 'github', 'C:\\packs'),
                '::warning file=C%3A/packs/100%25/a%2Cb.yml,line=12,endLine=13,col=7,' +
                    'title=missing-node::100%25 here:%0D%0Athen, there'
            );
        });
    });
});
