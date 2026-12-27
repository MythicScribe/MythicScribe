import * as assert from 'assert';

import { ObjectTypes } from '../../../src/core/datasets/objectTypes';
import { MythicAttribute, MythicMechanic } from '../../../src/core/datasets/ScribeMechanic';
import { convertSchema } from '../../../src/core/datasets/schemaConversion';
import type { Attribute } from '../../../src/core/datasets/types/Attribute';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import {
    attributeHoverText,
    mechanicHoverText,
    nodeHoverText,
    optionHoverText,
} from '../../../src/core/hoverText';
import { MythicNode } from '../../../src/core/mythicnodes/MythicNode';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { DESCRIPTION_WITH_LINKS, taggedFor } from '../linksInDescriptions';
import { byPlugin, useDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

const nowhere = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };

/** A Node of the kind, with the comment lines above it. */
function node(type: string, description: string): MythicNode {
    return new MythicNode(
        type,
        'file:///w/MythicMobs/Mobs/hover.yml',
        nowhere,
        { text: description, range: nowhere },
        { text: 'Boss', range: nowhere }
    );
}

/** The Markdown of these lines, each ended by a line break but the last. */
const lines = (...all: string[]) => all.join('\n');

// What the hovers of the editor say, as plain Markdown: the words are today's, odd blank lines
// included.
suite('The text of a hover', () => {
    suiteSetup(() => useDatasets());

    test('of a Node: its description over a rule, then its kind', () => {
        assert.strictEqual(
            nodeHoverText(node('mob', 'A boss.\nOf the cave.')),
            lines('A boss.', 'Of the cave.', '---', 'Type: mob', '', '')
        );
    });

    test('of a Node with no description: its kind alone, without a final s', () => {
        assert.strictEqual(nodeHoverText(node('metaskills', '')), lines('Type: metaskill', '', ''));
    });

    test('of a Node: the links of its description are tagged too', () => {
        assert.strictEqual(
            nodeHoverText(node('mob', DESCRIPTION_WITH_LINKS)),
            lines(taggedFor('hover'), '---', 'Type: mob', '', '')
        );
    });

    suite('of a Mechanic', () => {
        suiteSetup(() => setSettings(defaultSettings()));
        setup(() => useDatasets({}, { shipped: ['objectTypes'] }));
        suiteTeardown(() => useDatasets());

        test('with attributes and an author: its names, description, a table of the attributes, its plugin and author', () => {
            const link = 'https://wiki/damage';
            const damage = added({
                name: ['damage', 'd'],
                description: 'Deals damage.',
                link,
                author: 'Someone',
                attributes: [
                    {
                        name: ['amount', 'a', 'amt'],
                        description: 'How much',
                        default_value: '1',
                        codeType: 'double',
                    },
                    {
                        name: ['ignorearmor'],
                        description: '',
                        default_value: 'false',
                        type: 'boolean',
                    },
                    { name: ['element'], description: 'Its element', default_value: '' },
                ],
            });
            assert.strictEqual(
                mechanicHoverText(damage),
                lines(
                    '',
                    `### [${heading()}](${link}${HOVER_TAGS})`,
                    `[\`damage, d\`](${link}${HOVER_TAGS})`,
                    '',
                    '',
                    '### Description',
                    'Deals damage.',
                    '',
                    '---',
                    '',
                    '',
                    '',
                    '',
                    '| **Name**        | **Aliases**    | **Description**                  | **Default**       | **Type**            |',
                    '|-----------------|----------------|----------------------------------|-------------------|---------------------|',
                    '| `amount` | `a, amt` | How much | `1` | `double` |',
                    '| `ignorearmor` |  | No description provided. | `false` | `boolean` |',
                    '| `element` |  | Its element | `None` |  |',
                    '',
                    '',
                    '##### Plugin: HoverTextPlugin',
                    '',
                    '',
                    '',
                    '##### Author: Someone',
                    '',
                    '---',
                    '',
                    `[Get More Information By Visiting Its Wiki Page](${link}${HOVER_TAGS})`
                )
            );
        });

        test('with neither attributes nor author: its names, description and plugin', () => {
            const heal = added({ name: ['heal'], description: 'Heals.', link: 'L' });
            assert.strictEqual(mechanicHoverText(heal), lines(...healText('HoverTextPlugin')));
        });

        test('with no link: its heading and names as plain text, and no line about its wiki page', () => {
            const heal = added({ name: ['heal', 'h'], description: 'Heals.', link: '' });
            assert.strictEqual(
                mechanicHoverText(heal),
                lines(
                    '',
                    `### ${heading()}`,
                    '`heal, h`',
                    '',
                    '',
                    '### Description',
                    'Heals.',
                    '',
                    '---',
                    '',
                    '',
                    '',
                    '##### Plugin: HoverTextPlugin',
                    '',
                    ''
                )
            );
        });

        test('tags each link of its description for the wiki and the hover, and no image', () => {
            const heal = added({ name: ['heal'], description: DESCRIPTION_WITH_LINKS, link: 'L' });
            const text = mechanicHoverText(heal).split('\n');
            assert.strictEqual(text[text.indexOf('### Description') + 1], taggedFor('hover'));
        });

        test('of a Shared name: the text of each Mechanic, in their order, between rules', () => {
            useMechanics(
                mechanic({ name: ['heal'], description: 'Heals.', link: 'L' }),
                mechanic({
                    plugin: 'HoverTextOther',
                    class: 'OtherHeal',
                    name: ['heal'],
                    description: 'Heals more.',
                    link: 'M',
                })
            );
            const shared = registry().getMechanicByName('heal')!;
            assert.strictEqual(
                mechanicHoverText(shared),
                lines(
                    ...healText('HoverTextPlugin'),
                    '',
                    '---',
                    '',
                    '',
                    `### [${heading()}](M)`,
                    '[`heal`](M)',
                    '',
                    '',
                    '### Description',
                    'Heals more.',
                    '',
                    '---',
                    '',
                    '',
                    '',
                    '##### Plugin: HoverTextOther',
                    '',
                    '---',
                    '',
                    '[Get More Information By Visiting Its Wiki Page](M)'
                )
            );
        });
    });
    suite('of an attribute', () => {
        suiteSetup(() => useDatasets({}, { shipped: ['objectTypes'] }));
        suiteTeardown(() => useDatasets());

        test('with a type: its names, type, default and description', () => {
            const amount = attribute({
                name: ['amount', 'a'],
                description: 'How much',
                default_value: '1',
                codeType: 'double',
                link: 'https://wiki/amount',
            });
            assert.strictEqual(
                attributeHoverText(amount),
                lines(
                    '',
                    `## [Attribute](https://wiki/amount${HOVER_TAGS})`,
                    `### [\`amount, a\`](https://wiki/amount${HOVER_TAGS})`,
                    '',
                    '#### Type `double`',
                    '#### Default `1`',
                    '### Description',
                    '',
                    'How much',
                    ''
                )
            );
        });

        test('with no type: Unknown, and the link of its Mechanic when it has none of its own', () => {
            const power = attribute({
                name: ['power'],
                description: 'How hard',
                default_value: '',
            });
            assert.strictEqual(
                attributeHoverText(power),
                lines(
                    '',
                    `## [Attribute](https://wiki/hovered${HOVER_TAGS})`,
                    `### [\`power\`](https://wiki/hovered${HOVER_TAGS})`,
                    '',
                    '#### Type `Unknown`',
                    '#### Default ``',
                    '### Description',
                    '',
                    'How hard',
                    ''
                )
            );
        });

        test('with no link, of a Mechanic with none: its heading and names as plain text', () => {
            const power = attribute(
                { name: ['power', 'p'], description: 'How hard', default_value: '1', link: '' },
                ''
            );
            assert.strictEqual(
                attributeHoverText(power),
                lines(
                    '',
                    '## Attribute',
                    '### `power, p`',
                    '',
                    '#### Type `Unknown`',
                    '#### Default `1`',
                    '### Description',
                    '',
                    'How hard',
                    ''
                )
            );
        });
    });

    suite('of a Schema option', () => {
        const data: SchemaDataset = {
            Interval: {
                type: 'integer',
                description: 'How often it runs',
                default: '`20`',
                link: 'https://wiki/interval',
                plugin: 'HoverTextPlugin',
            },
            Armor: {
                type: 'string',
                description: 'What it wears',
                aliases: ['Armour', 'Gear'],
                link: 'https://wiki/armor',
            },
            Mode: { type: 'string', description: '', link: 'https://wiki/mode' },
            Speed: { type: 'string', description: 'How fast it runs', link: '' },
            Size: { type: 'string', description: 'How big it is' },
        };
        const schema = convertSchema('test', data, {
            getSchema: () => ({}),
            getEnum: () => undefined,
            objectTypes: new ObjectTypes({}),
        });

        test('with a default: its name, its default, description and plugin', () => {
            assert.strictEqual(
                optionHoverText('Interval', schema.Interval),
                lines(
                    '',
                    `## [Interval](https://wiki/interval${HOVER_TAGS})`,
                    '',
                    '#### Default `20`',
                    '',
                    'How often it runs',
                    '',
                    '---',
                    '',
                    '##### Plugin: HoverTextPlugin',
                    '',
                    '---',
                    ''
                )
            );
        });

        test('with Aliases: its name and its Aliases, and the plugin Base when it names none', () => {
            assert.strictEqual(
                optionHoverText('Armor', schema.Armor),
                lines(
                    '',
                    `## [Armor](https://wiki/armor${HOVER_TAGS})`,
                    '',
                    '#### Aliases `Armour`, `Gear`',
                    '',
                    'What it wears',
                    '',
                    '---',
                    '',
                    '##### Plugin: Base',
                    '',
                    '---',
                    ''
                )
            );
        });

        test('of an Alias: its own name and the option it is an Alias of', () => {
            assert.strictEqual(
                optionHoverText('Gear', schema.Gear),
                lines(
                    '',
                    `## [Gear](https://wiki/armor${HOVER_TAGS})`,
                    '',
                    '#### Alias of `Armor`',
                    '',
                    'What it wears',
                    '',
                    '---',
                    '',
                    '##### Plugin: Base',
                    '',
                    '---',
                    ''
                )
            );
        });

        test('with no description: says so', () => {
            assert.strictEqual(
                optionHoverText('Mode', schema.Mode),
                lines(
                    '',
                    `## [Mode](https://wiki/mode${HOVER_TAGS})`,
                    '',
                    'No description provided.',
                    '',
                    '---',
                    '',
                    '##### Plugin: Base',
                    '',
                    '---',
                    ''
                )
            );
        });

        for (const [title, link] of [
            ['Speed', 'an empty link'],
            ['Size', 'no link'],
        ]) {
            test(`with ${link}: its name as plain text`, () => {
                assert.strictEqual(
                    optionHoverText(title, schema[title]).split('\n')[1],
                    `## ${title}`
                );
            });
        }
    });
});

/** The tags of a link of the wiki feature, shown in a hover. */
const HOVER_TAGS =
    '?utm_source=mythicscribe&utm_medium=referral&utm_campaign=wiki&utm_content=hover';

const registry = () => datasetsInUse().registries.of('mechanic')!;

/** The heading of the Mechanics' Object type, as the shipped data names it. */
const heading = () => datasetsInUse().objectTypes.headingOf(registry().objectType);

/** Puts in use the shipped Object types with these Mechanics, in their order. */
function useMechanics(...mechanics: Mechanic[]): void {
    useDatasets({ objects: { mechanic: byPlugin(mechanics) } }, { shipped: ['objectTypes'] });
}

/** The Mechanic in use by the first of the names, once one with these fields is put in use. */
function added(fields: Partial<Mechanic> & { name: string[] }) {
    useMechanics(mechanic(fields));
    return registry().getMechanicByName(fields.name[0])!;
}

/** A Mechanic of a plugin of this test only, with no attributes unless given. */
function mechanic(fields: Partial<Mechanic>): Mechanic {
    return {
        plugin: 'HoverTextPlugin',
        class: 'HoverTextMechanic',
        name: ['hovered'],
        description: '',
        link: '',
        attributes: [],
        ...fields,
    };
}

/** The lines of the hover of the `heal` Mechanic of the plugin, of link `L`. */
function healText(plugin: string): string[] {
    return [
        '',
        `### [${heading()}](L)`,
        '[`heal`](L)',
        '',
        '',
        '### Description',
        'Heals.',
        '',
        '---',
        '',
        '',
        '',
        `##### Plugin: ${plugin}`,
        '',
        '---',
        '',
        '[Get More Information By Visiting Its Wiki Page](L)',
    ];
}

/** The attribute of a Mechanic of the link that has it alone. */
function attribute(fields: Attribute, link = 'https://wiki/hovered'): MythicAttribute {
    const owner = new MythicMechanic({ ...mechanic({ link }), attributes: [fields] }, registry());
    return owner.getMyAttributes()[0];
}
