import * as assert from 'assert';

import { completionsAt } from '../../../src/core/completions';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { formattedText } from '../../../src/core/formatter';
import { hoverAt } from '../../../src/core/hover';
import { fileTextOf } from '../../../src/core/mechanicLine';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { findOptionValues } from '../../../src/core/schemas/schemaElement';
import { setSettings } from '../../../src/core/settings';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { shippedComposedEnums } from '../shippedDatasets';
import { useDatasets } from '../useDatasets';

const mobsFile = 'file:///w/MythicMobs/Mobs/a.yml';
const itemsFile = 'file:///w/MythicMobs/Items/a.yml';

const description = '';

/** The Options of a mob in these tests: the names are the tests' own. */
const mob: SchemaDataset = {
    Skills: {
        type: 'list',
        lines: 'mechanic',
        aliases: ['Abilities'],
        triggers: ['Mob'],
        description: 'What it does',
    },
    Conditions: { type: 'list', lines: 'condition', description },
    Template: { type: 'csv', of: 'mob', template: true, description },
    Mount: { type: 'enum', enum: 'mob', aliases: ['Riding'], description: 'What it rides' },
    Options: {
        type: 'section',
        description,
        keys: {
            Friends: { type: 'list', of: 'mob', description: 'Who it likes' },
            Silent: { type: 'boolean', description },
        },
    },
    Stages: {
        type: 'sections',
        description,
        keys: { Mount: { type: 'enum', enum: 'mob', description } },
    },
    Variables: { type: 'section', extends: 'mobvariables', maxDepth: true, description },
    Trades: {
        type: 'section',
        description,
        keys: {
            '<name>': {
                type: 'section',
                description,
                keys: { Seller: { type: 'enum', enum: 'mob', description } },
            },
        },
    },
};

const RIGHT = (key: string) =>
    `Write \`${key}\`: MythicMobs read keys in any case only from April 2026 on.`;

// How a key is found when it is written with other capital letters than the Schema's.
suite('Keys in any case', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({ schemas: { mob } }, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    const typeOf = (uri: string) => datasetsInUse().fileTypes.getNodeFileType(uri)!;

    /** What a file of mobs says: its Findings, as `check on text`, their messages, and its Links. */
    function read(text: string, store = new NodeStore()) {
        store.checkNamesOnlyIn(() => true);
        store.replaceDocument(mobsFile, typeOf(mobsFile), text);
        const rows = text.split('\n');
        const found = store.findingsOf(mobsFile);
        const nodes = [...new Set(rows.flatMap((row) => /^(\w+):/.exec(row)?.[1] ?? []))];
        return {
            findings: found
                .map(({ check, range: { start, end } }) => {
                    assert.strictEqual(start.line, end.line);
                    const on = rows[start.line].substring(start.character, end.character);
                    return `${check} on ${on}`;
                })
                .sort(),
            messages: found.map(({ message }) => message),
            links: nodes.flatMap((name) => {
                const node = store.getNode('mob', name)!;
                const templates = [...node.templates.keys()].map((template) => `<${template}>`);
                return [...templates, ...node.links.map(({ link }) => link.name)];
            }),
        };
    }

    /** The hover at the `|` of a text, and what completes there when the user asks. */
    const at = (textWithCursor: string) => {
        const { text, offset } = splitCursor(textWithCursor);
        const nodes = new NodeStore();
        const type = typeOf(mobsFile);
        const items = completionsAt(text, offset, type, undefined, nodes) ?? [];
        return {
            hover: hoverAt(text, offset, type, nodes, mobsFile)?.contents,
            completions: items.map(({ label }) => label),
        };
    };

    /** The text with the key written so, in place of `KEY`. */
    const withKey = (text: string, key: string) => text.replace('KEY', key);

    suite('an Option', () => {
        const lines = 'a:\n  KEY:\n  - skill:Gone @self\n  - nosuchmechanic\n';

        test('is read by its key in any case, or by an Alias, and the key is one Finding', () => {
            const documented = read(withKey(lines, 'Skills'));
            assert.deepStrictEqual(documented.findings, [
                'missing-node on Gone',
                'unknown-name on nosuchmechanic',
            ]);
            assert.deepStrictEqual(documented.links, ['Gone']);
            assert.deepStrictEqual(read(withKey(lines, 'Abilities')), documented);
            for (const [key, right] of [
                ['skills', 'Skills'],
                ['SKILLS', 'Skills'],
                ['abilities', 'Abilities'],
            ]) {
                const { findings, messages, links } = read(withKey(lines, key));
                assert.deepStrictEqual(
                    findings,
                    ['missing-node on Gone', `style on ${key}`, 'unknown-name on nosuchmechanic'],
                    key
                );
                assert.ok(messages.includes(RIGHT(right)), messages.join('\n'));
                assert.deepStrictEqual(links, documented.links);
            }
        });

        test('is read at any depth, also in a list of sections and below a name of the user', () => {
            const text = (options: string, friends: string, mount: string, seller: string) =>
                [
                    'a:',
                    `  ${options}:`,
                    `    ${friends}:`,
                    '    - b',
                    '  Stages:',
                    `  - ${mount}: b`,
                    '  Trades:',
                    '    seller:',
                    `      ${seller}: b`,
                    'b:',
                ].join('\n');
            const documented = read(text('Options', 'Friends', 'Mount', 'Seller'));
            assert.deepStrictEqual(documented.findings, []);
            assert.deepStrictEqual(documented.links, ['b', 'b', 'b']);
            const { findings, links } = read(text('OPTIONS', 'friends', 'mount', 'seller'));
            assert.deepStrictEqual(findings, [
                'style on OPTIONS',
                'style on friends',
                'style on mount',
                'style on seller',
            ]);
            assert.deepStrictEqual(links, documented.links);
        });

        test('names the templates of a Node', () => {
            const { findings, links } = read('a:\n  TEMPLATE: b, Gone\nb:\n');
            assert.deepStrictEqual(findings, ['missing-node on Gone', 'style on TEMPLATE']);
            assert.deepStrictEqual(links, ['<b>', '<Gone>']);
        });

        test('in quotes is one Finding on the quotes too', () => {
            assert.deepStrictEqual(read('a:\n  "mount": Gone\n').findings, [
                'missing-node on Gone',
                'style on "mount"',
            ]);
        });

        test('gives hover, completions and the triggers that its rows run on', () => {
            for (const [text, key, right, completed] of [
                ['a:\n  |KEY:\n  - x', 'skills', 'Skills', undefined],
                ['a:\n  KEY:\n  - mes|sage{m=a}', 'skills', 'Skills', 'message'],
                ['a:\n  KEY:\n  - message{|}', 'skills', 'Skills', 'message, msg, m'],
                ['a:\n  KEY:\n  - message{m=a} ~|', 'skills', 'Skills', 'onCombat'],
                ['a:\n  KEY:\n  |', 'skills', 'Skills', '-'],
                ['a:\n  KEY:\n    |', 'options', 'Options', 'Friends'],
                ['a:\n  Options:\n    KEY: |', 'silent', 'Silent', 'true'],
            ] as const) {
                const documented = at(withKey(text, right));
                assert.deepStrictEqual(at(withKey(text, key)), documented, text);
                if (completed) {
                    const { completions } = documented;
                    assert.ok(completions.includes(completed), `${text}: ${completions.join('|')}`);
                } else {
                    assert.match(documented.hover!.join('\n'), /What it does/);
                }
            }
        });
    });

    test('the value that a Composed Enum asks of a Node is found by a key in any case', () => {
        const furniture = (text: string) => {
            const store = new NodeStore();
            store.replaceDocument(itemsFile, typeOf(itemsFile), text);
            return [...datasetsInUse().enums.getEnum('furniture')!.getDataset(store).keys()];
        };
        const [{ option, value }] = shippedComposedEnums().furniture.parts!.flatMap((part) =>
            part.source === 'nodes' && part.where ? [part.where] : []
        );
        const other = option.toLowerCase();
        assert.deepStrictEqual(furniture(`a:\n  ${option}: ${value}\n`), ['a']);
        assert.deepStrictEqual(furniture(`a:\n  ${other}: "${value}"\n`), ['a']);
        assert.deepStrictEqual(furniture(`a:\n  ${other}: ${value}\n  ${option}: other\n`), []);
        assert.deepStrictEqual(furniture(`a:\n  Recipes:\n    ${other}: ${value}\n`), []);
    });

    test('the variables of a mob are those below its key in any case', () => {
        const store = new NodeStore();
        const text = 'a:\n  variables:\n    One: 1\nb:\n  Template: a\n  Variables:\n    |';
        const { text: written, offset } = splitCursor(text);
        store.replaceDocument(mobsFile, typeOf(mobsFile), written);
        const items = completionsAt(written, offset, typeOf(mobsFile), undefined, store);
        assert.deepStrictEqual(
            items?.map(({ label }) => label),
            ['One']
        );
    });

    test('the values of an Option are found under its key in any case, as for a Tool hook', () => {
        const valuesOf = (key: string) =>
            findOptionValues(`a:\n  ${key}:\n    friends: [b, c]\n`, typeOf(mobsFile).schema!, {
                nodes: new NodeStore(),
            }).map(({ key: { element }, values }) => [
                element?.description,
                values.map(({ value }) => value),
            ]);
        assert.deepStrictEqual(valuesOf('options'), [['Who it likes', ['b', 'c']]]);
        assert.deepStrictEqual(valuesOf('other'), [[undefined, ['b', 'c']]]);
    });

    test('the formatter lays out the Mechanic lines under a key in any case', () => {
        const formatted = (key: string) =>
            formattedText(`a:\n  ${key}:\n  - skill{s=[ - message{m=a} - delay 1 ]} @self\n`, {
                uri: mobsFile,
                nodes: new NodeStore(),
                indent: 2,
                fileType: typeOf(mobsFile),
            });
        const documented = formatted('Skills');
        assert.match(documented, /^ +- delay 1$/m);
        assert.strictEqual(formatted('skills'), documented.replace('Skills', 'skills'));
    });

    test('what is right in place of a key gives the same Links, and no `style`', () => {
        const text = 'a:\n  "skills":\n  - skill:Gone\n  OPTIONS:\n    friends:\n    - Gone\n';
        const { badStyles } = fileTextOf(text, typeOf(mobsFile), new NodeStore());
        const right = [...badStyles]
            .reverse()
            .reduce(
                (written, { start, end, right }) =>
                    written.substring(0, start) + right + written.substring(end),
                text
            );
        assert.strictEqual(
            right,
            'a:\n  Skills:\n  - skill:Gone\n  Options:\n    Friends:\n    - Gone\n'
        );
        assert.deepStrictEqual(read(right).links, read(text).links);
        assert.deepStrictEqual(read(right).findings, [
            'missing-node on Gone',
            'missing-node on Gone',
        ]);
    });

    suite('a section with two spellings of a key', () => {
        test('reads the one spelled as the Schema has it, wherever it is', () => {
            const lower = '  skills:\n  - skill:Gone';
            const exact = '  Skills:\n  - skill:Away';
            for (const rows of [
                [lower, exact],
                [exact, lower],
            ]) {
                const { findings, messages, links } = read(['a:', ...rows].join('\n'));
                assert.deepStrictEqual(findings, [
                    'duplicate-key on skills',
                    'missing-node on Away',
                ]);
                assert.deepStrictEqual(links, ['Away']);
                assert.ok(
                    messages.includes(
                        '`skills` is not read: MythicMobs reads the `Skills` of the same section'
                    ),
                    messages.join('\n')
                );
            }
        });

        test('reads the first when none is spelled so', () => {
            const { findings, messages, links } = read(
                'a:\n  skills:\n  - skill:Gone\n  SKILLS:\n  - skill:Away\n'
            );
            assert.deepStrictEqual(findings, [
                'duplicate-key on SKILLS',
                'missing-node on Gone',
                'style on skills',
            ]);
            assert.ok(messages.some((message) => message.includes('reads the `skills` of')));
            assert.deepStrictEqual(links, ['Gone']);
        });

        test('reads nothing under the other, as hover and completions', () => {
            const text = 'a:\n  skills:\n  - message{|}\n  Skills:\n  - delay 1';
            assert.deepStrictEqual(at(text).completions, []);
            assert.strictEqual(at(text.replace('|', '').replace('sk', 's|k')).hover, undefined);
        });

        test('reads both in two sections, or in two entries of a list', () => {
            const text = 'a:\n  Stages:\n  - mount: Gone\n  - Mount: Gone\n  Mount: Gone\n';
            assert.deepStrictEqual(read(text).findings, [
                ...['missing-node on Gone', 'missing-node on Gone', 'missing-node on Gone'],
                'style on mount',
            ]);
        });

        test('gives a key written twice so one Finding', () => {
            const { findings } = read('a:\n  mount: b\n  mount: b\n  Mount: b\nb:\n');
            assert.deepStrictEqual(findings, ['duplicate-key on mount', 'duplicate-key on mount']);
        });
    });

    suite('a name that the user chooses', () => {
        test('is another in another case: Nodes, variables, and a key below `<name>`', () => {
            const text = [
                'Real:',
                '  Template: real',
                '  Variables:',
                '    Skills: 1',
                '    MYVAR: 1',
                '    skills: 1',
                'real:',
                '  Variables:',
                '    myvar: 1',
                '  Trades:',
                '    First:',
                '      Seller: Real',
                '    first:',
                '      Seller: Real',
            ].join('\n');
            const { findings, links } = read(text);
            assert.deepStrictEqual(findings, []);
            assert.deepStrictEqual(links, ['<real>', 'Real', 'Real']);
        });

        test('is left alone where the Schema does not know it', () => {
            const text = 'a:\n  Unknown: 1\n  unknown: 2\n  Options:\n    skills:\n      x: 1';
            assert.deepStrictEqual(read(text).findings, []);
        });
    });
});
