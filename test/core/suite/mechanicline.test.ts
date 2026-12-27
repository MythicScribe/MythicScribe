import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { assertQuick } from '../quick';
import { shippedComposedEnums, shippedSigns } from '../shippedDatasets';
import { useDatasets } from '../useDatasets';
import { type ObjectTypeId } from '../../../src/core/datasets/objectTypes';
import type { Attribute } from '../../../src/core/datasets/types/Attribute';
import type { Datasets } from '../../../src/core/datasets/types/generated';
import { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import {
    fileTextOf,
    keysOfLines,
    linesOfKeys,
    MechanicLineHere,
    readMechanicLine,
} from '../../../src/core/mechanicLine';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

const linesOfKey: Record<string, ObjectTypeId> = {
    Skills: 'mechanic',
    Conditions: 'condition',
    AIGoalSelectors: 'aigoal',
    AITargetSelectors: 'aitarget',
    ConsumeEffects: 'consumeeffect',
};

/** What the module reads at the `|` in the text. */
function hereAt(textWithCursor: string): MechanicLineHere | undefined {
    const { text, offset } = splitCursor(textWithCursor);
    return readMechanicLine(text, offset, (key) => linesOfKey[key], new NodeStore());
}

/**
 * The same, in one line: `object <type>:<name>`, or `attribute|value <type>:<object>.<attribute>`.
 * The type is `-` if unknown.
 */
function read(textWithCursor: string): string {
    const here = hereAt(textWithCursor);
    if (!here) {
        return 'nothing';
    }
    const object = here.object && `${here.object.type ?? '-'}:${here.object.name}`;
    switch (here.on) {
        case 'object':
            return `object ${object}`;
        case 'attribute':
        case 'value':
            return `${here.on} ${object}.${here.attribute!.name}`;
        default:
            return here.on;
    }
}

/**
 * Every object of the Mechanic lines of a text, in its order, as `condition:day`. Each has its own
 * name at its place in the text.
 */
function objectsIn(text: string): string[] {
    const lineKeys = (lines: ObjectTypeId) =>
        Object.keys(linesOfKey).filter((key) => linesOfKey[key] === lines);
    return fileTextOf(text, { lineKeys }, new NodeStore()).objects.map(
        ({ type, name, start, end }) => {
            assert.strictEqual(text.substring(start, end), name);
            return `${type}:${name}`;
        }
    );
}

/**
 * An object of the Object type, with attributes by their names. An attribute `x:enum` has that
 * Enum, and one `x=condition` a list of lines of that Object type.
 */
function object(
    type: ObjectTypeId,
    names: string[],
    attributes: string[] = []
): [ObjectTypeId, Mechanic] {
    const mechanic: Mechanic = {
        plugin: 'MythicMobs',
        class: `${type}-${names[0]}`,
        name: names,
        description: '',
        link: '',
        attributes: attributes.map((attribute) => {
            const [, name, enumName, lines] = /^([^:=]+)(?::(.+)|=(.+))?$/.exec(attribute)!;
            return {
                name: name.split('|'),
                description: '',
                default_value: '',
                ...(enumName ? { type: 'enum' as const, enum: enumName } : {}),
                ...(lines ? { type: 'list' as const, lines: lines as Attribute['lines'] } : {}),
            };
        }),
    };
    return [type, mechanic];
}

/**
 * Puts in use the objects of these tests, these others and these Enums, with the shipped File
 * types and Object types: an Enum named after a kind of Node, such as `metaskill`, names that kind
 * while the Datasets in use say so.
 */
function useObjects(enums: Datasets['enums'] = {}, ...others: [ObjectTypeId, Mechanic][]): void {
    const objects: Record<string, { MythicMobs: Mechanic[] }> = {};
    for (const [type, mechanic] of [
        object('mechanic', ['damage'], ['amount|a']),
        object('mechanic', ['skill'], ['skill|s', 'conditions=condition']),
        object('mechanic', ['aura'], ['components=auracomponent', 'ontick:metaskill']),
        object('targeter', ['PlayersInRadius', 'PIR'], ['radius|r', 'conditions=condition']),
        object('targeter', ['Self']),
        object('trigger', ['onTimer']),
        object('condition', ['incombat']),
        object('condition', ['health'], ['health|h', 'inclusive']),
        object('aigoal', ['meleeattack'], ['speed']),
        object('aitarget', ['players']),
        object('consumeeffect', ['sound'], ['sound']),
        object('auracomponent', ['shield'], ['amount']),
        ...others,
    ]) {
        (objects[type] ??= { MythicMobs: [] }).MythicMobs.push(mechanic);
    }
    useDatasets({ objects, enums }, { shipped: ['fileTypes', 'objectTypes'] });
}

// The module reads plain text: no document, no editor.
suite('Reading a mechanic line', () => {
    suiteSetup(() => useObjects());
    suiteTeardown(() => useDatasets());

    suite('The key above decides what the first word is', () => {
        test('each kind of key', () => {
            assert.strictEqual(read('Skills:\n- dam|age{a=1}'), 'object mechanic:damage');
            assert.strictEqual(read('Conditions:\n- incom|bat true'), 'object condition:incombat');
            assert.strictEqual(
                read('AIGoalSelectors:\n- melee|attack{speed=1}'),
                'object aigoal:meleeattack'
            );
            assert.strictEqual(read('AITargetSelectors:\n- play|ers'), 'object aitarget:players');
            assert.strictEqual(
                read('ConsumeEffects:\n- sou|nd{sound=a}'),
                'object consumeeffect:sound'
            );
        });

        test('the key is found above lines of other entries and comments', () => {
            assert.strictEqual(
                read('Mob:\n  Skills:\n  - damage{a=1}\n  # a comment\n\n  - sk|ill{s=x}'),
                'object mechanic:skill'
            );
        });

        test('under a key that holds no lines, the first word has no type', () => {
            const here = hereAt('Options:\n- dam|age{a=1}');
            assert.strictEqual(here?.lines, undefined);
            assert.strictEqual(read('Options:\n- dam|age{a=1}'), 'object -:damage');
            assert.strictEqual(here?.object?.mechanic, undefined);
        });

        test('with no key above, the first word has no type', () => {
            assert.strictEqual(read('- dam|age{a=1}'), 'object -:damage');
        });

        test('on the key itself there is no mechanic line', () => {
            assert.strictEqual(read('Skil|ls:\n- damage'), 'nothing');
        });

        test('the value of a key on its row holds no lines, but its objects are read', () => {
            const here = hereAt('Skills:\n- damage\nDisguise: player{sk|in=x}');
            assert.strictEqual(here?.key, 'Disguise');
            assert.strictEqual(here?.lines, undefined);
            assert.strictEqual(
                read('Skills:\n- damage\nDisguise: player{sk|in=x}'),
                'attribute -:player.skin'
            );
        });

        test('the line knows what the key above holds', () => {
            assert.strictEqual(hereAt('Mob:\n  Conditions:\n  - incombat|')?.lines, 'condition');
            assert.strictEqual(hereAt('Mob:\n  Conditions:\n  - incombat|')?.key, 'Conditions');
        });
    });

    suite('Targeters, triggers and inline conditions', () => {
        test('are read on every kind of line', () => {
            for (const key of ['Skills', 'Conditions', 'AIGoalSelectors']) {
                const line = `${key}:\n- x{a=1} @PIR{r=1} ~onTimer:20 ?incombat ?!incombat ?~!incombat`;
                const at = (word: string, inWord: number) => {
                    const offset = line.indexOf(word) + inWord;
                    return read(line.slice(0, offset) + '|' + line.slice(offset));
                };
                assert.strictEqual(at('@PIR', 2), 'object targeter:PIR', key);
                assert.strictEqual(at('~onTimer', 3), 'object trigger:onTimer', key);
                assert.strictEqual(at('?incombat', 3), 'object condition:incombat', key);
                assert.strictEqual(at('?!incombat', 3), 'object condition:incombat', key);
                assert.strictEqual(at('?~!incombat', 5), 'object condition:incombat', key);
            }
        });

        test('find what the dataset says about them', () => {
            const here = hereAt('Conditions:\n- incombat @P|IR{r=1}');
            assert.strictEqual(here?.object?.mechanic?.class, 'targeter-PlayersInRadius');
            const inline = hereAt('AIGoalSelectors:\n- meleeattack ?incomb|at');
            assert.strictEqual(inline?.object?.mechanic?.class, 'condition-incombat');
        });

        test('a targeter in a value', () => {
            assert.strictEqual(read('Skills:\n- skill{s=@Se|lf}'), 'object targeter:Self');
            assert.strictEqual(read('Skills:\n- skill{s=@PIR{r|=2}}'), 'attribute targeter:PIR.r');
        });

        test('words that are not objects are just the line', () => {
            assert.strictEqual(read('Skills:\n- damage{a=1} @Self 0.|5'), 'line');
            assert.strictEqual(read('Conditions:\n- incombat tr|ue'), 'line');
        });

        test('the words of a condition joined with && or ||', () => {
            assert.strictEqual(
                read('Conditions:\n- (incombat && heal|th{h=1}) true'),
                'object condition:health'
            );
            // The cursor is written with `|`, so it is placed by hand here.
            const text = 'Conditions:\n- incombat || health';
            const here = readMechanicLine(
                text,
                text.length - 2,
                (key) => linesOfKey[key],
                new NodeStore()
            );
            assert.strictEqual(here?.object?.type, 'condition');
            assert.strictEqual(here?.object?.name, 'health');
        });

        test('the objects of the entry before the cursor', () => {
            const objects = (textWithCursor: string) =>
                hereAt(textWithCursor)?.objects?.map(({ type, name }) => `${type}:${name}`);
            assert.deepStrictEqual(objects('Skills:\n- damage{a=1} @PIR{r=1} ~onTimer:20 |'), [
                'mechanic:damage',
                'targeter:PIR',
                'trigger:onTimer',
            ]);
            assert.deepStrictEqual(objects('Skills:\n- damage{a=1} ?incombat |'), [
                'mechanic:damage',
                'condition:incombat',
            ]);
            // Only the entry the cursor is in, over several rows.
            assert.deepStrictEqual(objects('Skills:\n- damage @Self\n- skill{s=x}\n  @PIR |'), [
                'mechanic:skill',
                'targeter:PIR',
            ]);
        });
    });

    suite('Conditions in a group after a sign', () => {
        test('are conditions, whatever the sign, and the sign alone is no object', () => {
            const signs = shippedSigns('condition');
            assert.ok(signs.length > 0);
            for (const sign of signs) {
                for (const group of ['(day && night)', '( day||night )', '((day) && (night))']) {
                    assert.deepStrictEqual(
                        objectsIn(`Skills:\n- damage{a=1} @Self ${sign}${group}`),
                        ['mechanic:damage', 'targeter:Self', 'condition:day', 'condition:night'],
                        sign + group
                    );
                }
            }
            assert.deepStrictEqual(objectsIn('Skills:\n- damage ?~(day)'), [
                'mechanic:damage',
                'condition:day',
            ]);
        });

        test('after the closing bracket, the line goes on', () => {
            assert.deepStrictEqual(
                objectsIn('Skills:\n- damage ?(day{x=1} && (night || day)) @Self junk ?incombat'),
                [
                    'mechanic:damage',
                    'condition:day',
                    'condition:night',
                    'condition:day',
                    'targeter:Self',
                    'condition:incombat',
                ]
            );
            assert.strictEqual(read('Skills:\n- damage ?(day) ju|nk'), 'line');
        });

        test('have their attributes', () => {
            assert.strictEqual(
                read('Skills:\n- damage ?(incombat && health{inclu|sive=true})'),
                'attribute condition:health.inclusive'
            );
        });

        test('in an inline skill, up to the next entry', () => {
            const entry = (group: string) =>
                objectsIn(`Skills:\n- skill{foo=[ - damage{a=1} ?${group} - heal{a=1} ]} @Self`);
            const expected = (...conditions: string[]) => [
                'mechanic:skill',
                'mechanic:damage',
                ...conditions,
                'mechanic:heal',
                'targeter:Self',
            ];
            assert.deepStrictEqual(
                entry('(day && night)'),
                expected('condition:day', 'condition:night')
            );
            // One that is not closed ends with its entry.
            assert.deepStrictEqual(entry('(day'), expected('condition:day'));
        });

        test('one that is not closed ends with its line', () => {
            assert.deepStrictEqual(objectsIn('Skills:\n- damage ?(day &&\n- heal'), [
                'mechanic:damage',
                'condition:day',
                'mechanic:heal',
            ]);
        });

        test('start with no sign: `!night` is a name', () => {
            assert.deepStrictEqual(objectsIn('Skills:\n- damage ?(!night || ?day)'), [
                'mechanic:damage',
                'condition:!night',
                'condition:?day',
            ]);
        });

        test('a group in a list of conditions holds conditions, and the signs count in it', () => {
            assert.deepStrictEqual(
                objectsIn('Conditions:\n- ( day && (night{x=1} || !day) ) true\n- (day @Self)'),
                [
                    'condition:day',
                    'condition:night',
                    'condition:!day',
                    'condition:day',
                    'targeter:Self',
                ]
            );
        });
    });

    suite('Attributes', () => {
        test('the name or the value of an attribute', () => {
            assert.strictEqual(
                read('Skills:\n- damage{am|ount=1}'),
                'attribute mechanic:damage.amount'
            );
            assert.strictEqual(
                read('Skills:\n- damage{amount=1|0}'),
                'value mechanic:damage.amount'
            );
            assert.strictEqual(
                read('Skills:\n- damage{amount=1;a|=2} @Self'),
                'attribute mechanic:damage.a'
            );
        });

        test('B20: a space after `;`', () => {
            assert.strictEqual(
                read('Conditions:\n- health{h=1; incl|usive=true}'),
                'attribute condition:health.inclusive'
            );
            assert.strictEqual(
                read('Conditions:\n- health{h=1; inclusive=tr|ue}'),
                'value condition:health.inclusive'
            );
        });

        test('find what the dataset says about them', () => {
            const here = hereAt('Skills:\n- damage{a|=1}');
            assert.deepStrictEqual(here?.attribute?.attribute?.name, ['amount', 'a']);
        });

        test('a value with a quote, braces or a list', () => {
            assert.strictEqual(
                read('Skills:\n- skill{s="a;b}c";a|=1}'),
                'attribute mechanic:skill.a'
            );
            assert.strictEqual(
                read('Skills:\n- skill{s=<caster.var.{x}>;a|=1}'),
                'attribute mechanic:skill.a'
            );
            assert.strictEqual(read('Skills:\n- skill{s=a,b,|c}'), 'value mechanic:skill.s');
        });

        test('after the braces, the line goes on', () => {
            assert.strictEqual(read('Skills:\n- damage{a=1} @PIR{r=1} |'), 'line');
        });
    });

    suite('Unfinished lines', () => {
        test('a name being written', () => {
            assert.strictEqual(read('Skills:\n- dam|'), 'object mechanic:dam');
            assert.strictEqual(read('Skills:\n- |'), 'object mechanic:');
            assert.strictEqual(read('Skills:\n-|'), 'object mechanic:');
            assert.strictEqual(read('Skills:\n- damage{a=1} @|'), 'object targeter:');
        });

        test('an attribute being written', () => {
            assert.strictEqual(read('Skills:\n- damage{|'), 'attribute mechanic:damage.');
            assert.strictEqual(read('Skills:\n- damage{a=1;|'), 'attribute mechanic:damage.');
            assert.strictEqual(read('Skills:\n- damage{a=|'), 'value mechanic:damage.a');
            assert.strictEqual(read('Skills:\n- damage{a=1,|'), 'value mechanic:damage.a');
        });

        test('an unclosed line does not hold the lines below', () => {
            assert.strictEqual(read('Skills:\n- damage{a=1\n- sk|ill'), 'object mechanic:skill');
        });

        test('lines over several rows', () => {
            const line = 'Skills:\n- damage{\n    amount=1;\n    a=2\n  } @Self';
            const at = (word: string) => {
                const offset = line.indexOf(word) + 1;
                return read(line.slice(0, offset) + '|' + line.slice(offset));
            };
            assert.strictEqual(at('a=2'), 'attribute mechanic:damage.a');
            assert.strictEqual(at('amount'), 'attribute mechanic:damage.amount');
            assert.strictEqual(at('@Self'), 'object targeter:Self');
        });

        test('Windows line ends', () => {
            assert.strictEqual(
                read('Skills:\r\n- damage{\r\n    a|=2\r\n  }'),
                'attribute mechanic:damage.a'
            );
        });
    });

    suite('Lists in a value', () => {
        // `ontick` takes a `metaskill`, which draws from every metaskill while the Datasets say so.
        suiteSetup(() => useObjects(shippedComposedEnums((name) => name === 'metaskill')));
        suiteTeardown(() => useObjects());

        test('a list of conditions holds conditions', () => {
            assert.strictEqual(
                read('Skills:\n- skill{conditions=[\n  - incom|bat true\n  - health{h=1}\n]}'),
                'object condition:incombat'
            );
            assert.strictEqual(
                read('Skills:\n- skill{conditions=[ - incombat true - health{h|=1} ]}'),
                'attribute condition:health.h'
            );
            assert.strictEqual(
                read('Conditions:\n- incombat @PIR{conditions=[ - heal|th ]}'),
                'object condition:health'
            );
        });

        test('a list of aura components holds aura components', () => {
            assert.strictEqual(
                read('Skills:\n- aura{components=[ - shi|eld{amount=1} ]}'),
                'object auracomponent:shield'
            );
            assert.strictEqual(
                read('Skills:\n- aura{components=[ - shield{amo|unt=1} ]}'),
                'attribute auracomponent:shield.amount'
            );
        });

        test('a list of metaskills holds mechanics', () => {
            assert.strictEqual(
                read('Skills:\n- aura{ontick=[ - dam|age{a=1} ]}'),
                'object mechanic:damage'
            );
            assert.strictEqual(
                read('Skills:\n- aura{ontick=[ - damage{a=1} @Se|lf ]; components=[]}'),
                'object targeter:Self'
            );
        });

        test('a list of an attribute that no Dataset knows holds mechanics', () => {
            assert.strictEqual(
                read('Conditions:\n- incombat @PIR{foo=[ - dam|age{a=1} @Self ]}'),
                'object mechanic:damage'
            );
            assert.strictEqual(
                read('Skills:\n- nothing{foo=[ - dam|age{a=1} @Self ]}'),
                'object mechanic:damage'
            );
        });

        test('the list of a known attribute that holds no lines holds no Object type', () => {
            assert.strictEqual(
                read('Conditions:\n- incombat @PIR{r=[ - dam|age{a=1} ]}'),
                'object -:damage'
            );
        });

        test('after the list, the value and the line go on', () => {
            assert.strictEqual(
                read('Skills:\n- aura{ontick=[ - damage{a=1} ]; compo|nents=[]}'),
                'attribute mechanic:aura.components'
            );
            assert.strictEqual(
                read('Skills:\n- aura{ontick=[ - damage{a=1} ]} @Se|lf'),
                'object targeter:Self'
            );
        });
    });

    suite('skill: names', () => {
        test('are of the skill mechanic, and name a metaskill', () => {
            const here = hereAt('Skills:\n- skill:Fire|ball{s=1}');
            assert.strictEqual(here?.object?.name, 'skill:Fireball');
            assert.strictEqual(here?.object?.mechanic?.class, 'mechanic-skill');
            assert.strictEqual(here?.object?.metaskill, 'Fireball');
            assert.strictEqual(
                read('Skills:\n- skill:Fire-ball{s|=1}'),
                'attribute mechanic:skill:Fire-ball.s'
            );
            assert.strictEqual(
                hereAt('Skills:\n- skill:Fireball{s|=1}')?.attribute?.attribute?.name[0],
                'skill'
            );
        });

        test('a metaskill that is a Lambda Mechanic is named, and its mechanic is the Lambda', () => {
            useObjects({}, object('mechanic', ['skill:Lambda']));
            const here = hereAt('Skills:\n- meta:Lam|bda');
            assert.strictEqual(here?.object?.metaskill, 'Lambda');
            assert.strictEqual(here?.object?.lambda, true);
            assert.strictEqual(here?.object?.mechanic?.class, 'mechanic-skill:Lambda');
            assert.strictEqual(hereAt('Skills:\n- skill:Fire|ball')?.object?.lambda, undefined);
        });

        test('a plain mechanic names no metaskill', () => {
            assert.strictEqual(hereAt('Skills:\n- dam|age')?.object?.metaskill, undefined);
        });
    });

    test('the place of the name under the cursor', () => {
        const text = 'Skills:\n- damage{amount=1} @PIR';
        const object = readMechanicLine(
            text,
            text.indexOf('PIR') + 1,
            (key) => linesOfKey[key],
            new NodeStore()
        )?.object;
        assert.deepStrictEqual([object?.start, object?.end], [text.indexOf('PIR'), text.length]);
        const attribute = readMechanicLine(
            text,
            text.indexOf('amount'),
            (key) => linesOfKey[key],
            new NodeStore()
        )?.attribute;
        assert.deepStrictEqual(
            [attribute?.start, attribute?.end],
            [text.indexOf('amount'), text.indexOf('=')]
        );
    });
});

suite('The inline skill that a condition casts', () => {
    // `strike` takes a `metaskill`, which draws from every metaskill while the Datasets say so.
    suiteSetup(() =>
        useObjects({
            ...shippedComposedEnums((name) => name === 'metaskill'),
            conditionaction: {
                values: { strike: { argument: { type: 'enum', enum: 'metaskill' } }, grow: {} },
            } as unknown as NonNullable<Datasets['enums']>[string],
        })
    );
    suiteTeardown(() => useDatasets());

    test('is read after the actions that the Datasets say take a metaskill', () => {
        assert.strictEqual(
            read('Conditions:\n- incombat strike [ - dam|age{a=1} ]'),
            'object mechanic:damage'
        );
        assert.strictEqual(read('Conditions:\n- incombat grow [ - dam|age ]'), 'line');
        assert.strictEqual(read('Conditions:\n- incombat cast [ - dam|age ]'), 'line');
    });

    test('its lines are mechanics, and those after it conditions again', () => {
        const at = (rest: string) =>
            hereAt(`Conditions:\n- ( incombat strike [ - damage{a=1} ${rest}`);
        assert.deepStrictEqual([at('|')?.lines, at('|')?.list?.isCast], ['mechanic', true]);
        assert.strictEqual(at('<#> - da|mage ]')?.lines, 'mechanic');
        assert.deepStrictEqual([at('] |')?.lines, at('] |')?.list], ['condition', undefined]);
        assert.strictEqual(at('] && hea|lth{h=1} )')?.object?.type, 'condition');
    });

    test('one that is not closed ends with its line', () => {
        assert.strictEqual(
            read('Conditions:\n- incombat strike [\n    - damage\n- heal|th'),
            'object condition:health'
        );
    });

    test('is read while the parentheses that join the conditions are not written yet', () => {
        const line = 'Conditions:\n- incombat && health strike [ - damage ]';
        assert.strictEqual(read(line.replace('dam', 'dam|')), 'object mechanic:damage');
        assert.deepStrictEqual(objectsIn(line), ['condition:incombat']);
    });

    test('takes no longer when one row has many entries or many words', () => {
        const entries = ' - damage{a=1}'.repeat(15_000);
        assertQuick(() => objectsIn(`Conditions:\n- incombat strike [${entries} ]`));
        assertQuick(() => objectsIn(`Conditions:\n- incombat${' strike ['.repeat(15_000)}`));
    });
});

// Only the Schema of a file type says which keys hold lines; the extension runs on its data here.
suite('An entry of an inline skill after `<#>`', () => {
    suiteSetup(() => useObjects(shippedComposedEnums((name) => name === 'metaskill')));
    suiteTeardown(() => useDatasets());

    /** The objects of the inline skill of an `aura` with these rows in its brackets. */
    const objectsOf = (...rows: string[]) => {
        const text = `a:\n  Skills:\n  - aura{ontick=[${rows.join('\n    ')}]}`;
        const objects = objectsIn(text);
        assert.strictEqual(objects.shift(), 'mechanic:aura');
        return objects.map((name) => name.replace('mechanic:', ''));
    };

    test('has no objects, first, in the middle and last', () => {
        for (const out of ['<#> - x{a=1}', '<#>- x{a=1}', '<#>   -x{a=1} @Self']) {
            assert.deepStrictEqual(objectsOf(` ${out} - y{b=2} - z `), ['y', 'z'], out);
            assert.deepStrictEqual(objectsOf(` - y{b=2} ${out} - z `), ['y', 'z'], out);
            assert.deepStrictEqual(objectsOf(` - y{b=2} - z ${out} `), ['y', 'z'], out);
            assert.deepStrictEqual(objectsOf(` ${out} ${out} - z ${out}`), ['z'], out);
        }
    });

    test('has none over several rows', () => {
        for (const out of [['<#> - x{a=1}'], ['<#>', '- x{a=1;', '  b=2}', '  @Self']]) {
            assert.deepStrictEqual(objectsOf('', ...out, '- y{b=2}', '- z', ''), ['y', 'z']);
            assert.deepStrictEqual(objectsOf('', '- y{b=2}', ...out, '- z', ''), ['y', 'z']);
            assert.deepStrictEqual(objectsOf('', '- y{b=2}', '- z', ...out, ''), ['y', 'z']);
        }
    });

    test('goes on after a dash in its braces or in quotes', () => {
        for (const out of ['x{a=b - c}', 'x{s=[ - v - w{b=1} ]} @Self', 'x "b - c"', "x:'b-c'"]) {
            assert.deepStrictEqual(objectsOf(` - y <#> - ${out} - z `), ['y', 'z'], out);
        }
    });

    test('ends at any other dash, and where the brackets of the skill close', () => {
        assert.deepStrictEqual(objectsOf(' <#> - skill:My-Skill @Self - z '), [
            'targeter:Self',
            'z',
        ]);
        const text = 'a:\n  Skills:\n  - aura{ontick=[ <#> - x{a=[b} ]} @Self\n  - y';
        assert.deepStrictEqual(objectsIn(text), ['mechanic:aura', 'targeter:Self', 'mechanic:y']);
    });

    test('ends with its line where the skill does not close', () => {
        for (const next of ['\n  - y', '\n  Conditions:\n  - y']) {
            const objects = objectsIn(`a:\n  Skills:\n  - aura{ontick=[ <#> - x{a=1${next}`);
            assert.strictEqual(objects.length, 2);
            assert.match(objects[1], /:y$/);
        }
        assert.deepStrictEqual(objectsIn('a:\n  Skills:\n  - aura{ontick=[ <#>\n  - y'), [
            'mechanic:aura',
            'mechanic:y',
        ]);
    });

    test('is read where MythicMobs reads it: a tab or a blank row is in the way', () => {
        assert.deepStrictEqual(objectsOf(' <#>\t- x{a=1} - z '), ['x', 'z']);
        assert.deepStrictEqual(objectsOf('', '<#> - x{a=1}', '', '- z', ''), ['x', 'z']);
        // A blank row that is last, or before the `<#>`, does nothing.
        assert.deepStrictEqual(objectsOf('', '- y', '', '<#> - x{a=1}', '', ''), ['y']);
    });

    test('is one in an inline skill alone', () => {
        const conditions = 'a:\n  Skills:\n  - skill{conditions=[ <#> - x{a=1} - y ]}';
        assert.deepStrictEqual(objectsIn(conditions), [
            'mechanic:skill',
            'condition:x',
            'condition:y',
        ]);
        assert.deepStrictEqual(objectsIn('a:\n  Skills:\n  - y <#> x{a=1}'), [
            'mechanic:y',
            'mechanic:x',
        ]);
    });

    test('takes no longer when one row has many', () => {
        assertQuick(() =>
            assert.deepStrictEqual(objectsOf(`${' <#> - x{a=1}'.repeat(15_000)} - y `), ['y'])
        );
    });

    test('gives the cursor nothing', () => {
        const line = 'Skills:\n- aura{ontick=[ - y <#> - damage{amount=1} @Self - damage{a=1} ]}';
        for (const at of ['dam|', 'dam|age{am', 'damage{am|ount=', '@Se|']) {
            const here = hereAt(line.replace(splitCursor(at).text, at));
            assert.deepStrictEqual(here, { key: 'Skills', lines: 'mechanic', on: 'line' }, at);
        }
        assert.strictEqual(read(line.replace('{a=1}', '{a|=1}')), 'attribute mechanic:damage.a');
    });
});

// MythicMobs pairs the `"` of a line first, then each `'` that is in none of those texts.
suite('A text in quotes on a Mechanic line', () => {
    suiteSetup(() => useObjects(shippedComposedEnums((name) => name === 'metaskill')));
    suiteTeardown(() => useDatasets());

    /**
     * The objects of an entry and the attributes written in their braces, such as `m='a;b'` with
     * the value `a;b`: both as the text at their places.
     */
    function said(entry: string) {
        const text = `a:\n  Skills:\n  - ${entry}\n  - last`;
        const lineKeys = (lines: ObjectTypeId) => (lines === 'mechanic' ? ['Skills'] : []);
        const { attributes } = fileTextOf(text, { lineKeys }, new NodeStore());
        const objects = objectsIn(text);
        assert.strictEqual(objects.pop(), 'mechanic:last', entry);
        return {
            objects,
            written: attributes.flatMap(({ attributes }) =>
                attributes.map(({ nameStart, end }) => text.substring(nameStart, end))
            ),
            values: attributes.flatMap(({ attributes }) => attributes.map(({ value }) => value)),
        };
    }
    const MESSAGE = ['mechanic:message', 'targeter:self'];

    test('in `\'` or in `"` holds no object, attribute or end of a value', () => {
        for (const quote of ["'", '"']) {
            for (const [text, after = ''] of [
                ['a} @b c'],
                ['a;b=c', ';x=1'],
                ['a;m=b'],
                ['Hi [there'],
                ['Hi {there'],
                ['Hi ]} there'],
            ]) {
                const value = `${quote}${text}${quote}`;
                assert.deepStrictEqual(
                    said(`message{m=${value}${after}} @self`),
                    {
                        objects: MESSAGE,
                        written: [`m=${value}`, ...(after ? ['x=1'] : [])],
                        values: [text, ...(after ? ['1'] : [])],
                    },
                    value
                );
            }
        }
    });

    test('is in `"` first: a `\'` in it is a letter, and a `"` in `\'` can be of one', () => {
        assert.deepStrictEqual(said(`message{m="don't"} @self`), {
            objects: MESSAGE,
            written: [`m="don't"`],
            values: ["don't"],
        });
        assert.deepStrictEqual(said(`message{m='a "b;c" d';x="it's"} @self`), {
            objects: MESSAGE,
            written: [`m='a "b;c" d'`, `x="it's"`],
            values: ['a "b;c" d', "it's"],
        });
        // The `"` pair up, so the `'` before them has no partner.
        assert.deepStrictEqual(said(`message{m='a "b';x="c;y=2} @self`), {
            objects: MESSAGE,
            written: [`m='a "b';x="c`, 'y=2'],
            values: [`'a "b';x="c`, '2'],
        });
    });

    test('is all that is after a `"` with no partner, where a `\'` has none either', () => {
        for (const entry of [
            `message{m=don't;x="it's; m=this} @self`,
            `message{m='a "b' c;m=1} @nope`,
            `message{m='a " b;c';x=1} @self`,
            `'message{m=don''t;x="it''s; m=this} @self'`,
            String.raw`"message{m=don't;x=\"it's; m=this} @self"`,
        ]) {
            const nothing = { objects: ['mechanic:message'], written: [], values: [] };
            assert.deepStrictEqual(said(entry), nothing, entry);
        }
        assert.deepStrictEqual(said(`message{m='a';x=don't} @self "it's`), {
            objects: MESSAGE,
            written: [`m='a'`, `x=don't`],
            values: ['a', "don't"],
        });
    });

    test("starts at no `'` with no partner on its line, which is a letter", () => {
        assert.deepStrictEqual(said("message{m=don't} @self"), {
            objects: MESSAGE,
            written: ["m=don't"],
            values: ["don't"],
        });
        assert.deepStrictEqual(said("message{m='a;x=1} @self"), {
            objects: MESSAGE,
            written: ["m='a", 'x=1'],
            values: ["'a", '1'],
        });
        // Neither the next entry nor a comment has the partner.
        assert.deepStrictEqual(
            said("message{m=don't;x=1} @self # it's\n  - message{m=don't} @self").objects,
            [...MESSAGE, ...MESSAGE]
        );
    });

    test('is taken without its quotes where it is a whole value, and only there', () => {
        for (const [value, read] of [
            [`'a'`, 'a'],
            [`'a "b" c'`, 'a "b" c'],
            [`"a 'b' c"`, "a 'b' c"],
            [`'a' or 'b'`, `'a' or 'b'`],
            [`"a" or "b"`, `"a" or "b"`],
            [`'a' "b" 'c'`, `'a' "b" 'c'`],
            [`'a "b' or 'c" d'`, `a "b' or 'c" d`],
            [`''`, ''],
        ]) {
            assert.deepStrictEqual(said(`message{m=${value}} @self`).values, [read], value);
        }
        assert.deepStrictEqual(said(`'message{m=''a'' or ''b''} @self'`).values, [`'a' or 'b'`]);
    });

    test('goes on over attributes and rows', () => {
        assert.deepStrictEqual(said("message{m=don't;x=it's} @self"), {
            objects: MESSAGE,
            written: ["m=don't;x=it's"],
            values: ["don't;x=it's"],
        });
        const rows = "message{\n      m='a; # b\n      - x=1} @b';\n      x=2} @self";
        assert.deepStrictEqual(said(rows).objects, MESSAGE);
        assert.deepStrictEqual(said(rows).values[1], '2');
    });

    test("in an entry in YAML's quotes ends as it says there", () => {
        for (const quote of ["''", '"']) {
            assert.deepStrictEqual(said(`'message{m=${quote}a;b=c${quote};x=1} @self'`), {
                objects: MESSAGE,
                written: [`m=${quote}a;b=c${quote}`, 'x=1'],
                values: ['a;b=c', '1'],
            });
        }
        for (const quote of ["'", String.raw`\"`]) {
            assert.deepStrictEqual(said(`"message{m=${quote}a;b=c${quote};x=1} @self"`), {
                objects: MESSAGE,
                written: [`m=${quote}a;b=c${quote}`, 'x=1'],
                values: ['a;b=c', '1'],
            });
        }
        assert.deepStrictEqual(said("'message{m=don''t;x=1} @self'"), {
            objects: MESSAGE,
            written: ["m=don''t", 'x=1'],
            values: ["don't", '1'],
        });
        // Without the quotes of YAML, `''` is a text with nothing in it.
        assert.deepStrictEqual(said("message{m='';x=it's} @self"), {
            objects: MESSAGE,
            written: ["m=''", "x=it's"],
            values: ['', "it's"],
        });
    });

    test('is in one entry of an inline list', () => {
        assert.deepStrictEqual(said("aura{ontick=[ - message{m='x - y{a=1} z'} @self ]}"), {
            objects: ['mechanic:aura', ...MESSAGE],
            written: ["m='x - y{a=1} z'", "ontick=[ - message{m='x - y{a=1} z'} @self ]"],
            values: ['x - y{a=1} z', "[ - message{m='x - y{a=1} z'} @self ]"],
        });
    });

    test("in `'` in a name is a part of it", () => {
        assert.deepStrictEqual(
            said("aura{ontick=[ - 'message{m=Hi} @self' - skill:'A - B' ]}").objects,
            ['mechanic:aura', "mechanic:'message{m=Hi} @self'", "mechanic:skill:'A - B'"]
        );
    });

    test('hides a dash or a `]` from the entry that a `<#>` comments out', () => {
        const entries = "- y <#> - x 'b - c ]' @Self - z";
        assert.deepStrictEqual(said(`aura{ontick=[ ${entries} ]}`).objects, [
            'mechanic:aura',
            'mechanic:y',
            'mechanic:z',
        ]);
    });

    test('is read at the cursor as in the whole file', () => {
        for (const quote of ["'", '"']) {
            const at = (rest: string) => read(`Skills:\n- damage{m=${quote}a;b} @c d${rest}`);
            assert.strictEqual(at(`${quote};a|=1} @self`), 'attribute mechanic:damage.a');
            assert.strictEqual(at(`${quote};a=1} @se|lf`), 'object targeter:self');
            assert.strictEqual(at(` e|f${quote};a=1} @self`), 'value mechanic:damage.m');
            // The partner is on a row below.
            assert.strictEqual(
                at(` e|f # it's\n    g${quote};a=1} @self`),
                'value mechanic:damage.m'
            );
        }
        const words = "Skills:\n- damage{m='One, Tw|o';a=1}";
        assert.strictEqual(hereAt(words)?.valueWordStart, words.indexOf('Tw|o'));
        const first = "Skills:\n- 'damage{m=''O|ne'';a=1}'";
        assert.strictEqual(hereAt(first)?.valueWordStart, first.indexOf('O|ne'));
        // While it is typed, with no partner yet.
        assert.strictEqual(
            read("Skills:\n- damage{m='a;a|=1} @self"),
            'attribute mechanic:damage.a'
        );
        assert.strictEqual(read("Skills:\n- damage{m='a} @se|lf\n- it's"), 'object targeter:self');
    });

    test('takes no longer when a line has many', () => {
        const texts = " 'a; b'".repeat(15_000);
        assertQuick(() => said(`message{m=${texts}} @self`));
        assertQuick(() => said(`message ${texts} @self`));
        assertQuick(() => said(`message{m=${"'".repeat(15_001)}} @self`));
    });
});

suite('The keys that hold lines', () => {
    suiteSetup(() => useDatasets({}, { shipped: ['objectTypes'] }));
    suiteTeardown(() => useDatasets());

    /** A file type whose Schema has one key of mechanic lines. */
    const typed = {
        lineKeys: (lines: ObjectTypeId) => (lines === 'mechanic' ? ['OnlySchema'] : []),
    };

    test('in a file with a type, only its Schema counts', () => {
        assert.deepStrictEqual(keysOfLines(typed, 'mechanic'), ['OnlySchema']);
        assert.strictEqual(linesOfKeys(typed)('OnlySchema'), 'mechanic');
        assert.strictEqual(linesOfKeys(typed)('Skills'), undefined);
    });

    test('in a file with no type, no key holds lines', () => {
        for (const lines of datasetsInUse().objectTypes.ids()) {
            assert.deepStrictEqual(keysOfLines(undefined, lines), [], lines);
        }
        for (const key of ['Skills', 'Conditions', 'AIGoalSelectors', 'OnlySchema']) {
            assert.strictEqual(linesOfKeys(undefined)(key), undefined, key);
        }
    });
});
