import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { setNodesInFiles } from '../../../src/core/datasets/composedEnums';
import { readAndUseDatasets } from '../../../src/core/datasets/datasetLoader';
import {
    initializeMetaKeywords,
    initializePlaceholders,
} from '../../../src/core/datasets/ScribePlaceholder';
import { getNodeFileType } from '../../../src/core/fileType';
import { type NodeFile, NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { nodeDatasetHost } from '../nodeDatasetHost';

const folder = 'file:///w/MythicMobs/';

/** A document of a workspace, with the file type that its path has. */
function file(name: string, text: string): NodeFile {
    const uri = `${folder}${name}`;
    const fileType = getNodeFileType(uri);
    assert.ok(fileType, `${name} has a file type of Nodes`);
    return { uri, fileType, text };
}

// The Links that a placeholder names, on the Datasets that the extension ships, loaded as
// activate() loads them, and a store of plain text whose Nodes the Enums list, as the extension's.
suite('Links in placeholders', () => {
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
    });
    teardown(() => setNodesInFiles(new NodeStore()));

    const read = ({ uri, fileType, text }: NodeFile) => store.replaceDocument(uri, fileType, text);

    /** The Links of a Node, each as `<kinds of Node> <name>`. */
    function links(kind: string, name: string): string[] {
        const node = store.getNode(kind, name);
        assert.ok(node, `a file defines the ${kind} ${name}`);
        return store.linksOf(node).map(({ link }) => `${link.nodeKinds.join('|')} ${link.name}`);
    }

    /** The Findings of a file, each as `<check> <text at its range>: <message>`. */
    function findings(name: string): string[] {
        const { uri, text } = store.documentAt(`${folder}${name}`)!;
        const rows = text.split('\n');
        return store
            .findingsOf(uri)
            .map(
                ({ check, range: { start, end }, message }) =>
                    `${check} ${rows[start.line].substring(start.character, end.character)}: ${message}`
            );
    }

    suite('are the same, whatever the order of the files', () => {
        const naming = () =>
            file(
                'skills/a.yml',
                'X:\n  Skills:\n  - message{m=<caster.stat.ZPOWER> <mythicitem.ZSword.lore>}\n'
            );
        const defining = () => [
            file('stats.yml', 'ZPOWER:\n  Display: x\n'),
            file('items/i.yml', 'ZSword:\n  Id: STONE\n'),
        ];
        const both = ['stat ZPOWER', 'item ZSword'];

        test('read at once, the definitions first', () => {
            store.replaceAll([...defining(), naming()]);
            assert.deepStrictEqual(links('metaskill', 'X'), both);
        });

        test('read at once, the file that names them first', () => {
            store.replaceAll([naming(), ...defining()]);
            assert.deepStrictEqual(links('metaskill', 'X'), both);
        });

        test('read one by one, the definitions first', () => {
            [...defining(), naming()].forEach(read);
            assert.deepStrictEqual(links('metaskill', 'X'), both);
        });

        test('read one by one, the file that names them first', () => {
            [naming(), ...defining()].forEach(read);
            assert.deepStrictEqual(links('metaskill', 'X'), both);
        });
    });

    test('an item names, on the first read, an item further down its own file', () => {
        read(file('items/i.yml', 'A:\n  Display: <mythicitem.B.display>\nB:\n  Display: Sword\n'));
        assert.deepStrictEqual(links('item', 'A'), ['item B']);
        assert.deepStrictEqual(findings('items/i.yml'), []);
    });

    suite('to a name that no file defines', () => {
        const skills = 'skills/a.yml';
        const naming = (placeholder: string) =>
            file(skills, `X:\n  Skills:\n  - message{m=${placeholder}}\n`);

        test('have a `missing-node` Finding on the name alone, until a file defines it, and again once that file is forgotten', () => {
            const stats = file('stats.yml', 'ZPOWER:\n  Display: x\n');
            const missing = ['missing-node ZPOWER: Unresolved stat at X -> ZPOWER'];
            read(naming('<caster.stat.ZPOWER>'));
            assert.deepStrictEqual(findings(skills), missing);

            read(stats);
            assert.deepStrictEqual(findings(skills), []);

            store.forgetDocument(stats.uri);
            assert.deepStrictEqual(findings(skills), missing);
        });

        test('are none for a Built-in name, until a file defines it', () => {
            read(naming('<mythicitem.DIAMOND.lore>'));
            assert.deepStrictEqual(links('metaskill', 'X'), []);
            assert.deepStrictEqual(findings(skills), []);

            read(file('items/i.yml', 'DIAMOND:\n  Id: STONE\n'));
            assert.deepStrictEqual(links('metaskill', 'X'), ['item DIAMOND']);
            assert.deepStrictEqual(findings(skills), []);
        });

        test('the stat `HEALTH`, which MythicMobs registers with no file, has no Finding', () => {
            read(naming('<caster.stat.HEALTH>'));
            assert.deepStrictEqual(findings(skills), []);
        });

        test('have the same Finding with a meta keyword after the name', () => {
            read(naming('<caster.stat.NOPE.round>'));
            assert.deepStrictEqual(findings(skills), [
                'missing-node NOPE: Unresolved stat at X -> NOPE',
            ]);
        });
    });

    suite('where a placeholder has a metaskill after `skill.`', () => {
        const skills = 'skills/a.yml';
        const reading = (placeholder: string) =>
            read(file(skills, `X:\n  Skills:\n  - message{m=${placeholder}}\n`));

        suiteSetup(() => {
            initializePlaceholders({
                'skill.[Metaskill].charges': {
                    aliases: [],
                    description: '',
                    returnType: 'INTEGER',
                },
            });
            initializeMetaKeywords([]);
        });
        suiteTeardown(async function () {
            this.timeout(60000);
            await readAndUseDatasets(nodeDatasetHost(storage));
        });

        for (const placeholder of ['<skill.damage.uppercase>', '<skill.damage.toDouble.round>']) {
            test(`the parameter of ${placeholder} is no metaskill, whether or not one has its name`, () => {
                reading(placeholder);
                assert.deepStrictEqual(links('metaskill', 'X'), []);
                assert.deepStrictEqual(findings(skills), []);

                read(file('skills/b.yml', 'damage:\n  Skills:\n  - message{m=x}\n'));
                assert.deepStrictEqual(links('metaskill', 'X'), []);
            });
        }

        test('a name that the placeholder goes on after is a metaskill', () => {
            reading('<skill.Foo.charges>');
            assert.deepStrictEqual(links('metaskill', 'X'), ['metaskill Foo']);
            assert.deepStrictEqual(findings(skills), [
                'missing-node Foo: Unresolved metaskill at X -> Foo',
            ]);
        });
    });
});
