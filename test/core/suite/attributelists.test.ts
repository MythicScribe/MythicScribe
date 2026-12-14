import * as assert from 'assert';

import { nodeFile, useShippedNodeStore } from '../shippedNodeStore';

// The Links of the lists in the attributes of mechanic lines, on the Datasets that the extension
// ships. `links.test.ts` checks which words of a list are Links.
suite('Links in lists of attributes', () => {
    const { read, links, findings } = useShippedNodeStore();

    setup(() => {
        read(nodeFile('mobs/a.yml', 'Foo:\n  Type: ZOMBIE\n'));
        read(nodeFile('items/a.yml', 'Sword:\n  Id: STONE\n'));
        read(nodeFile('droptables/a.yml', 'MyTable:\n  Drops:\n  - Sword 1\n'));
    });

    /** What the rows of a metaskill link to, and its Findings. */
    function readSkill(...rows: string[]): { links: string[]; findings: string[] } {
        read(nodeFile('skills/a.yml', ['Caster:', ...rows].join('\n')));
        return { links: links('metaskill', 'Caster'), findings: findings('skills/a.yml') };
    }

    test('a list of the names of files and of the game links to the Nodes, and has no Finding', () => {
        const mobs = readSkill('  Skills:', '  - rally{types=ZOMBIE,Foo}');
        assert.ok(mobs.links.includes('mob Foo'));
        assert.deepStrictEqual(mobs.findings, []);

        const nearby = readSkill('  Skills:', '  - heal{a=1} @mobsnearorigin{types=ZOMBIE,Foo}');
        assert.ok(nearby.links.includes('mob Foo'));
        assert.deepStrictEqual(nearby.findings, []);

        const items = readSkill('  Conditions:', '  - itemType{types=DIAMOND,Sword}');
        assert.ok(items.links.includes('item Sword'));
        assert.deepStrictEqual(items.findings, []);

        const drops = readSkill('  Skills:', '  - dropitem{items=MyTable 1,DIAMOND 2}');
        assert.ok(drops.links.includes('item|droptable MyTable'));
        assert.deepStrictEqual(drops.findings, []);
    });

    test('a misspelled name in a list has one Finding, on that name alone', () => {
        assert.deepStrictEqual(
            readSkill('  Skills:', '  - rally{types=ZOMBIE,Fooo,Foo}').findings,
            ['missing-node Fooo: Unresolved mob at Caster -> Fooo']
        );
        assert.deepStrictEqual(
            readSkill('  Skills:', '  - randomskill{skills=Caster 1,Castre 2}').findings,
            ['missing-node Castre: Unresolved metaskill at Caster -> Castre']
        );
    });
});
