import * as assert from 'assert';

import { splitCursor } from '../cursorMarker';
import { assertQuick, blankRows } from '../quick';
import { addEnumDataset } from '../../../src/core/datasets/composedEnums';
import { setConditionActions } from '../../../src/core/datasets/conditionActions';
import { convertSchema } from '../../../src/core/datasets/schemaConversion';
import { ScribeMechanicHandler } from '../../../src/core/datasets/ScribeMechanic';
import { getScribeEnumHandler } from '../../../src/core/datasets/ScribeEnum';
import {
    initializeMetaKeywords,
    initializePlaceholders,
} from '../../../src/core/datasets/ScribePlaceholder';
import type { EnumValues } from '../../../src/core/datasets/types/Enum';
import type { Attribute } from '../../../src/core/datasets/types/Attribute';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { setFileTypes } from '../../../src/core/fileType';
import {
    findLinkAt,
    findLinks,
    isBuiltInName,
    isLink,
    isNamed,
    Link,
    LinkFileType,
} from '../../../src/core/links';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { nodeFileType } from '../nodeFileType';
import {
    shippedBuiltInNames,
    shippedDatasets,
    useShippedComposedEnums,
    useShippedFileTypes,
    useShippedObjectTypes,
} from '../shippedDatasets';

const description = '';

function fileType(key: string, data: SchemaDataset = {}): LinkFileType {
    const lineKeys: Record<string, string[]> = {
        mechanic: ['Skills'],
        condition: ['Conditions'],
    };
    return {
        key,
        schema: convertSchema(key, data, {
            getSchema: () => ({}),
            getEnum: () => undefined,
            getMobVariables: () => ({}),
        }),
        lineKeys: (lines) => lineKeys[lines] ?? [],
    };
}

/**
 * Each Link as `<where> <kinds of Node> <name>`, its kinds joined by `|`, after checking that its place
 * holds the name.
 */
function links(type: LinkFileType, ...lines: string[]): string[] {
    const text = lines.join('\n');
    return findLinks(text, type, new NodeStore()).map(({ kind, nodeKinds, name, start, end }) => {
        assert.strictEqual(text.substring(start, end), name);
        return `${kind} ${nodeKinds.join('|')} ${name}`;
    });
}

/** The Link at the `|` in the text, as `<kinds of Node> <name>`. */
function linkAt(type: LinkFileType, textWithCursor: string): string | undefined {
    const { text, offset } = splitCursor(textWithCursor);
    const link = findLinkAt(text, offset, type, new NodeStore());
    if (link) {
        assert.strictEqual(text.substring(link.start, link.end), link.name);
    }
    return link && `${link.nodeKinds.join('|')} ${link.name}`;
}

// The module reads plain text: no document, no editor.
suite('Links', () => {
    // A name is a kind of Node while the Datasets in use say so.
    suiteSetup(() => useShippedFileTypes());
    // So is a name an Object type, with a registry for its Mechanics.
    suiteSetup(() => useShippedObjectTypes());
    // An Enum draws from Nodes while the Datasets in use say so.
    useShippedComposedEnums();

    suite('Options', () => {
        const mob = fileType('mob', {
            Skill: { type: 'enum', enum: 'metaskill', description },
            Set: { type: 'enum', enum: 'equipmentset', description },
            Base: { type: 'enum', enum: 'mythicitem', description },
            Material: { type: 'enum', enum: 'item', description },
            Head: { type: 'enum', enum: 'block', description },
            Spells: { type: 'list', of: 'spell', description },
            Cost: { type: 'list', of: 'reagent', description },
            Mount: { type: 'enum', enum: 'mob', description },
            Template: { type: 'csv', of: 'mob', template: true, description },
            Parents: { type: 'list', of: 'mob', template: true, description },
            Type: { type: 'csv', of: 'mob', description },
            Stats: { type: 'list', of: 'stat', description },
            Color: { type: 'enum', enum: 'color', description },
            Pairs: {
                type: 'list',
                description,
                parts: [
                    { type: 'integer', description },
                    { type: 'enum', enum: 'mob', description },
                ],
            },
            Buttons: {
                type: 'section',
                description,
                keys: {
                    '<name>': {
                        type: 'section',
                        description,
                        keys: { Skill: { type: 'enum', enum: 'metaskill', description } },
                    },
                },
            },
        });

        test('an option that names one thing', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Mount: Zed', '  Set: "Iron"'), [
                'option mob Zed',
                'option equipmentset Iron',
            ]);
        });

        test('the Composed Enum of an option says which kind of Node it names', () => {
            assert.deepStrictEqual(
                links(mob, 'a:', '  Base: Sword', '  Head: Ore', '  Spells:', '  - Fire'),
                ['option item Sword', 'option item Ore', 'option metaskill Fire']
            );
            assert.deepStrictEqual(links(mob, 'a:', '  Material: STONE', '  Color: RED'), [
                'option item STONE',
            ]);
        });

        test('a reagent name is found, whether or not a file defines it', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Cost:', '  - HEALTH 5'), [
                'option reagent HEALTH',
            ]);
        });

        test('the templates of a Node', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Template: A, B'), [
                'template mob A',
                'template mob B',
            ]);
        });

        test('an Option holds templates when its Schema says `template`, whatever its name', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Parents:', '  - A', '  Mount: B'), [
                'template mob A',
                'option mob B',
            ]);
            const stat = fileType('stat', {
                Template: { type: 'csv', of: 'stat', description },
            });
            assert.deepStrictEqual(links(stat, 'a:', '  Template: A'), ['option stat A']);
        });

        test("a template names a Node of the file's own File type, whatever the Enum of its Option", () => {
            const item = fileType('item', {
                Template: { type: 'csv', of: 'mob', template: true, description },
                Parents: { type: 'list', template: true, description },
            });
            assert.deepStrictEqual(links(item, 'a:', '  Template: A', '  Parents:', '  - B'), [
                'template item A',
                'template item B',
            ]);
        });

        test('several values separated by commas', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Type: A,B , C'), [
                'option mob A',
                'option mob B',
                'option mob C',
            ]);
        });

        test('a list ends at the next key, and a comment does not end it', () => {
            const found = links(
                mob,
                'a:',
                '  Stats:',
                '  - HEALTH 5',
                '  # - NOT',
                '',
                '  - ARMOR 2',
                '  Skill: X # Y',
                '  - NO'
            );
            assert.deepStrictEqual(found, [
                'option stat HEALTH',
                'option stat ARMOR',
                'option metaskill X',
            ]);
        });

        test('a list on one line', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Stats: [HEALTH, ARMOR 2]'), [
                'option stat HEALTH',
                'option stat ARMOR',
            ]);
            assert.deepStrictEqual(links(mob, 'a:', '  Stats: []'), []);
        });

        test('the parts of a line', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Pairs:', '  - 5 Boss', '  - 3'), [
                'option mob Boss',
            ]);
            assert.deepStrictEqual(links(mob, 'a:', '  Pairs:', '  - 5{a=1; b=2} Boss'), [
                'option mob Boss',
            ]);
        });

        test('an option in a section below a chosen name', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Buttons:', '    first:', '      Skill: Y'), [
                'option metaskill Y',
            ]);
        });

        test('a word names the kinds of the longest prefix it starts with, whatever the order of the parts', () => {
            addEnumDataset(getScribeEnumHandler(), 'mountorstat', {
                parts: [
                    { source: 'nodes', fileType: 'mob' },
                    { source: 'nodes', fileType: 'stat', prefix: 'stat.' },
                ],
            });
            const rider = fileType('mob', {
                Bound: { type: 'list', of: 'mountorstat', description },
            });
            assert.deepStrictEqual(links(rider, 'a:', '  Bound:', '  - stat.Power', '  - Zed'), [
                'option stat Power',
                'option mob Zed',
            ]);
        });

        test('an Enum that no Dataset has names nothing, even with the name of a kind of Node', () => {
            assert.strictEqual(getScribeEnumHandler().getEnum('talenttree'), undefined);
            const tree = fileType('mob', {
                Tree: { type: 'enum', enum: 'talenttree', description },
            });
            assert.deepStrictEqual(links(tree, 'a:', '  Tree: Warrior'), []);
        });

        test('a placeholder, nothing or an unknown option is no Link', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Skill: <skill.x>', '  Set:'), []);
            assert.deepStrictEqual(links(mob, 'a:', '  Unknown: A'), []);
        });

        test('each Node of the text', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  Mount: B', 'b:', '  Mount: A'), [
                'option mob B',
                'option mob A',
            ]);
        });
    });

    suite('Options, as the Bundled copy writes their Schemas', () => {
        const shipped = (key: string) => fileType(key, shippedDatasets().schemas[key]);

        test('the first word of an entry of `Drops` names an item or a droptable', () => {
            const drops = ['option item|droptable exp', 'option item|droptable MyTable'];
            assert.deepStrictEqual(
                links(shipped('mob'), 'a:', '  Drops:', '  - exp 10', '  - MyTable 1'),
                drops
            );
            assert.deepStrictEqual(
                links(shipped('droptable'), 'a:', '  Drops:', '  - exp 10', '  - MyTable 1'),
                drops
            );
        });

        test('so do the `Drops` of a furniture, a custom block and an achievement', () => {
            const drops = (key: string, section: string) =>
                links(shipped(key), 'a:', `  ${section}:`, '    Drops:', '    - MyTable 1');
            assert.deepStrictEqual(drops('item', 'Furniture'), ['option item|droptable MyTable']);
            assert.deepStrictEqual(drops('item', 'CustomBlock'), ['option item|droptable MyTable']);
            assert.deepStrictEqual(drops('achievement', 'Reward'), [
                'option item|droptable MyTable',
            ]);
        });

        test('a reagent bound names a stat after `stat.`, and a number names nothing', () => {
            assert.deepStrictEqual(
                links(shipped('reagent'), 'Mana:', '  MinValue: stat.Strength', '  MaxValue: 12'),
                ['option stat Strength']
            );
        });

        test('an entry of `Bindings` names a slot, then a spell', () => {
            assert.deepStrictEqual(
                links(
                    shipped('archetype'),
                    'Mage:',
                    '  Bindings:',
                    '  - 1 Fireball',
                    '  - 2 Frost'
                ),
                ['option metaskill Fireball', 'option metaskill Frost']
            );
        });
    });

    suite('Mechanic lines', () => {
        const skills = fileType('metaskill');

        /** Checks that the attributes of mechanic lines link to what is between `«` and `»`, and no more. */
        function assertAttributeLinks(...marked: string[]) {
            const rows = ['a:', '  Skills:', ...marked].join('\n');
            const text = rows.replace(/[«»]/g, '');
            const found = findLinks(text, skills, new NodeStore()).filter(
                ({ kind }) => kind === 'attribute'
            );
            assert.strictEqual(
                found.reduceRight(
                    (read, { start, end }) =>
                        `${read.slice(0, start)}«${read.slice(start, end)}»${read.slice(end)}`,
                    text
                ),
                rows
            );
        }

        suiteSetup(async () => {
            const enums = getScribeEnumHandler();
            ['mob', 'reagent', 'spell', 'stat'].forEach((name) => enums.addLambdaEnum(name, []));
            enums.addLambdaEnum('color', ['RED', 'BLUE']);
            const attribute = (name: string, enumName?: string) => ({
                name: [name],
                description,
                default_value: '',
                ...(enumName ? { type: 'enum' as const, enum: enumName } : {}),
            });
            const listAttribute = (name: string, of: string) => ({
                ...attribute(name),
                type: 'list' as const,
                of,
            });
            const mechanic = (name: string, attributes: Attribute[]) =>
                ScribeMechanicHandler.registry.mechanic.addMechanic({
                    plugin: 'MythicMobs',
                    class: name,
                    name: [name],
                    description,
                    link: '',
                    attributes,
                });
            await mechanic('summon', [attribute('mob', 'mob'), attribute('amount')]);
            await mechanic('modifyresource', [attribute('resource', 'reagent')]);
            await mechanic('cast', [attribute('spell', 'spell')]);
            await mechanic('skill', [attribute('s', 'metaskill')]);
            await mechanic('aura', [attribute('ontick', 'metaskill')]);
            await mechanic('rally', [
                listAttribute('types', 'mob'),
                listAttribute('color', 'color'),
                attribute('radius'),
            ]);
            await mechanic('randomskill', [attribute('skills', 'metaskill')]);
            await mechanic('dropitem', [attribute('items', 'drop')]);
            setConditionActions({
                cast: { description, argument: { type: 'enum', enum: 'metaskill' } },
                power: { description, argument: { type: 'float' } },
            } as unknown as EnumValues);
        });
        suiteTeardown(() => {
            ScribeMechanicHandler.emptyDatasets();
            getScribeEnumHandler().emptyDatasets();
            setConditionActions({});
        });

        test('the value of an attribute whose Enum names Nodes', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - summon{mob=Zed;amount=2} @Self'),
                ['attribute mob Zed']
            );
            assert.deepStrictEqual(
                links(
                    skills,
                    'a:',
                    '  Skills:',
                    '  - cast{spell=Fire}',
                    '  - modifyresource{resource=HEALTH}'
                ),
                ['attribute metaskill Fire', 'attribute reagent HEALTH']
            );
        });

        test('each name of a list of an attribute, at its place', () => {
            assertAttributeLinks('  - rally{types=«Foo»}');
            assertAttributeLinks('  - rally{types=«Foo»,«Bar»}');
            assertAttributeLinks('  - rally{types=«Foo»,«Bar»,«Foo»;radius=5} @Self');
            assertAttributeLinks('  - randomskill{skills=«Foo»}');
            assertAttributeLinks('  - randomskill{skills=«Foo»,«Bar»}');
        });

        test('the first word of an entry of a list, not the weight or amount after it', () => {
            assertAttributeLinks('  - randomskill{skills=«Foo» 1,«Bar» 2}');
            assertAttributeLinks('  - dropitem{items=«Sword» 2}');
            assertAttributeLinks('  - dropitem{items=«MyTable» 1 0.5,«Sword» 1to2 ; x=1}');
        });

        test('an entry after an inline skill, beside the Links of the inline skill', () => {
            assertAttributeLinks('  - randomskill{skills=[ - skill:Foo ] 1,«Bar» 2}');
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - randomskill{skills=[ - skill:Foo ] 1,Bar 2}'),
                ['attribute metaskill Bar', 'skill metaskill Foo']
            );
        });

        test('a list with blanks after its commas, or over several rows', () => {
            assertAttributeLinks('  - rally{types=«Foo», «Bar» ,  «Zed» }');
            assertAttributeLinks(
                '  - randomskill{skills=',
                '      «Foo» 1,',
                '      # Old 1,',
                '',
                '      «Bar» 2,',
                '      «Zed»',
                '    } @Self',
                '  - rally{types=«Ann»}'
            );
        });

        test('a name with a placeholder is no Link, not even up to the placeholder', () => {
            assertAttributeLinks('  - summon{mob=Boss_<caster.var.x>}');
            assertAttributeLinks('  - rally{types=«A»,Boss_<caster.var.x>}');
            assertAttributeLinks('  - rally{types=<caster.var.x>_Boss,«A»}');
        });

        test('an entry whose first word is no name gives no Link, and the others do', () => {
            assertAttributeLinks('  - dropitem{items=a:b 1,#c,d*,*,Sword{amount=2} 1,«E»}');
        });

        test('what a value holds in quotes, or in braces or brackets of no object, is no entry', () => {
            assertAttributeLinks('  - rally{types="Foo"}');
            assertAttributeLinks('  - rally{types="A,B,C";types=«D»}');
            assertAttributeLinks('  - rally{types=«D»,"A, B ,C",«E»}');
            assertAttributeLinks('  - dropitem{items=Sword{lore=a,b,c} 1,«E»}');
            assertAttributeLinks('  - dropitem{items=Sword[a,b,c] 1,«E»}');
        });

        test('a name before a blank is a Link while the braces are not closed', () => {
            assertAttributeLinks('  - summon{mob=«Zed» @Self');
            assertAttributeLinks('  - rally{types=«Foo»,«Bar» @Self');
        });

        test('a list of an attribute whose Enum names no Nodes, or that has none, gives none', () => {
            assertAttributeLinks('  - rally{radius=1,2}');
            assertAttributeLinks('  - rally{color=RED,BLUE}');
            assertAttributeLinks('  - rally{unknown=Foo,Bar}');
        });

        test('an attribute of an object in the value of another', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - skill{s=[ - summon{mob=Zed} ]}'),
                ['attribute mob Zed']
            );
        });

        test('only an attribute whose Enum holds every metaskill takes an inline skill list', () => {
            // `spell` holds the metaskills with `Spell: true`: a list there makes no spell.
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - cast{spell=[ - summon{mob=Zed} ]}'),
                []
            );
        });

        test('an attribute outside a mechanic line, or in a comment, is no Link', () => {
            assert.deepStrictEqual(links(skills, 'a:', '  Other: summon{mob=Zed}'), []);
            assert.deepStrictEqual(links(skills, 'a:', '  Skills:', '  # - summon{mob=Zed}'), []);
        });

        test('a list of thousands of lines, each with several attributes, is read at once', () => {
            const row = '  - summon{mob=Zed;mob=Ann;mob=Bo} @Self';
            const text = ['a:', '  Skills:', ...Array<string>(3000).fill(row)].join('\n');
            let found: Link[] = [];
            assertQuick(() => (found = findLinks(text, skills, new NodeStore())));
            assert.strictEqual(found.length, 9000);
        });

        test('a list of thousands of lines, each with lists in its attributes, is read at once', () => {
            const row = '  - rally{types=Zed,Ann 2, Bo;radius=1,2} @Self';
            const text = ['a:', '  Skills:', ...Array<string>(3000).fill(row)].join('\n');
            let found: Link[] = [];
            assertQuick(() => (found = findLinks(text, skills, new NodeStore())));
            assert.strictEqual(found.length, 9000);
        });

        test('thousands of lines with a lone `-` after a comma, which is no name, are read at once', () => {
            const row = '  - rally{types=Zed, - Ann,-}';
            const text = ['a:', '  Skills:', ...Array<string>(3000).fill(row)].join('\n');
            let found: Link[] = [];
            assertQuick(() => (found = findLinks(text, skills, new NodeStore())));
            assert.strictEqual(found.length, 3000);
        });

        test('a comma before thousands of blank rows, or before 50,000 letters, is read at once', () => {
            const list = (after: string) => `a:\n  Skills:\n  - rally{types=Zed,${after}}`;
            assertQuick(() => findLinks(list(blankRows), skills, new NodeStore()));
            assertQuick(() => findLinks(list(`${'a'.repeat(50_000)}<`), skills, new NodeStore()));
        });

        test('`skill:`', () => {
            assert.deepStrictEqual(links(skills, 'a:', '  Skills:', '  - skill:Fire @Self'), [
                'skill metaskill Fire',
            ]);
        });

        test('`meta:`, in any case, is `skill:`', () => {
            for (const prefix of ['meta:', 'META:', 'Meta:']) {
                assert.deepStrictEqual(
                    links(skills, 'a:', '  Skills:', `  - ${prefix}Fire @Self`),
                    ['skill metaskill Fire']
                );
            }
        });

        test('`meta:` in an inline skill list', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - skill{s=[ - meta:Fire ]} @Self'),
                ['skill metaskill Fire']
            );
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - aura{ontick=[ - Meta:Fire ]} @Self'),
                ['skill metaskill Fire']
            );
        });

        test('`skill:` in an inline skill list', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - skill{s=[ - skill:Fire ]} @Self'),
                ['skill metaskill Fire']
            );
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - aura{ontick=[ - skill:Fire ]} @Self'),
                ['skill metaskill Fire']
            );
        });

        test('`skill:` in a list of an attribute whose Enum holds only some metaskills is no Link', () => {
            // `spell` holds the metaskills with `Spell: true`: a list there makes no spell.
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - cast{spell=[ - skill:Fire ]}'),
                []
            );
        });

        test('`skill:` under a key of conditions is no Link', () => {
            assert.deepStrictEqual(links(skills, 'a:', '  Conditions:', '  - skill:Fire'), []);
        });

        test('`skill:` outside a mechanic line is no Link, as in a file with no File type', () => {
            const noFileType: LinkFileType = { key: '', lineKeys: () => [] };
            assert.deepStrictEqual(links(noFileType, 'a:', '  Skills:', '  - skill:Fire'), []);
            assert.strictEqual(linkAt(noFileType, 'a:\n  Skills:\n  - skill:Fi|re'), undefined);
            assert.deepStrictEqual(links(skills, 'a:', '  Other:', '  - skill:Fire'), []);
        });

        test('what a condition action casts', () => {
            assert.deepStrictEqual(
                links(
                    skills,
                    'a:',
                    '  Conditions:',
                    '  - incombat true cast Fire',
                    '  - incombat true power 2'
                ),
                ['conditionAction metaskill Fire']
            );
        });

        test('a list of thousands of conditions, each with an action, is read at once', () => {
            const row = '  - incombat true cast Fire';
            const text = ['a:', '  Conditions:', ...Array<string>(5000).fill(row)].join('\n');
            let found: Link[] = [];
            assertQuick(() => (found = findLinks(text, skills, new NodeStore())));
            assert.strictEqual(found.length, 5000);
        });

        test('a condition action is a whole word (B16)', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Conditions:', '  - incombat true recast Fire'),
                []
            );
            assert.strictEqual(
                linkAt(skills, 'a:\n  Conditions:\n  - incombat true recast Fi|re'),
                undefined
            );
        });

        test('a condition action outside the lines of conditions is no Link', () => {
            assert.deepStrictEqual(
                links(skills, 'a:', '  Skills:', '  - message{m=x} cast Fire'),
                []
            );
        });
    });

    suite('Placeholders', () => {
        suiteSetup(async () => {
            // A stat that the Enum holds, as a file defined it.
            addEnumDataset(getScribeEnumHandler(), 'stat', {
                parts: [
                    { source: 'nodes', fileType: 'stat' },
                    { source: 'values', values: ['STR'] },
                ],
            });
            await initializePlaceholders({
                'caster.stat.[Stat]': { aliases: [], description, returnType: 'ALL' },
                'caster.name': { aliases: [], description, returnType: 'ALL' },
            });
        });
        suiteTeardown(() => getScribeEnumHandler().emptyDatasets());

        test('the segment of a placeholder whose case is an Enum of Nodes', () => {
            assert.deepStrictEqual(
                links(fileType('metaskill'), 'a:', '  Skills:', '  - message{m=<caster.stat.STR>}'),
                ['placeholder stat STR']
            );
            assert.deepStrictEqual(links(fileType('mob'), 'a:', '  Display: <caster.name>'), []);
        });

        test('the Link of a segment is at its place in the placeholder', () => {
            assert.strictEqual(
                linkAt(fileType('metaskill'), 'a:\n  Skills:\n  - message{m=<caster.stat.S|TR>}'),
                'stat STR'
            );
        });

        for (const written of [
            '<constructor.x>',
            '<caster.constructor.x>',
            '<caster.toString.x>',
        ]) {
            test(`${written}, where a segment is a name that every object of JavaScript has, is none`, () => {
                assert.deepStrictEqual(links(fileType('mob'), 'a:', `  Display: ${written}`), []);
            });
        }

        suite('whether or not a file defines the name', () => {
            // Each segment finds its Enum now: after the Composed Enums.
            setup(() => {
                getScribeEnumHandler().addLambdaEnum('side', ['LEFT']);
                const placeholder = { aliases: [], description, returnType: 'ALL' };
                initializePlaceholders({
                    'caster.stat.[Stat]': placeholder,
                    'caster.reagent.[Reagent]': placeholder,
                    'caster.reagent.[Side]': placeholder,
                    'caster.reagent.max': placeholder,
                    'skill.[Metaskill].charges': placeholder,
                    'mythicitem.[Item].lore': placeholder,
                });
                initializeMetaKeywords(
                    ['abs', 'round', 'toDouble', 'uppercase'].map((keyword) => ({
                        keyword,
                        originType: 'ALL',
                        returnType: 'ALL',
                        returnValue: '',
                    }))
                );
            });
            suiteTeardown(() => initializeMetaKeywords([]));

            const named = (...placeholders: string[]) =>
                links(fileType('mob'), 'a:', `  Display: ${placeholders.join(' ')}`);

            test('each name in the place of a Node is a Link', () => {
                assert.deepStrictEqual(named('<caster.stat.NOPE>', '<caster.reagent.Mana>'), [
                    'placeholder stat NOPE',
                    'placeholder reagent Mana',
                ]);
                assert.deepStrictEqual(named('<caster.stat.>', '<caster.nothing.NOPE>'), []);
            });

            test('a segment written out, or one that another Enum holds, is none', () => {
                assert.deepStrictEqual(named('<caster.reagent.max>', '<caster.reagent.LEFT>'), []);
            });

            test('the last segment is one only where a placeholder can end', () => {
                assert.deepStrictEqual(named('<skill.Foo.charges>'), ['placeholder metaskill Foo']);
                // A parameter of the metaskill that holds the line.
                assert.deepStrictEqual(named('<skill.Foo>'), []);
            });

            test('a placeholder can end at a name whatever the order of the Placeholders', () => {
                const placeholder = { aliases: [], description, returnType: 'ALL' };
                const longer = { 'skill.[Metaskill].charges': placeholder };
                const shorter = { 'skill.[Metaskill]': placeholder };
                for (const placeholders of [
                    { ...shorter, ...longer },
                    { ...longer, ...shorter },
                ]) {
                    initializePlaceholders(placeholders);
                    assert.deepStrictEqual(named('<skill.Foo>'), ['placeholder metaskill Foo']);
                }
            });

            test('a parameter of a metaskill with meta keywords after it is none', () => {
                assert.deepStrictEqual(
                    named('<skill.damage.uppercase>', '<skill.damage.toDouble.round>'),
                    []
                );
            });

            test('a name with a known segment after it is one, and so is one where a placeholder can end, with meta keywords after it', () => {
                assert.deepStrictEqual(named('<skill.Foo.charges>', '<skill.Foo.charges.abs>'), [
                    'placeholder metaskill Foo',
                    'placeholder metaskill Foo',
                ]);
                assert.deepStrictEqual(named('<caster.stat.ZPOWER.round>'), [
                    'placeholder stat ZPOWER',
                ]);
            });

            test('a name before a misspelled segment is none where no placeholder can end at the name', () => {
                assert.deepStrictEqual(named('<mythicitem.ZSword.lroe>'), []);
                assert.deepStrictEqual(named('<mythicitem.ZSword.lore>'), [
                    'placeholder item ZSword',
                ]);
            });
        });
    });

    suite('Comments', () => {
        const mob = fileType('mob');

        test('a comment that says what a Node names', () => {
            assert.deepStrictEqual(links(mob, '# @metaskill: A, B', '# @mob: C', 'a:', '  x: 1'), [
                'comment metaskill A',
                'comment metaskill B',
                'comment mob C',
            ]);
        });

        test('a comment above a key names its value', () => {
            assert.deepStrictEqual(
                links(mob, 'a:', '  Variables:', '    # @item', '    drop: Dirt'),
                ['comment item Dirt']
            );
        });

        test('a comment that only looks like a Link gives none (B15)', () => {
            assert.deepStrictEqual(links(mob, 'a:', '  # @model: x', '  # @iteration: x'), []);
        });

        test('each way of writing a comment Link in a file', () => {
            assert.deepStrictEqual(
                links(
                    mob,
                    '# @metaskill: Fireball, IceBolt',
                    '# @mob: Minion',
                    'Zed:',
                    '  Type: ZOMBIE',
                    '',
                    '  # @item',
                    '',
                    '  drop: Dirt',
                    '  Variables:',
                    '    # @mob',
                    '    boss-minion: Skeleton',
                    '    # @mob-list: A, B',
                    '    # @mob extra: C',
                    '    # @model: x',
                    '  # @item: Sword ,Shield'
                ),
                [
                    'comment metaskill Fireball',
                    'comment metaskill IceBolt',
                    'comment mob Minion',
                    'comment item Dirt',
                    'comment mob Skeleton',
                    'comment mob A',
                    'comment mob B',
                    'comment mob C',
                    'comment item Sword',
                    'comment item Shield',
                ]
            );
        });

        test('a file of 50,000 blank rows, or of `@` and 50,000 letters, is read at once', () => {
            assertQuick(() => findLinks(`# @mob${blankRows}`, mob, new NodeStore()));
            assertQuick(() => findLinks(`# @${'a'.repeat(50_000)}`, mob, new NodeStore()));
        });
    });

    suite('The Link at a place', () => {
        const mob = fileType('mob', { Mount: { type: 'enum', enum: 'mob', description } });

        test('reads the Node around the place', () => {
            const text = 'a:\n  Mount: A\nb:\n  Mount: B\n';
            assert.strictEqual(linkAt(mob, text.replace('B', 'B|')), 'mob B');
            assert.strictEqual(linkAt(mob, text.replace(': A', ': |A')), 'mob A');
            assert.strictEqual(linkAt(mob, text.replace('Mount: A', 'Mo|unt: A')), undefined);
        });

        test('reads a Node whose key is in quotes', () => {
            assert.strictEqual(linkAt(mob, 'a:\n  Mount: A\n"b":\n  Mount: B|\n'), 'mob B');
        });
    });

    suite('Built-in names', () => {
        suiteTeardown(() => getScribeEnumHandler().emptyDatasets());

        test('a name of a list of Built-in names, whatever its capital letters', () => {
            getScribeEnumHandler().addLambdaEnum(shippedBuiltInNames('item'), ['STONE']);
            getScribeEnumHandler().addLambdaEnum(shippedBuiltInNames('enchantment'), ['sharpness']);
            assert.ok(isBuiltInName('item', 'stone'));
            assert.ok(!isBuiltInName('item', 'Sword'));
            assert.ok(isBuiltInName('enchantment', 'SHARPNESS'));
            assert.ok(!isBuiltInName('enchantment', 'DAMAGE_ALL'));
            assert.ok(!isBuiltInName('mob', 'Zed'));
        });

        test('a word of `drop` names something when the Enum holds it: an item, a droptable, a material or a drop type', () => {
            getScribeEnumHandler().addLambdaEnum('material', ['STONE']);
            getScribeEnumHandler().addLambdaEnum('droptype', ['EXPERIENCE', 'EXP']);
            const mob = fileType('mob', shippedDatasets().schemas.mob);
            const store = new NodeStore();
            store.replaceDocument(
                'untitled:t.yml',
                nodeFileType('droptable'),
                'MyTable:\n  A: 1\n'
            );
            const named = (word: string) =>
                findLinks(`a:\n  Drops:\n  - ${word} 1\n`, mob, store).map((link) =>
                    isNamed(link, store)
                );
            assert.deepStrictEqual(named('exp'), [true]);
            assert.deepStrictEqual(named('MyTable'), [true]);
            assert.deepStrictEqual(named('stone'), [true]);
            assert.deepStrictEqual(named('Nope'), [false]);
        });

        test('a kind whose list is not loaded gives no warnings (B17)', () => {
            assert.strictEqual(
                getScribeEnumHandler().getEnum(shippedBuiltInNames('reagent')),
                undefined
            );
            assert.ok(isBuiltInName('reagent', 'HEALTH'));
        });

        test('a Built-in reagent or enchantment name is a Link only when a file defines it', () => {
            getScribeEnumHandler().addLambdaEnum(shippedBuiltInNames('enchantment'), ['sharpness']);
            const named = (kind: 'enchantment' | 'mob', name: string, defined = false) =>
                isLink({ nodeKinds: [kind], name }, () => defined);
            assert.ok(!named('enchantment', 'SHARPNESS'));
            assert.ok(named('enchantment', 'SHARPNESS', true));
            assert.ok(named('enchantment', 'DAMAGE_ALL'));
            assert.ok(named('mob', 'Zed'));
        });

        test('any File type with Built-in names has them, by the same rule', () => {
            setFileTypes({
                ward: { title: 'Wards', plugin: 'MythicMobs', nodes: true, builtInNames: 'ward' },
            });
            getScribeEnumHandler().addLambdaEnum('ward', ['NORTH']);
            try {
                assert.ok(isBuiltInName('ward', 'north'));
                assert.ok(!isLink({ nodeKinds: ['ward'], name: 'NORTH' }, () => false));
                assert.ok(isLink({ nodeKinds: ['ward'], name: 'NORTH' }, () => true));
                assert.ok(isLink({ nodeKinds: ['ward'], name: 'SOUTH' }, () => false));
            } finally {
                useShippedFileTypes();
            }
        });
    });
});
