import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { setNodesInFiles } from '../../../src/core/datasets/composedEnums';
import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import { getNodeFileType } from '../../../src/core/fileType';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';

const folder = 'file:///w/MythicMobs/';

// The Links of the lists in the attributes of mechanic lines, on the Datasets that the extension
// ships, loaded as activate() loads them, and a store of plain text whose Nodes the Enums list, as
// the extension's. `links.test.ts` checks which words of a list are Links.
suite('Links in lists of attributes', () => {
    let storage: string;
    let store: NodeStore;

    suiteSetup(async function () {
        this.timeout(60000);
        storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        await readAndUseDatasets(nodeDatasetHost(storage));
    });
    suiteTeardown(() => {
        setSettings(defaultSettings());
        fs.rmSync(storage, { recursive: true });
    });
    setup(() => {
        store = new NodeStore();
        setNodesInFiles(store);
        read('mobs/a.yml', 'Foo:\n  Type: ZOMBIE\n');
        read('items/a.yml', 'Sword:\n  Id: STONE\n');
        read('droptables/a.yml', 'MyTable:\n  Drops:\n  - Sword 1\n');
    });
    teardown(() => setNodesInFiles(new NodeStore()));

    function read(name: string, text: string): string {
        const uri = `${folder}${name}`;
        const fileType = getNodeFileType(uri);
        assert.ok(fileType, `${name} has a file type of Nodes`);
        store.replaceDocument(uri, fileType, text);
        return uri;
    }

    /** What the rows of a metaskill link to, and its Findings, each as `<check> <text at its range>`. */
    function readSkill(...rows: string[]): { links: string[]; findings: string[] } {
        const lines = ['Caster:', ...rows];
        const uri = read('skills/a.yml', lines.join('\n'));
        const node = store.getNode('metaskill', 'Caster');
        assert.ok(node, 'the metaskill is read');
        return {
            links: store.linksOf(node).map(({ link }) => link.name),
            findings: store
                .findingsOf(uri)
                .map(
                    ({ check, range: { start, end } }) =>
                        `${check} ${lines[start.line].substring(start.character, end.character)}`
                ),
        };
    }

    test('a list of the names of files and of the game links to the Nodes, and has no Finding', () => {
        const mobs = readSkill('  Skills:', '  - rally{types=ZOMBIE,Foo}');
        assert.ok(mobs.links.includes('Foo'));
        assert.deepStrictEqual(mobs.findings, []);

        const nearby = readSkill('  Skills:', '  - heal{a=1} @mobsnearorigin{types=ZOMBIE,Foo}');
        assert.ok(nearby.links.includes('Foo'));
        assert.deepStrictEqual(nearby.findings, []);

        const items = readSkill('  Conditions:', '  - itemType{types=DIAMOND,Sword}');
        assert.ok(items.links.includes('Sword'));
        assert.deepStrictEqual(items.findings, []);

        const drops = readSkill('  Skills:', '  - dropitem{items=MyTable 1,DIAMOND 2}');
        assert.ok(drops.links.includes('MyTable'));
        assert.deepStrictEqual(drops.findings, []);
    });

    test('a misspelled name in a list has one Finding, on that name alone', () => {
        assert.deepStrictEqual(
            readSkill('  Skills:', '  - rally{types=ZOMBIE,Fooo,Foo}').findings,
            ['missing-node Fooo']
        );
        assert.deepStrictEqual(
            readSkill('  Skills:', '  - randomskill{skills=Caster 1,Castre 2}').findings,
            ['missing-node Castre']
        );
    });
});
