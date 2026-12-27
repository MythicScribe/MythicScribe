import * as assert from 'assert';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

// What a file says of an entry of an inline skill after `<#>`, which MythicMobs takes out: the
// shipped Datasets and a store of plain text. What the entry is, is in `mechanicline.test.ts`.
suite('An entry that `<#>` comments out in an inline skill', () => {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    /** The Findings, as `check on text`, and the Links of a metaskill with these rows in `Skills`. */
    function read(...lines: string[]): { findings: string[]; links: string[] } {
        const rows = ['a:', '  Skills:', ...lines.map((line) => `  ${line}`)];
        const store = new NodeStore();
        const fileType = datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;
        store.replaceDocument(skillsFile, fileType, rows.join('\n'));
        return {
            findings: store.findingsOf(skillsFile).map(({ check, range: { start, end } }) => {
                assert.strictEqual(start.line, end.line);
                return `${check} on ${rows[start.line].substring(start.character, end.character)}`;
            }),
            links: store.getNode('metaskill', 'a')!.links.map(({ link }) => link.name),
        };
    }

    const entries: [entry: string, findings: string[], links: string[]][] = [
        ['oldthing{a=1}', ['unknown-name on oldthing'], []],
        ['message{m=a} @oldtarget', ['unknown-name on oldtarget'], []],
        ['skill:Gone', ['missing-node on Gone'], ['Gone']],
        ['skill{s=Gone}', ['missing-node on Gone'], ['Gone']],
        ['skill{s=[ - skill:Gone ]}', ['missing-node on Gone'], ['Gone']],
        ['message{m=<caster.stat.GONE>}', ['missing-node on GONE'], ['GONE']],
        ['damage {a=1}', ['dropped-text on {a=1}'], []],
        ['damage{a=1}@self', ['dropped-text on @self'], []],
        ['message{m=:(} @self', ['dropped-text on ('], []],
        ['message{m=a;m=b}', ['duplicate-attribute on m'], []],
    ];

    test('has no Findings and no Links', () => {
        for (const [entry, findings, links] of entries) {
            const line = (sign: string) =>
                `- skill{s=[ - message{m=a} ${sign}- ${entry} - message{m=b} ]}`;
            assert.deepStrictEqual(read(line('')), { findings, links }, entry);
            for (const sign of ['<#> ', '<#>']) {
                assert.deepStrictEqual(read(line(sign)), { findings: [], links: [] }, entry);
            }
        }
    });

    test('has none over several rows', () => {
        for (const [entry] of entries) {
            const rows = ['- skill{s=[', `  <#> - ${entry}`, '  <#>', `  - ${entry}`, '  ]}'];
            assert.deepStrictEqual(read(...rows), { findings: [], links: [] }, entry);
        }
    });

    test('leaves the Findings of the entries around it', () => {
        assert.deepStrictEqual(
            read('- skill{s=[ - damage {a=1} <#> - skill:Gone - skill:Lost ]}'),
            { findings: ['dropped-text on {a=1}', 'missing-node on Lost'], links: ['Lost'] }
        );
    });

    test('has a parenthesis that still counts for the line around the skill', () => {
        assert.deepStrictEqual(read('- skill{s=[ <#> - message{m=:(} ]} @self').findings, [
            'dropped-text on (',
        ]);
        assert.deepStrictEqual(
            read('- skill{s=[ - message{m=a} <#> - message{m=:(} <#> @self ]}').findings,
            []
        );
    });

    test('has its Findings in a list of conditions, where `<#>` comments nothing out', () => {
        assert.deepStrictEqual(
            read('- heal{a=1} @EntitiesInRadius{conditions=[ <#> - oldthing{a=1} ]}').findings,
            ['unknown-name on oldthing']
        );
    });
});
