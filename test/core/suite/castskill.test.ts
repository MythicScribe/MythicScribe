import * as assert from 'assert';

import { drawsFromEveryNodeOf } from '../../../src/core/datasets/composedEnums';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

/** The shipped Datasets, and each Check as a warning, for the tests of the suite. */
function useShipped() {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });
}

/** The Findings, as `check on text`, and the Links of a metaskill with these rows under the key. */
function readUnder(key: string, ...lines: string[]) {
    const rows = ['a:', `  ${key}:`, ...lines.map((line) => `  ${line}`)];
    const store = new NodeStore();
    const fileType = datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;
    store.replaceDocument(skillsFile, fileType, rows.join('\n'));
    const findings = store.findingsOf(skillsFile).map(({ check, range: { start, end } }) => {
        assert.strictEqual(start.line, end.line);
        return `${check} on ${rows[start.line].substring(start.character, end.character)}`;
    });
    const links = store.getNode('metaskill', 'a')!.links.map(({ link }) => link.name);
    return { findings, links };
}
const read = (...lines: string[]) => readUnder('Conditions', ...lines);

/** The condition actions that cast any metaskill, as the Datasets have them, and the others. */
function actions(): { casting: string[]; others: string[] } {
    const { conditionActions, enums } = datasetsInUse();
    const names = conditionActions.names();
    const casting = names.filter((name) => {
        const argument = conditionActions.argumentEnum(name);
        return argument && drawsFromEveryNodeOf(enums, argument, 'metaskill');
    });
    return { casting, others: names.filter((name) => !casting.includes(name)) };
}

type Read = ReturnType<typeof read>;
const NOTHING: Read = { findings: [], links: [] };
const WRONG = { findings: ['unknown-name on zzzone', 'missing-node on Gone'], links: ['Gone'] };

// What a file says in the inline skill that a condition casts, as in `- day cast [ - skill:Foo ]`:
// the shipped Datasets and a store of plain text.
suite('The inline skill that a condition casts', () => {
    useShipped();

    test('is read after each action that casts, in any case, on one row and on several', () => {
        const { casting } = actions();
        assert.ok(casting.length > 0);
        for (const name of casting) {
            for (const action of [name, name.toUpperCase(), `5 ${name}`, `>5 ${name}`]) {
                assert.deepStrictEqual(
                    read(`- day ${action} [ - zzzone{a=1} - skill:Gone ]`),
                    WRONG,
                    action
                );
                assert.deepStrictEqual(
                    read(`- day ${action} [`, '    - zzzone{a=1}', '    - skill:Gone', '    ]'),
                    WRONG,
                    action
                );
                assert.deepStrictEqual(
                    read(`- day ${action}`, '    [ - zzzone', '    - skill:Gone ]', '- night'),
                    WRONG,
                    action
                );
            }
        }
    });

    test('is read after braces and a group, and in a group, on a Mechanic line too', () => {
        for (const line of [
            '- day{x=1} cast [ - zzzone - skill:Gone ]',
            '- day {x=1} cast [ - zzzone - skill:Gone ]',
            '- (day && night) cast [ - zzzone - skill:Gone ]',
            '- day  cast [ - zzzone - skill:Gone ]',
            '- (day && night)  cast [ - zzzone - skill:Gone ]',
            '- (day cast [ - zzzone - skill:Gone ] && night)',
        ]) {
            const { findings, links } = read(line);
            const others = findings.filter((found) => !found.startsWith('style'));
            assert.deepStrictEqual({ findings: others, links }, WRONG, line);
        }
        assert.deepStrictEqual(
            readUnder('Skills', '- heal{a=1} @self ?(day cast [ - zzzone - skill:Gone ])'),
            WRONG
        );
    });

    test('ends at its `]`: what is after it is of the line again', () => {
        assert.deepStrictEqual(read('- (day cast [ - heal{a=1} ] && zzztwo)').findings, [
            'unknown-name on zzztwo',
        ]);
        assert.deepStrictEqual(read('- day cast [ - heal{a=1} ]', '- zzztwo').findings, [
            'unknown-name on zzztwo',
        ]);
    });

    test('is none where MythicMobs reads none', () => {
        const { others } = actions();
        const list = '[ - zzzone{a=1} - skill:Gone ]';
        for (const before of [
            ...others.map((action) => `day ${action}`),
            // The action is the first word after the condition, or the second after a value.
            'day true cast',
            'day 1 2 cast',
            'day 5',
            'cast',
        ]) {
            assert.deepStrictEqual(read(`- ${before} ${list}`).links, [], before);
        }
        for (const line of [`- day power ${list}`, `- day level ${list}`]) {
            assert.deepStrictEqual(read(line), NOTHING, line);
        }
        // Each space splits the line, so two of them have an empty word between them.
        for (const before of [
            'day cast ',
            'day 5  cast',
            'day  5 cast',
            '(day && night) 5  cast',
        ]) {
            assert.deepStrictEqual(read(`- ${before} ${list}`), NOTHING, before);
        }
        // No space before the `[`, and no action on a Mechanic line outside a group.
        assert.deepStrictEqual(read(`- day cast${list}`), NOTHING);
        assert.deepStrictEqual(readUnder('Skills', `- heal{a=1} ?day cast ${list}`), NOTHING);
        // MythicMobs cuts a list of conditions at the dashes of the skill in it.
        assert.deepStrictEqual(
            readUnder('Skills', `- heal{a=1} @PIR{conditions=[ - day cast ${list} ]}`),
            NOTHING
        );
    });

    test('has the Findings and the Links of the same skill in an attribute', () => {
        const skills: [skill: string, findings: string[], links: string[]][] = [
            ['- message{m=a} <#> - zzzone{a=1} <#> - skill:Gone', [], []],
            ['- damage {a=1}', ['dropped-text on {a=1}'], []],
            ['- damage{a=1}@self', ['dropped-text on @self'], []],
            ['- message{m=:(} @self', ['dropped-text on ('], []],
            ['- skill:My-Skill', ['dropped-text on -', 'missing-node on My-Skill'], ['My-Skill']],
            ['-message{m=a}', ['style on -'], []],
            ['- damage{a=1} ?(day {x=1} && zzzone)', ['style on  ', 'unknown-name on zzzone'], []],
            ['- message{m=a;m=b}', ['duplicate-attribute on m'], []],
            ['- skill{s=[ - skill:Gone ]}', ['missing-node on Gone'], ['Gone']],
            [
                '- skill{s=Gone} @zzzone',
                ['missing-node on Gone', 'unknown-name on zzzone'],
                ['Gone'],
            ],
        ];
        for (const [skill, findings, links] of skills) {
            const sorted = (found: Read) => ({
                findings: found.findings.sort(),
                links: found.links,
            });
            const expected = { findings: findings.sort(), links };
            assert.deepStrictEqual(sorted(read(`- day cast [ ${skill} ]`)), expected, skill);
            assert.deepStrictEqual(
                sorted(readUnder('Skills', `- skill{s=[ ${skill} ]}`)),
                expected,
                skill
            );
        }
    });

    test('a parenthesis with no partner before it drops the action, one in it nothing', () => {
        assert.deepStrictEqual(read('- day{x=:(} cast [ - heal{a=1} ]').findings, [
            'dropped-text on (',
        ]);
        assert.deepStrictEqual(read('- day cast [ - message{m=:(} ]'), NOTHING);
    });

    test('what comes after a `&&` with no parentheses is dropped: no names and no Links', () => {
        const dropped = '&& night cast [ - zzzone{a=1} - skill:Gone ]';
        assert.deepStrictEqual(read(`- day ${dropped}`), {
            findings: [`dropped-text on ${dropped}`],
            links: [],
        });
    });
});

// What a file says of a metaskill that a condition casts by its name, as in `- day cast Gone`.
suite('The metaskill that a condition casts by its name', () => {
    useShipped();

    const GONE = { findings: ['missing-node on Gone'], links: ['Gone'] };

    test('is no name in a text, nor after an action that casts nothing', () => {
        assert.deepStrictEqual(read('- day cast [ - message{m=I cast Gone} ]'), NOTHING);
        for (const line of ['- message{m=I cast Gone}', '- message{m=a} cast Gone']) {
            assert.deepStrictEqual(readUnder('Skills', line), NOTHING, line);
        }
        for (const other of actions().others) {
            assert.deepStrictEqual(read(`- day ${other} Gone`), NOTHING, other);
            assert.deepStrictEqual(read(`- day ${other} cast Gone`), NOTHING, other);
        }
    });

    /** What the condition says under a key, in a group and in an inline list, by those lines. */
    function readEverywhere(condition: string): [line: string, found: Read][] {
        const ofSkills = [
            `- damage{a=1} ?(${condition})`,
            `- damage{a=1} ?(${condition} && night) @self`,
            `- damage{a=1} ?(night || (day && ${condition}))`,
            `- rally{conditions=[ - ${condition} ]}`,
            `- rally{conditions=[ - night - (day && ${condition})]} @self`,
            `- damage{a=1} @PIR{conditions=[ - ${condition} - night ]}`,
            `- skill{s=[ - damage{a=1} ?(${condition}) ]}`,
        ];
        const ofConditions = [`- ${condition}`, `- (${condition})`, `- (night && ${condition})`];
        return [
            ...ofConditions.map((line): [string, Read] => [line, read(line)]),
            ...ofSkills.map((line): [string, Read] => [line, readUnder('Skills', line)]),
        ];
    }

    test('is read under a key, in a group and in an inline list, with a value before the action', () => {
        const conditions = actions().casting.flatMap((action) => [
            `day ${action} Gone`,
            `day ${action.toUpperCase()} Gone`,
            `day 5 ${action} Gone`,
            `day{x=1} >5 ${action} Gone`,
        ]);
        for (const [line, found] of conditions.flatMap(readEverywhere)) {
            assert.deepStrictEqual(found, GONE, line);
        }
        for (const [line, found] of readEverywhere('day true cast Gone')) {
            assert.deepStrictEqual(found, NOTHING, line);
        }
        assert.deepStrictEqual(read('- (day && night) cast Gone'), GONE);
        assert.deepStrictEqual(read('- day cast', '    Gone', '- night'), GONE);
    });

    test('is one whole word, after one space', () => {
        for (const line of [
            '- day cast  Gone',
            '- day 5  cast Gone',
            '- day 1 2 cast Gone',
            '- day cast true Gone',
            '- day cast Gone{a=1}',
            '- day cast Gone,Gone',
            '- day cast Gone<caster.name>',
            '- cast Gone',
        ]) {
            assert.deepStrictEqual(
                read(line).links.filter((name) => name === 'Gone'),
                [],
                line
            );
        }
        assert.deepStrictEqual(read('- day cast Gone night # cast Other'), GONE);
    });

    test('names a metaskill of the file with no Finding', () => {
        const found = { findings: [], links: ['a'] };
        assert.deepStrictEqual(read('- day cast a'), found);
        assert.deepStrictEqual(readUnder('Skills', '- damage{a=1} ?(day cast a)'), found);
    });
});
