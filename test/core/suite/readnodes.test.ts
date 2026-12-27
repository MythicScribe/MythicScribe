import * as assert from 'assert';

import * as sinon from 'sinon';
import type { Range } from 'vscode-languageserver-types';

import packageJson from '../../../package.json';
import type { AbstractScribeEnum } from '../../../src/core/datasets/ScribeEnum';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { lambdaMechanicOf, readNodes } from '../../../src/core/mythicnodes/readNodes';
import { mobType, nodeFileType } from '../nodeFileType';
import { assertQuick, blankRows } from '../quick';
import { type Datasets } from '../../../src/core/datasets/publishedDatasets';
import { shippedComposedEnums, shippedDatasets } from '../shippedDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { useDatasets } from '../useDatasets';

const description = '';

const uri = 'untitled:read.yml';

/** The places of a range, as `<line>:<character>`. */
function at(range: Range): string {
    return `${range.start.line}:${range.start.character}`;
}

/** The start and end of a range, as `<line>:<character>-<line>:<character>`. */
function span(range: Range): string {
    return `${at(range)}-${range.end.line}:${range.end.character}`;
}

/**
 * Puts in use the shipped File types and Object types, and the shipped Composed Enums, with these
 * Datasets: a name is a kind of Node, an Object type with a registry for its Mechanics, and an Enum
 * draws from Nodes, while the Datasets in use say so.
 */
function useReadingDatasets(datasets: Datasets = {}): void {
    useDatasets(
        { ...datasets, enums: { ...shippedComposedEnums(), ...datasets.enums } },
        { shipped: ['fileTypes', 'objectTypes'] }
    );
}

// The reader takes plain text: no document, no editor, no scan of the workspace.
suite('Reading Nodes', () => {
    suiteSetup(() => useReadingDatasets());
    suiteTeardown(() => useDatasets());

    test("a file's text gives its Nodes, counted from the start of the file", () => {
        const text = '# A mob\nZed:\n  Health: 1\n\nRider:\n  Mount: Zed\n';
        const { nodes } = readNodes(text, mobType, uri, new NodeStore());

        assert.deepStrictEqual(
            nodes.map(({ name }) => `${name.text} ${at(name.range)}`),
            ['Zed 1:0', 'Rider 4:0']
        );
        assert.strictEqual(nodes[0].description.text, ' A mob\n');
        assert.strictEqual(nodes[0].type, 'mob');
        assert.strictEqual(nodes[0].uri, uri);
    });

    test('a Node whose key is in quotes has its name, description and Links', () => {
        const text = '# A\nA:\n  Mount: B\n# Zed\n"Zed":\n  Mount: C\n';
        const [a, zed] = readNodes(text, mobType, uri, new NodeStore()).nodes;

        assert.deepStrictEqual([a.description.text, zed.description.text], [' A\n', ' Zed\n']);
        assert.strictEqual(`${zed.name.text} ${span(zed.name.range)}`, 'Zed 4:1-4:4');
        assert.deepStrictEqual([a.range, zed.range].map(span), ['0:0-2:10', '3:0-6:0']);
        assert.deepStrictEqual(
            [a, zed].map(({ links }) => links.map(({ link }) => link.name)),
            [['B'], ['C']]
        );
    });

    // The quick fix of a Finding on a top-level key writes one between the description and the key.
    test('a line comment above a Node is no part of its description', () => {
        const text = [
            '# @mechanic',
            '# @param {String} amount - The amount',
            '# mythicscribe-disable-next-line duplicate-key',
            'Foo:',
            '  Skills: []',
            '',
        ].join('\n');
        const [foo] = readNodes(text, nodeFileType('metaskill'), uri, new NodeStore()).nodes;

        assert.strictEqual(
            foo.description.text,
            ' @mechanic\n @param {String} amount - The amount\n'
        );
        assert.deepStrictEqual(
            lambdaMechanicOf(foo)?.attributes.map(({ description }) => description),
            ['The amount']
        );
        assert.strictEqual(at(foo.range), '0:0');
    });

    /** The description and the default value of the parameter that this comment row documents. */
    function parameterOf(row: string) {
        const text = `# @mechanic\n# ${row}\nFoo:\n  Skills: []\n`;
        const [foo] = readNodes(text, nodeFileType('metaskill'), uri, new NodeStore()).nodes;
        const [attribute] = lambdaMechanicOf(foo)?.attributes ?? [];
        return [attribute.description, attribute.default_value];
    }

    test('the dash between the name and the description of a `@param` is no part of either', () => {
        assert.deepStrictEqual(
            [
                '@param {String} amount - The amount',
                '@param {String} [amount=-1] - The amount',
                '@param {String} amount -',
            ].map(parameterOf),
            [
                ['The amount', ''],
                ['The amount', '-1'],
                ['', ''],
            ]
        );
    });

    test('a `@param` description keeps a dash that is part of its text', () => {
        assert.deepStrictEqual(
            [
                '@param {String} amount -1 means none',
                '@param {String} amount The amount - or none',
                '@param {String} amount - - The amount',
            ].map((row) => parameterOf(row)[0]),
            ['-1 means none', 'The amount - or none', '- The amount']
        );
    });

    test('each Node has its Links, with their places in the file', () => {
        const text = 'Zed:\n  Health: 1\nRider:\n  Mount: Zed\n  Template: Zed\n';
        const [zed, rider] = readNodes(text, mobType, uri, new NodeStore()).nodes;

        assert.deepStrictEqual(zed.links, []);
        assert.deepStrictEqual(
            rider.links.map(({ link, range }) => `${link.kind} ${link.name} ${at(range)}`),
            ['option Zed 3:9']
        );
        assert.deepStrictEqual(rider.templates.get('Zed')?.map(at), ['4:12']);
    });

    test('a Link in a comment above a later Node is on its own line (B8)', () => {
        const text = 'A:\n  Health: 1\n# @mob: Zed\nB:\n  Health: 1\n';
        const [a, b] = readNodes(text, mobType, uri, new NodeStore()).nodes;

        assert.deepStrictEqual(a.links, []);
        assert.deepStrictEqual(
            b.links.map(
                ({ link, range }) => `${link.nodeKinds.join('|')} ${link.name} ${at(range)}`
            ),
            ['mob Zed 2:8']
        );
    });

    test('a metaskill call in a list that follows an inline comment is a Link', () => {
        const text = [
            'Foo:',
            '  Skills:',
            '  - randomskill{skills= # choose a skill',
            '      [ - skill:Real ]',
            '    }',
            '',
        ].join('\n');
        const [foo] = readNodes(text, nodeFileType('metaskill'), uri, new NodeStore()).nodes;

        assert.deepStrictEqual(
            foo.links.map(({ link, range }) => `${link.kind} ${link.name} ${at(range)}`),
            ['skill Real 3:16']
        );
    });

    // The Reader asks the Nodes in use for the Lambda Mechanic of each Mechanic name it reads.
    test("a read goes over the file's Mechanic lines once, as its FileText does", () => {
        const text = 'Foo:\n  Skills:\n  - skill:Bar{when=Zed} @self\n  - message{m=a,b}\n';
        const type = nodeFileType('metaskill');
        const store = new NodeStore();
        const asked = sinon.spy(store, 'lambdaMechanic');
        fileTextOf(text, type, store);
        const once = asked.args.map(([name]) => name);
        asked.resetHistory();

        readNodes(text, type, uri, store);

        assert.ok(once.includes('skill:bar'));
        assert.deepStrictEqual(
            asked.args.map(([name]) => name),
            once
        );
    });

    test('a template named twice is a finding on its own line, in any Node (B9)', () => {
        const stat = nodeFileType('stat', {
            ParentStats: { type: 'list', of: 'stat', template: true, description },
        });
        const text = 'A:\n  Type: STATIC\nB:\n  ParentStats:\n  - P\n  - P\n';
        const { findings } = readNodes(text, stat, uri, new NodeStore());

        assert.deepStrictEqual(
            findings.map(({ message, range }) => `${message} ${at(range)}`),
            ['Duplicate template P found in stat B 5:4']
        );
    });

    test('a template named twice keeps both places', () => {
        const [a] = readNodes('A:\n  Template: P, Q, P\n', mobType, uri, new NodeStore()).nodes;

        assert.deepStrictEqual(
            [...a.templates].map(([name, ranges]) => [name, ranges.map(at)]),
            [
                ['P', ['1:12', '1:18']],
                ['Q', ['1:15']],
            ]
        );
    });

    test('an Option whose Schema says `unique` gives a finding for a name it repeats', () => {
        const mob = nodeFileType('mob', {
            Guards: { type: 'list', of: 'mob', unique: true, description },
            Allies: { type: 'list', of: 'mob', description },
        });
        const text = 'A:\n  Guards:\n  - Zed\n  - Zed\n  Allies:\n  - Zed\n  - Zed\n';
        const { findings } = readNodes(text, mob, uri, new NodeStore());

        assert.deepStrictEqual(
            findings.map(({ check, message, range }) => `${check} ${message} ${at(range)}`),
            ['duplicate-entry Duplicate mob Zed found in Guards of mob A 3:4']
        );
    });

    test('a key that its section has already is a finding on the key, and names the section', () => {
        const text =
            'A:\n  Options:\n    X: 1\n    X: 2\n  Options:\n    Y: 1\nB:\n  Options:\n    X: 1\nA:\n  Health: 1\n';
        const { findings } = readNodes(text, mobType, uri, new NodeStore());

        assert.deepStrictEqual(
            findings.map(({ check, message, range }) => `${check} ${message} ${span(range)}`),
            [
                'duplicate-key Duplicate key X found in Options 3:4-3:5',
                'duplicate-key Duplicate key Options found in A 4:2-4:9',
                'duplicate-key Duplicate mob A found in this file 9:0-9:1',
            ]
        );
    });

    suite('A key with a namespace', () => {
        const read = (text: string) =>
            readNodes(text, nodeFileType('enchantment'), uri, new NodeStore());

        test('the Node has the name after it, and its body starts after the whole key', () => {
            const text =
                '# About\nminecraft:binding_curse:\n  Display: x\n"mythicenchantspets:swift_hooves":\n  Display: y\n';
            const { nodes } = read(text);

            assert.deepStrictEqual(
                nodes.map(({ name, range, description }) => [
                    name.text,
                    span(name.range),
                    at(range),
                    description.text,
                ]),
                [
                    ['binding_curse', '1:10-1:23', '0:0', ' About\n'],
                    ['swift_hooves', '3:20-3:32', '3:0', ''],
                ]
            );
        });

        test('two namespaces with one name are no repeated key, and one of them twice is', () => {
            const repeated = (text: string) => read(text).findings.map(({ check }) => check);

            assert.deepStrictEqual(
                repeated('mythicenchants:foo:\n  A: 1\nminecraft:foo:\n  A: 1\n'),
                []
            );
            assert.deepStrictEqual(repeated('minecraft:foo:\n  A: 1\nminecraft:foo:\n  A: 1\n'), [
                'duplicate-key',
            ]);
        });
    });

    suite('Stats, as the Bundled copy writes their Schema', () => {
        const stat = () => nodeFileType('stat', shippedDatasets().schemas.stat);

        test('`ParentStats` is no template: a plain Link to each stat', () => {
            const text = 'A:\n  ParentStats:\n  - P\n  - Q\n';
            const [a] = readNodes(text, stat(), uri, new NodeStore()).nodes;

            assert.deepStrictEqual(a.templates, new Map());
            assert.deepStrictEqual(
                a.links.map(
                    ({ link, range }) =>
                        `${link.kind} ${link.nodeKinds.join('|')} ${link.name} ${at(range)}`
                ),
                ['option stat P 2:4', 'option stat Q 3:4']
            );
        });

        test('a stat named twice in `ParentStats` is a duplicate entry', () => {
            const text = 'A:\n  ParentStats:\n  - P\n  - P\n';
            const { findings } = readNodes(text, stat(), uri, new NodeStore());

            assert.deepStrictEqual(
                findings.map(({ check, message, range }) => `${check} ${message} ${at(range)}`),
                ['duplicate-entry Duplicate stat P found in ParentStats of stat A 3:4']
            );
        });

        test('two `TriggerStats` lines of one stat are a duplicate entry, whatever their FormulaKey', () => {
            const text = 'A:\n  TriggerStats:\n  - P x\n  - Q x\n  - P y\n';
            const { findings } = readNodes(text, stat(), uri, new NodeStore());

            assert.deepStrictEqual(
                findings.map(({ check, message, range }) => `${check} ${message} ${at(range)}`),
                ['duplicate-entry Duplicate stat P found in TriggerStats of stat A 4:4']
            );
        });
    });

    test('a type of a random spawn named twice is a finding on its own line', () => {
        const spawn = nodeFileType('randomspawn', {
            Types: { type: 'list', of: 'mob', unique: true, description },
        });
        const text = 'A:\n  Chance: 1\nB:\n  Types:\n  - Zed\n  - Zed\n';
        const { findings } = readNodes(text, spawn, uri, new NodeStore());

        assert.deepStrictEqual(
            findings.map(({ message, range }) => `${message} ${at(range)}`),
            ['Duplicate mob Zed found in Types of randomspawn B 5:4']
        );
    });

    test('a file can turn the reading off', () => {
        const text = '# mythicscribe-disable file-parsing\nZed:\n  Health: 1\n';
        assert.deepStrictEqual(readNodes(text, mobType, uri, new NodeStore()).nodes, []);
    });

    test('a comment in a body is not read', () => {
        const text = 'Zed:\n  Variables:\n    a: 1\n    # b: 2\n    c: 3 # d: 4\n';
        const [zed] = readNodes(text, mobType, uri, new NodeStore()).nodes;
        assert.deepStrictEqual([...(zed.metadata.get('variables') as Set<string>)], ['a', 'c']);
    });

    test('the variables of a mob are the keys right under its `Variables`', () => {
        const text = [
            'Zed:',
            '  Type: ZOMBIE',
            '  Variables:',
            '    health: 20',
            '',
            '    max-health: 40',
            '    speed_bonus:   2',
            '    # note: 1',
            '    Phase: 1 # comment: x',
            '    list:',
            '    - a: 1',
            '  Skills:',
            '  - delay 1',
        ].join('\n');
        const [zed] = readNodes(text, mobType, uri, new NodeStore()).nodes;
        assert.deepStrictEqual(
            [...(zed.metadata.get('variables') as Set<string>)],
            ['health', 'max-health', 'speed_bonus', 'Phase', 'list']
        );
    });

    test('a `Variables` of 50,000 blank rows is read at once', () => {
        const text = `Zed:\n  Variables:${blankRows}  Health: 1\n`;
        assertQuick(() => readNodes(text, mobType, uri, new NodeStore()));
    });

    suite('Marks', () => {
        const skill = nodeFileType('metaskill', { Skills: { type: 'list', description } });

        test('a delay marks its line with the time so far', () => {
            const text = 'A:\n  Skills:\n  - delay 1\nB:\n  Skills:\n  - delay 20\n  - delay 5\n';
            const { marks } = readNodes(text, skill, uri, new NodeStore());

            assert.deepStrictEqual(
                marks.map(({ kind, range, after }) => `${kind} ${at(range)} ${after}`),
                [
                    'delayTracking 2:2 ⟶ 1 ticks',
                    'delayTracking 5:2 ⟶ 20 ticks',
                    'delayTracking 6:2 ⟶ 25 ticks',
                ]
            );
        });

        test('each delay of a metaskill, in and out of an inline metaskill', () => {
            const text = [
                'Combo:',
                '  Cooldown: 5',
                '  Skills:',
                '  - delay 10',
                '  - skill{s=[',
                '    - delay 5',
                '    - message{m=hi}',
                '    - delay 0',
                '    ]} @self',
                '  - delay 20',
                '',
                '  - delay x',
                '  - delay 0',
                '',
                '  OnCooldownSkill: Other',
                'Other:',
                '  Skills:',
                '  - delay 3',
            ].join('\n');
            const { marks } = readNodes(text, skill, uri, new NodeStore());

            assert.deepStrictEqual(
                marks.map(({ kind, range, after }) => `${kind} ${span(range)} ${after}`),
                [
                    'delayTracking 3:2-3:12 ⟶ 10 ticks',
                    'delayTracking 5:4-5:13 ⟶ 15 ticks',
                    'delayTracking 7:4-7:13 ⟶ 15 ticks and 1 intraticks',
                    'delayTracking 9:2-9:12 ⟶ 30 ticks',
                    'delayTracking 11:2-11:11 ⟶ 30+x ticks',
                    'delayTracking 12:2-12:11 ⟶ 30+x ticks and 1 intraticks',
                    'delayTracking 17:2-17:11 ⟶ 3 ticks',
                ]
            );
        });

        test('a delay with no blank after its dash is one in an inline metaskill alone', () => {
            const text = [
                'Combo:',
                '  Skills:',
                '  - delay 10',
                '  - skill{s=[-delay 5 - message{m=a-delay 7}',
                '    -delay 20',
                '    <#> -delay 30',
                '    ]} @self',
                '  -delay 40',
            ].join('\n');
            const ofLines = nodeFileType('metaskill', {
                Skills: { type: 'list', lines: 'mechanic', description },
            });
            const { marks } = readNodes(text, ofLines, uri, new NodeStore());

            assert.deepStrictEqual(
                marks.map(({ range, after }) => `${span(range)} ${after}`),
                ['2:2-2:12 ⟶ 10 ticks', '3:13-3:21 ⟶ 15 ticks', '4:4-4:13 ⟶ 35 ticks']
            );
        });

        test('a delay after 50,000 blank rows is read at once', () => {
            const text = `A:\n  Skills:${blankRows}  - delay 1\n`;
            assertQuick(() => readNodes(text, skill, uri, new NodeStore()));
        });

        test('a parameter of a metaskill offers to write its documentation', () => {
            const text = 'A:\n  Skills:\n  - delay 1\nB:\n  Skills:\n  - damage{a=<skill.power>}\n';
            const lenses = readNodes(text, skill, uri, new NodeStore()).marks.filter(
                ({ command }) => command
            );

            assert.deepStrictEqual(
                lenses.map(({ kind, range }) => `${kind} ${at(range)}`),
                ['createMetaskillDocumentation 3:0']
            );
        });

        // Run from the Command Palette or by a key, the command would get no parameters.
        test('only its CodeLens offers to write the documentation of a metaskill', () => {
            const text = 'A:\n  Skills:\n  - damage{a=<skill.power>}\n';
            const [{ command }] = readNodes(text, skill, uri, new NodeStore()).marks;
            const offered = packageJson.contributes.commands.map((entry) => entry.command);

            assert.ok(command);
            assert.ok(!offered.includes(command.command), `${command.command} is offered`);
        });

        // The site that played sounds has closed: a sound mechanic, with its sound files known
        // to the Enums, offers to play nothing.
        suite('A sound mechanic, with no scan of the workspace before (B6)', () => {
            setup(() => {
                useReadingDatasets({
                    objects: {
                        mechanic: {
                            MythicMobs: [
                                {
                                    class: 'SoundMechanic',
                                    name: ['sound'],
                                    description,
                                    link: '',
                                    attributes: [
                                        { name: ['sound', 's'], description, default_value: '' },
                                        { name: ['pitch', 'p'], description, default_value: '1' },
                                        { name: ['volume', 'v'], description, default_value: '1' },
                                    ],
                                },
                            ],
                        },
                    },
                });
                const sounds = new Map<string, object>([
                    ['entity.zombie.hurt', { sounds: ['zombie/hurt1'] }],
                ]);
                const getEnum = datasetsInUse().enums.getEnum.bind(datasetsInUse().enums);
                sinon
                    .stub(datasetsInUse().enums, 'getEnum')
                    .callsFake((name: string) =>
                        name === 'sound'
                            ? ({ getDataset: () => sounds } as unknown as AbstractScribeEnum)
                            : getEnum(name)
                    );
            });
            teardown(() => {
                sinon.restore();
                useReadingDatasets();
            });

            test('a metaskill with a sound mechanic is marked by its delays and its documentation only', () => {
                const text =
                    'A:\n  Skills:\n  - delay 1\n' +
                    '  - sound{s=entity.zombie.hurt;p=2}\n  - damage{a=<skill.power>}\n';
                const { marks } = readNodes(text, skill, uri, new NodeStore());

                assert.deepStrictEqual(
                    marks.map(({ kind, range }) => `${kind} ${at(range)}`),
                    ['delayTracking 2:2', 'createMetaskillDocumentation 0:0']
                );
            });
        });
    });
});
