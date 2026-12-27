import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { silenceCheck } from '../../../src/core/textPlaces';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';
const mobsFile = 'file:///w/MythicMobs/Mobs/a.yml';
const dropTablesFile = 'file:///w/MythicMobs/DropTables/a.yml';

// The Check `dropped-text`, on the shipped Datasets and a store of plain text.
suite('dropped-text', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    /**
     * The `dropped-text` Findings of a text, each as the text of its row up to the end of its
     * range, which is one character, and its message.
     */
    function findingsOf(text: string, uri = skillsFile): { upTo: string; message: string }[] {
        const store = new NodeStore();
        const fileType = datasetsInUse().fileTypes.getNodeFileType(uri);
        assert.ok(fileType, `${uri} is no file of Nodes`);
        store.replaceDocument(uri, fileType, text);
        const rows = text.split('\n');
        return store
            .findingsOf(uri)
            .filter(({ check }) => check === 'dropped-text')
            .map(({ range: { start, end }, message }) => {
                assert.deepStrictEqual(end, { ...start, character: start.character + 1 });
                return { upTo: rows[start.line].substring(0, end.character).trim(), message };
            });
    }

    /** What the message of a Finding says is lost, in its order. */
    function lostIn(message: string): string[] {
        return [
            ...message
                .split('Write ')[0]
                .split('after it: ')[1]
                .matchAll(/`([^`]+)`/g),
        ].map(([, word]) => word);
    }

    /** Each Finding of a text, as its row up to the parenthesis, then what is lost. */
    function dropped(text: string, uri = skillsFile): string[][] {
        return findingsOf(text, uri).map(({ upTo, message }) => [upTo, ...lostIn(message)]);
    }

    const mechanics = (...lines: string[]) =>
        dropped(['a:', '  Skills:', ...lines.map((line) => `  ${line}`)].join('\n'));
    const conditions = (...lines: string[]) =>
        dropped(['a:', '  Conditions:', ...lines.map((line) => `  ${line}`)].join('\n'));

    test('a parenthesis with no partner, before a targeter and a trigger, is one', () => {
        const text = 'a:\n  Skills:\n  - message{m="sad :("} @self ~onSpawn';

        assert.deepStrictEqual(findingsOf(text), [
            {
                upTo: '- message{m="sad :(',
                message:
                    'This `(` has no partner, so MythicMobs drops what comes after it: `@self`, ' +
                    '`~onSpawn`. Write a `)` after it, or remove it: quotes do not help.',
            },
        ]);
    });

    test('one after a `)`, a chance or a health is one too', () => {
        assert.deepStrictEqual(mechanics('- message{m=happy :)} @self'), [
            ['- message{m=happy :)', '@self'],
        ]);
        assert.match(
            findingsOf('a:\n  Skills:\n  - message{m=happy :)} @self')[0].message,
            /Write a `\(` before it, or remove it/
        );
        assert.deepStrictEqual(
            mechanics('- message{m=a (} @Ring{r=5;p=10} 0.5 >50% =30%-50% <20% ?!day{x=1}'),
            [['- message{m=a (', '@Ring', '0.5', '>50%', '=30%-50%', '<20%', '?!day']]
        );
    });

    test('with no word after it that says something to the line, it is none', () => {
        const lines = [
            '- message{m=a :)}',
            '- message{m=a :)} ',
            '- message{m=a :)} some <skill.var.x> words',
            '- message{m=a :)}@self',
        ];
        for (const line of lines) {
            assert.deepStrictEqual(mechanics(line), [], line);
        }
    });

    test('a parenthesis with a partner in the same braces is none, whichever comes first', () => {
        assert.deepStrictEqual(mechanics('- message{m=":( and :)"} @self'), []);
        assert.deepStrictEqual(mechanics('- message{m=":) and :("} @self'), []);
        assert.deepStrictEqual(mechanics('- message{m="(a)";x=(b)} @self'), []);
    });

    test('a group of conditions is none, and the parenthesis that it lacks is one', () => {
        assert.deepStrictEqual(mechanics('- damage{a=1} @self ?(day && night)'), []);
        assert.deepStrictEqual(
            mechanics('- damage{a=1} ?!((day && night) || ( raining )) ?~(a && b) @self'),
            []
        );
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day && (night || day) ~onSpawn'), [
            ['- damage{a=1} ?(', '~onSpawn'],
        ]);
    });

    test('a parenthesis beside a group is named, not one of the group', () => {
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day{x=":("} && night) @self'), [
            ['- damage{a=1} ?(day{x=":(', '@self'],
        ]);
        assert.deepStrictEqual(mechanics('- damage{a=1} ?(day{x=":)"} && night) @self'), [
            ['- damage{a=1} ?(day{x=":)', '@self'],
        ]);
        assert.deepStrictEqual(mechanics('- message{m=:(} ?(day && night) @self'), [
            ['- message{m=:(', '?(day && night)', '@self'],
        ]);
    });

    test('MythicMobs splits the line again after the partner in other braces', () => {
        assert.deepStrictEqual(mechanics('- message{m=:)} ~onSpawn ?day{x=:(} @self'), [
            ['- message{m=:)', '~onSpawn', '?day'],
        ]);
    });

    test('each parenthesis with no partner is one', () => {
        assert.deepStrictEqual(mechanics('- message{m=:((} @self'), [
            ['- message{m=:(', '@self'],
            ['- message{m=:((', '@self'],
        ]);
    });

    test('one in an inline skill is one Finding, with what its entry and the line around it lose', () => {
        const entries = '- message{m=:(} @self - heal{a=1} @self';

        assert.deepStrictEqual(mechanics(`- skill{s=[ ${entries} ]} @target`), [
            ['- skill{s=[ - message{m=:(', '@self', '@target'],
        ]);
        assert.deepStrictEqual(mechanics('- skill{s=[ - message{m=:(} - heal{a=1} @self ]}'), []);
        assert.deepStrictEqual(
            mechanics('- skill{s=[ - message{m=:(} - message{m=:)} @self ]} @target'),
            [['- skill{s=[ - message{m=:(} - message{m=:)', '@self']]
        );
    });

    test('a line over several rows is one line', () => {
        assert.deepStrictEqual(
            mechanics(
                '- skill{s=[',
                '    - message{m="sad :("}',
                '      @self',
                '    - heal{a=1} @self',
                '  ]}',
                '  @target',
                '  ~onSpawn',
                '- heal{a=1} @self'
            ),
            [['- message{m="sad :(', '@self', '@target', '~onSpawn']]
        );
    });

    test('after a condition, the action, its value and the value of the condition are lost', () => {
        assert.deepStrictEqual(conditions('- haspermission{p=:(} true'), [
            ['- haspermission{p=:(', 'true'],
        ]);
        assert.deepStrictEqual(conditions('- haspermission{p=:)} >5 cast Foo'), [
            ['- haspermission{p=:)', '>5', 'cast', 'Foo'],
        ]);
        assert.deepStrictEqual(conditions('- (day && night) true', '- (day && night) cast a'), []);
        assert.deepStrictEqual(conditions('- ( day && (night || raining) true'), [['- (', 'true']]);
        assert.deepStrictEqual(
            mechanics(
                '- heal{a=1} @EntitiesInRadius{conditions=[ - day{x=:(} true - night false ]} ~onSpawn'
            ),
            [['- heal{a=1} @EntitiesInRadius{conditions=[ - day{x=:(', 'true', '~onSpawn']]
        );
    });

    test('a drop, an AI goal and an AI target are split at each space, so they have none', () => {
        const dropTable = 'a:\n  Drops:\n  - gold{x=:(} 1 0.5';
        const mob = [
            'a:',
            '  Type: ZOMBIE',
            '  Drops:',
            '  - gold{x=:(} 1 0.5',
            '  AIGoalSelectors:',
            '  - 1 meleeattack{x=:(} @self 1',
            '  AITargetSelectors:',
            '  - 1 players{x=:(} @self 1',
        ].join('\n');

        assert.deepStrictEqual(dropped(dropTable, dropTablesFile), []);
        assert.deepStrictEqual(dropped(mob, mobsFile), []);
    });

    test('in a comment, and in a value that is no Mechanic line, it is none', () => {
        assert.deepStrictEqual(
            mechanics(
                '# :( @self',
                '- message{m=a} # sad :( @self',
                '  # :( @self',
                '  @self ~onSpawn'
            ),
            []
        );
        const mob = 'a:\n  Type: ZOMBIE\n  Display: sad :( @self ~onSpawn 1';
        assert.deepStrictEqual(dropped(mob, mobsFile), []);
    });

    test('the line comment of the quick fix silences it, on a line over several rows too', () => {
        const text = 'a:\n  Skills:\n  - skill{s=[\n      - message{m=:(} @self\n    ]} @target';
        assert.strictEqual(dropped(text).length, 1);

        const fix = silenceCheck(text, text.indexOf('('), 'dropped-text');
        assert.ok(fix);
        const fixed = text.substring(0, fix.offset) + fix.text + text.substring(fix.offset);
        assert.match(fixed, /^ {2}# mythicscribe-disable-next-line dropped-text$/m);
        assert.deepStrictEqual(dropped(fixed), []);
    });
});
