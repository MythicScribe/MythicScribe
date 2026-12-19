import * as assert from 'assert';

import { type BuiltInDatasets } from '../../../src/core/datasets/publishedDatasets';
import { shippedDatasets } from '../shippedDatasets';
import { nodeFile, useShippedNodeStore } from '../shippedNodeStore';
import { useDatasets } from '../useDatasets';

// The Links that a placeholder names, on the Datasets that the extension ships.
suite('Links in placeholders', () => {
    const nodes = useShippedNodeStore();
    const { read, links, findings } = nodes;

    suite('are the same, whatever the order of the files', () => {
        const naming = () =>
            nodeFile(
                'skills/a.yml',
                'X:\n  Skills:\n  - message{m=<caster.stat.ZPOWER> <mythicitem.ZSword.lore>}\n'
            );
        const defining = () => [
            nodeFile('stats.yml', 'ZPOWER:\n  Display: x\n'),
            nodeFile('items/i.yml', 'ZSword:\n  Id: STONE\n'),
        ];
        const both = ['stat ZPOWER', 'item ZSword'];

        test('read at once, the definitions first', () => {
            nodes.store.replaceAll([...defining(), naming()]);
            assert.deepStrictEqual(links('metaskill', 'X'), both);
        });

        test('read at once, the file that names them first', () => {
            nodes.store.replaceAll([naming(), ...defining()]);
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
        read(
            nodeFile('items/i.yml', 'A:\n  Display: <mythicitem.B.display>\nB:\n  Display: Sword\n')
        );
        assert.deepStrictEqual(links('item', 'A'), ['item B']);
        assert.deepStrictEqual(findings('items/i.yml'), []);
    });

    suite('to a name that no file defines', () => {
        const skills = 'skills/a.yml';
        const naming = (placeholder: string) =>
            nodeFile(skills, `X:\n  Skills:\n  - message{m=${placeholder}}\n`);

        test('have a `missing-node` Finding on the name alone, until a file defines it, and again once that file is forgotten', () => {
            const stats = nodeFile('stats.yml', 'ZPOWER:\n  Display: x\n');
            const missing = ['missing-node ZPOWER: Unresolved stat at X -> ZPOWER'];
            read(naming('<caster.stat.ZPOWER>'));
            assert.deepStrictEqual(findings(skills), missing);

            read(stats);
            assert.deepStrictEqual(findings(skills), []);

            nodes.store.forgetDocument(stats.uri);
            assert.deepStrictEqual(findings(skills), missing);
        });

        test('are none for a Built-in name, until a file defines it', () => {
            read(naming('<mythicitem.DIAMOND.lore>'));
            assert.deepStrictEqual(links('metaskill', 'X'), []);
            assert.deepStrictEqual(findings(skills), []);

            read(nodeFile('items/i.yml', 'DIAMOND:\n  Id: STONE\n'));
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
            read(nodeFile(skills, `X:\n  Skills:\n  - message{m=${placeholder}}\n`));

        // The shipped Datasets, with this placeholder alone, and no Meta keyword.
        suiteSetup(() =>
            useDatasets(
                {
                    placeholders: {
                        MythicMobs: {
                            'skill.[Metaskill].charges': {
                                aliases: [],
                                description: '',
                                returnType: 'INTEGER',
                            },
                        },
                    },
                },
                {
                    shipped: (Object.keys(shippedDatasets()) as (keyof BuiltInDatasets)[]).filter(
                        (section) => section !== 'placeholders' && section !== 'metaKeywords'
                    ),
                }
            )
        );
        suiteTeardown(() => nodes.loadDatasets());

        for (const placeholder of ['<skill.damage.uppercase>', '<skill.damage.toDouble.round>']) {
            test(`the parameter of ${placeholder} is no metaskill, whether or not one has its name`, () => {
                reading(placeholder);
                assert.deepStrictEqual(links('metaskill', 'X'), []);
                assert.deepStrictEqual(findings(skills), []);

                read(nodeFile('skills/b.yml', 'damage:\n  Skills:\n  - message{m=x}\n'));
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
