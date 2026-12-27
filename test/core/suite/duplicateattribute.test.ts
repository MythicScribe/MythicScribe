import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { byPlugin, useDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { silenceCheck } from '../../../src/core/textPlaces';

const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

/** An object of these tests, with attributes of these names. */
function object(name: string, ...attributes: string[][]): Mechanic {
    return {
        plugin: 'MythicMobs',
        class: name,
        name: [name],
        description: '',
        link: '',
        attributes: attributes.map((names) => ({
            name: names,
            type: 'string',
            description: '',
            default_value: null,
        })),
    };
}

suite('duplicate-attribute', () => {
    setup(() => {
        setSettings(
            defaultSettings({
                checkLevel: (check) => (check === 'duplicate-attribute' ? 'warning' : 'off'),
            })
        );
        useDatasets(
            {
                objects: {
                    mechanic: byPlugin([
                        object('zzzmessage', ['message', 'm', 'msg'], ['skill', 's']),
                        object('zzzparticle', ['power', 'strength', 'p'], ['particle', 'p']),
                        {
                            ...object('zzzeffect', ['particle', 'effect']),
                            extends: 'zzzparticle',
                        },
                    ]),
                    targeter: byPlugin([object('zzznear', ['radius', 'r'])]),
                },
            },
            { shipped: ['fileTypes', 'objectTypes', 'schemas'] }
        );
    });
    teardown(() => setSettings(defaultSettings()));
    suiteTeardown(() => useDatasets());

    /** The rows of a metaskill with these rows in its `Skills`. */
    function metaskill(...rows: string[]): string {
        return ['a:', '  Skills:', ...rows.map((row) => `  ${row}`)].join('\n');
    }

    /**
     * The Findings of a metaskill with these rows in its `Skills`, each as where the name at its
     * range starts, that name, and its message.
     */
    function findings(...rows: string[]): string[] {
        const text = metaskill(...rows);
        const store = new NodeStore();
        const fileType = datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;
        store.replaceDocument(skillsFile, fileType, text);
        const written = text.split('\n');
        return store.findingsOf(skillsFile).map(({ range: { start, end }, message }) => {
            const name = written[start.line].substring(start.character, end.character);
            return `${start.line}:${start.character} ${name}: ${message}`;
        });
    }

    const again = (name: string) =>
        `\`${name}\` is written again after this: MythicMobs uses the last one only`;

    const sameAs = (name: string, other: string) =>
        `\`${name}\` is the same attribute as \`${other}\`: MythicMobs uses only one of them`;

    test('a name written twice is a Finding on the first, which MythicMobs does not use', () => {
        assert.deepStrictEqual(findings('- zzzmessage{m=a;m=b}'), [`2:15 m: ${again('m')}`]);
    });

    test('two spellings of a name, by their capital letters, are one name', () => {
        assert.deepStrictEqual(findings('- zzzmessage{m=a;M=b}'), [`2:15 m: ${again('m')}`]);
    });

    test('one in a text in quotes is no name', () => {
        for (const line of [`{m='a;m=b'}`, `{m="a;m=b"}`, `{m=don't;m=it's}`, `{m='a "b' c;m=1}`]) {
            assert.deepStrictEqual(findings(`- zzzmessage${line}`), [], line);
        }
    });

    test('a name written three times is a Finding on each but the last', () => {
        assert.deepStrictEqual(findings('- zzzmessage{m=a;M=b;m=c}'), [
            `2:15 m: ${again('m')}`,
            `2:19 M: ${again('M')}`,
        ]);
    });

    test('an attribute, or an object, that no Dataset knows counts by its name', () => {
        assert.deepStrictEqual(findings('- zzzmessage{zzz=a;m=1;zzz=b}'), [
            `2:15 zzz: ${again('zzz')}`,
        ]);
        assert.deepStrictEqual(findings('- zzznosuch{m=a;msg=1;m=b}'), [`2:14 m: ${again('m')}`]);
    });

    test('two Aliases of one attribute are a Finding on the second', () => {
        assert.deepStrictEqual(findings('- zzzmessage{m=a;msg=b}'), [
            `2:19 msg: ${sameAs('msg', 'm')}`,
        ]);
    });

    test('of a name written twice around its Alias, each but one has one Finding', () => {
        assert.deepStrictEqual(findings('- zzzmessage{m=a;msg=b;m=c;message=d}'), [
            `2:15 m: ${again('m')}`,
            `2:25 m: ${sameAs('m', 'msg')}`,
            `2:29 message: ${sameAs('message', 'msg')}`,
        ]);
    });

    test('an Alias of two attributes says nothing of which it is: no Finding, but when it is written twice', () => {
        assert.deepStrictEqual(findings('- zzzparticle{p=a;color=b;power=1}'), []);
        assert.deepStrictEqual(findings('- zzzparticle{power=1;p=a}'), []);
        assert.deepStrictEqual(findings('- zzzparticle{p=a;power=1;strength=2}'), [
            `2:28 strength: ${sameAs('strength', 'power')}`,
        ]);
        assert.deepStrictEqual(findings('- zzzparticle{p=a;P=b}'), [`2:16 p: ${again('p')}`]);
    });

    test('an attribute that replaces an inherited one is one attribute with it', () => {
        assert.deepStrictEqual(findings('- zzzeffect{particle=a;effect=b}'), [
            `2:25 effect: ${sameAs('effect', 'particle')}`,
        ]);
    });

    test('each object counts alone: its inline list and its targeter have attributes of their own', () => {
        assert.deepStrictEqual(
            findings(
                '- zzzmessage{s=[',
                '    - zzzmessage{m=a} @zzznear{r=1}',
                '    - zzzmessage{m=b} @zzznear{r=2}',
                '  ];m=c} @zzznear{r=3;m=d}'
            ),
            []
        );
    });

    test('an attribute written twice in an inline list, or in a targeter, is a Finding there', () => {
        assert.deepStrictEqual(
            findings('- zzzmessage{s=[ - zzzmessage{m=a;m=b} ];m=c} @zzznear{r=1;radius=2}'),
            [`2:32 m: ${again('m')}`, `2:61 radius: ${sameAs('radius', 'r')}`]
        );
    });

    test('the line comment that its quick fix writes silences it', () => {
        const { text, offset } = splitCursor(metaskill('- zzzmessage{', '    |m=a;', '    m=b}'));
        const silence = silenceCheck(text, offset, 'duplicate-attribute')!;
        const silenced =
            text.substring(0, silence.offset) + silence.text + text.substring(silence.offset);

        assert.strictEqual(
            silenced,
            metaskill(
                '# mythicscribe-disable-next-line duplicate-attribute',
                '- zzzmessage{',
                '    m=a;',
                '    m=b}'
            )
        );
        const [, , ...rows] = silenced.split('\n').map((row) => row.substring(2));
        assert.deepStrictEqual(findings(...rows), []);
        assert.deepStrictEqual(findings(...rows.slice(1)), [`3:6 m: ${again('m')}`]);
    });
});
