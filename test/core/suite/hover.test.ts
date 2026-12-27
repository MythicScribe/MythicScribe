import * as assert from 'assert';

import { URI } from 'vscode-uri';

import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { shippedComposedEnums, shippedFileTypes } from '../shippedDatasets';
import { nodeFile, useShippedNodeStore } from '../shippedNodeStore';
import { byPlugin, useDatasets } from '../useDatasets';
import type { ExternalTool } from '../../../src/core/datasets/types/generated';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { type Hover, hoverAt } from '../../../src/core/hover';
import type { NodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../../src/core/settings';
import { whatIsAt } from '../../../src/core/whatIsAt';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

/*
 * What is at an offset of a text (`whatIsAt`), and what the hover there says (`hoverAt`), on the
 * Datasets of these tests, then on those that the extension ships. The cases are those that the
 * editor's hover suites pinned through the provider.
 */

const mobFile = URI.file('/srv/MythicMobs/Mobs/hover.yml').toString();
const otherMobFile = URI.file('/srv/MythicMobs/Mobs/hover-other.yml').toString();
const lambdaFile = URI.file('/srv/MythicMobs/Skills/hover.yml').toString();

/** The text without its `|`, the offset of the `|`, and the file type of the document. */
function at(textWithCursor: string, uri: string) {
    const { text, offset } = splitCursor(textWithCursor);
    return { text, offset, fileType: datasetsInUse().fileTypes.getFileType(uri) };
}

/** The hover at the `|` of the text of a document, a mob file if not given. */
function hoverOf(
    textWithCursor: string,
    nodes: NodesInUse = new NodeStore(),
    uri = mobFile
): Hover | undefined {
    const { text, offset, fileType } = at(textWithCursor, uri);
    return hoverAt(text, offset, fileType, nodes, uri);
}

/** The Markdown of the hover at the `|`, its parts one after the other: empty with no hover. */
function hoverText(textWithCursor: string, nodes?: NodesInUse, uri?: string): string {
    return (hoverOf(textWithCursor, nodes, uri)?.contents ?? []).join('\n');
}

/** What is at the `|` of the text of a mob file. */
function lookUp(textWithCursor: string, nodes: NodesInUse = new NodeStore()) {
    const { text, offset, fileType } = at(textWithCursor, mobFile);
    return { text, here: whatIsAt(text, offset, fileType, nodes, mobFile) };
}

/** The object or the attribute of a Mechanic line at the `|`: `mechanic <class>`, `attribute <name>`. */
function onLine(textWithCursor: string): string | undefined {
    const { here } = lookUp(textWithCursor);
    if (here.mechanic) {
        return `mechanic ${here.mechanic.mechanic.class}`;
    }
    return here.attribute && `attribute ${here.attribute.attribute.name[0]}`;
}

// A plugin of these tests only, so that new data cannot change what they check.
const PLUGIN = 'HoverPlugin';
const PLUGIN_A = 'SharedNamesA';
const PLUGIN_B = 'SharedNamesB';
/** A link that runs an editor command when clicked, if its Markdown lets it. */
const LINK = '[x](command:workbench.action.quickOpen)';

/**
 * An object of a plugin, with attributes by their names, joined by `|`. An attribute `x=condition`
 * holds a list of lines of that Object type, one `x!` is a Text.
 */
function object(names: string[], attributes: string[] = [], plugin = PLUGIN): Mechanic {
    return {
        plugin,
        class: `${plugin}-${names[0]}`,
        name: names,
        description: `the ${names[0]} of ${plugin}`,
        link: '',
        attributes: attributes.map((attribute) => {
            const [, name, text, lines] = /^([^!=]+)(!)?(?:=(.+))?$/.exec(attribute)!;
            return {
                name: name.split('|'),
                description: text ? 'The text' : '',
                default_value: '',
                ...(text ? { text: true } : {}),
                ...(lines ? { type: 'list' as const, lines: lines as 'condition' } : {}),
            };
        }),
    };
}

const description = '';

/** A Mechanic whose description, and that of its attribute, hold {@link LINK}. */
function trustMe(): Mechanic {
    const mechanic = object(['trustme'], ['power']);
    mechanic.description = `Opens ${LINK}`;
    mechanic.attributes[0].description = `Opens ${LINK}`;
    return mechanic;
}

const mobSchema: SchemaDataset = {
    Skills: {
        type: 'list',
        lines: 'mechanic',
        description: 'Its skills',
        aliases: ['Skill', 'Health'],
    },
    Health: { type: 'integer', description: 'How much health' },
    Conditions: { type: 'list', lines: 'condition', description },
    AIGoalSelectors: { type: 'list', lines: 'aigoal', description },
    Armor: {
        type: 'section',
        description: 'What the mob wears',
        aliases: ['Armour'],
        keys: { Helmet: { type: 'string', description: 'On its head' } },
    },
    Interval: { type: 'integer', description: `Opens ${LINK}`, default: '`20`' },
    Mode: { type: 'string', description: 'How it runs' },
    Mount: { type: 'enum', enum: 'mob', description },
};

/** A tool of these tests: one Tool hook previews a Text, another looks up a mob. */
const tool: ExternalTool = {
    name: 'Zzz Preview',
    author: 'Zzz',
    url: 'https://zzz.example/',
    description,
    hooks: [
        {
            name: 'preview',
            form: 'hover',
            title: 'Open in Zzz Preview',
            shown: true,
            match: { text: true },
            query: { input: { value: true } },
        },
        {
            name: 'mob',
            form: 'hover',
            title: 'Look up the mob',
            shown: true,
            match: { enum: 'mob' },
            query: { mob: { value: true } },
        },
    ],
};

/** The tags that `outgoingUrl` adds to the URL of a Tool hook in a hover. */
const TAGS = 'utm_source=mythicscribe&utm_medium=referral&utm_campaign=tools&utm_content=hover';

/** Puts in use the Datasets of these tests, with the shipped File types and Object types. */
function useHoverDatasets(): void {
    const mechanics = [
        object(['damage'], ['amount|a']),
        object(['skill'], ['skill|s', 'conditions=condition']),
        object(['skill:Lambda']),
        trustMe(),
        object(['zzzsay'], ['message|m!', 'times']),
        object(['share', 'aname'], ['amount', 'power'], PLUGIN_A),
        object(['Share', 'bname'], ['amount', 'radius'], PLUGIN_B),
    ];
    useDatasets(
        {
            objects: {
                mechanic: byPlugin(mechanics),
                targeter: byPlugin([
                    object(['PlayersInRadius', 'PIR'], ['radius|r', 'conditions=condition']),
                    object(['Self']),
                ]),
                trigger: byPlugin([object(['onTimer'])]),
                condition: byPlugin([
                    object(['incombat']),
                    object(['health'], ['health|h', 'inclusive']),
                ]),
                aigoal: byPlugin([object(['meleeattack'], ['speed'])]),
            },
            schemas: { [shippedFileTypes().mob.schema!]: mobSchema },
            enums: shippedComposedEnums(),
            externalTools: [tool],
        },
        { shipped: ['fileTypes', 'objectTypes'] }
    );
}

suite('What is at an offset, and its hover', () => {
    suiteSetup(() => {
        setSettings(defaultSettings());
        useHoverDatasets();
    });
    suiteTeardown(() => {
        setSettings(defaultSettings());
        useDatasets();
    });

    suite('on a Mechanic line', () => {
        test('a targeter, a trigger and an inline condition under AI goals', () => {
            const line = (cursor: string) => `Zed:\n  AIGoalSelectors:\n  - ${cursor}`;
            assert.strictEqual(
                onLine(line('meleeattack{speed=1} @P|IR ~onTimer ?incombat')),
                `mechanic ${PLUGIN}-PlayersInRadius`
            );
            assert.strictEqual(
                onLine(line('meleeattack{speed=1} @PIR ~onTi|mer ?incombat')),
                `mechanic ${PLUGIN}-onTimer`
            );
            assert.strictEqual(
                onLine(line('meleeattack{speed=1} @PIR ~onTimer ?incom|bat')),
                `mechanic ${PLUGIN}-incombat`
            );
        });

        test('a targeter and its attribute under Conditions, each with where its name is', () => {
            assert.strictEqual(
                onLine('Zed:\n  Conditions:\n  - incombat @Se|lf'),
                `mechanic ${PLUGIN}-Self`
            );
            assert.strictEqual(
                onLine('Zed:\n  Conditions:\n  - incombat @PIR{r|=4}'),
                'attribute radius'
            );
            const { text, here } = lookUp('Zed:\n  Conditions:\n  - incombat @P|IR{r=4}');
            assert.strictEqual(text.substring(here.mechanic!.start, here.mechanic!.end), 'PIR');
            const attribute = lookUp('Zed:\n  Conditions:\n  - incombat @PIR{r|=4}');
            const { start, end } = attribute.here.attribute!;
            assert.strictEqual(attribute.text.substring(start, end), 'r');
        });

        test('a plain skill shows no Mechanic, a Lambda Mechanic shows its own', () => {
            assert.strictEqual(onLine('Zed:\n  Skills:\n  - skill:Fire|ball'), undefined);
            assert.strictEqual(hoverOf('Zed:\n  Skills:\n  - skill:Fire|ball'), undefined);
            assert.strictEqual(
                onLine('Zed:\n  Skills:\n  - skill:Lam|bda'),
                `mechanic ${PLUGIN}-skill:Lambda`
            );
            assert.strictEqual(onLine('Zed:\n  Skills:\n  - dam|age'), `mechanic ${PLUGIN}-damage`);
        });

        test('B20: an attribute after a space after `;` under Conditions', () => {
            assert.strictEqual(
                onLine('Zed:\n  Conditions:\n  - health{h=1; incl|usive=true}'),
                'attribute inclusive'
            );
        });

        test("a Mechanic's hover is its text, with HTML, and the link of its description as written", () => {
            const hover = hoverOf('Zed:\n  Skills:\n  - trust|me{power=1}');
            assert.ok(hover, 'no hover');
            assert.strictEqual(hover.contents.length, 1);
            assert.ok(hover.contents[0].includes(LINK), hover.contents[0]);
            assert.match(hover.contents[0], /### Description\nOpens/);
            assert.strictEqual(hover.html, true);
            assert.strictEqual(hover.range, undefined);
        });

        test("an attribute's hover is its text, with no HTML, and the link of its description as written", () => {
            const hover = hoverOf('Zed:\n  Skills:\n  - trustme{pow|er=1}');
            assert.ok(hover, 'no hover');
            assert.strictEqual(hover.contents.length, 1);
            assert.match(hover.contents[0], /Attribute/);
            assert.ok(hover.contents[0].includes(LINK), hover.contents[0]);
            assert.strictEqual(hover.html, false);
        });

        test("a Lambda Mechanic's hover has the link of its @mechanic comment as written", () => {
            const store = new NodeStore();
            store.replaceDocument(
                lambdaFile,
                datasetsInUse().fileTypes.getNodeFileType(lambdaFile)!,
                [
                    '# @mechanic',
                    `# Opens ${LINK}`,
                    `# @param {number} power Opens ${LINK}`,
                    'TrustStrike:',
                    '  Skills:',
                    '  - damage{amount=<skill.power>}',
                    '',
                ].join('\n')
            );
            const hover = hoverOf('Zed:\n  Skills:\n  - skill:Trust|Strike{power=1}', store);
            assert.ok(hover, 'no hover');
            assert.ok(hover.contents[0].includes(`Opens ${LINK}`), hover.contents[0]);
            assert.strictEqual(hover.html, true);
        });

        test('on a Shared name, the hover shows both Mechanics, one after the other', () => {
            const text = hoverText('Zed:\n  Skills:\n  - sh|are{amount=1}');
            const first = text.indexOf(`the share of ${PLUGIN_A}`);
            const second = text.indexOf(`the Share of ${PLUGIN_B}`);
            assert.ok(first >= 0 && second > first, text);
            assert.ok(text.indexOf(`Plugin: ${PLUGIN_A}`) < text.indexOf(`Plugin: ${PLUGIN_B}`));
        });

        test('on a Shared name, an attribute of the second Mechanic has its hover', () => {
            assert.match(
                hoverText('Zed:\n  Skills:\n  - share{power=1;rad|ius=2}'),
                /Attribute.*\n.*radius/
            );
        });
    });

    suite('on a key', () => {
        test('the hover of an Alias is that of its option, with its name', () => {
            const text = hoverText('Zed:\n  Armo|ur:\n    Helmet: x');
            assert.match(text, /## \[Armour\]/);
            assert.match(text, /Alias of `Armor`/);
            assert.match(text, /What the mob wears/);
        });

        test('the hover of an option lists its Aliases, but not one that a key wins over', () => {
            assert.match(hoverText('Zed:\n  Ski|lls:\n  - damage'), /Aliases `Skill`\n/);
            assert.doesNotMatch(hoverText('Zed:\n  Hea|lth: 1'), /Alias/);
        });

        test("an option's hover shows its default, and the link of its description as written", () => {
            const hover = hoverOf('Zed:\n  Inter|val: 5');
            assert.ok(hover, 'no hover');
            assert.match(hover.contents[0], /Default `20`/);
            assert.ok(hover.contents[0].includes(LINK), hover.contents[0]);
            assert.strictEqual(hover.html, false);
            assert.doesNotMatch(hoverText('Zed:\n  Mo|de: x'), /Default/);
        });

        test('the key is found with where its name is, and its element', () => {
            const { text, here } = lookUp('Zed:\n  Armo|ur:\n    Helmet: x');
            assert.strictEqual(text.substring(here.key!.start, here.key!.end), 'Armour');
            assert.strictEqual(here.key!.element?.aliasOf, 'Armor');
        });

        test('a key that the Schema does not know has no hover', () => {
            assert.strictEqual(hoverOf('Zed:\n  Unkno|wn: 1'), undefined);
        });

        test('a file with no file type has no hover', () => {
            const none = URI.file('/srv/MythicMobs/notype.yml').toString();
            assert.strictEqual(datasetsInUse().fileTypes.getFileType(none), undefined);
            assert.strictEqual(
                hoverOf('a:\n  Skills:\n  - dam|age{a=1}', undefined, none),
                undefined
            );
        });
    });

    suite('of the Tool hooks', () => {
        teardown(() => setSettings(defaultSettings()));

        test('a Text value has a hover with the link of the Tool hook alone, over the value', () => {
            const { text } = splitCursor('Zed:\n  Skills:\n  - zzzsay{m=H|i}');
            const hover = hoverOf('Zed:\n  Skills:\n  - zzzsay{m=H|i}');
            assert.ok(hover?.range, 'no hover over a range');
            assert.deepStrictEqual(hover.contents, [
                `[Open in Zzz Preview](https://zzz.example/?input=Hi&${TAGS})`,
            ]);
            assert.strictEqual(hover.html, false);
            assert.strictEqual(text.substring(hover.range.start, hover.range.end), 'Hi');
        });

        test('a value that no Tool hook matches has no hover', () => {
            assert.strictEqual(hoverOf('Zed:\n  Skills:\n  - zzzsay{m=Hi;times=|2}'), undefined);
        });

        test("the hover of a Text attribute's name is the attribute's, with no link", () => {
            const text = hoverText('Zed:\n  Skills:\n  - zzzsay{|m=Hi}');
            assert.match(text, /The text/);
            assert.ok(!text.includes('zzz.example'), text);
        });

        test('MythicScribe.toolHooks turns the Tool hook off and on again, from the next hover', () => {
            const shown = (value: boolean) =>
                setSettings(
                    defaultSettings({
                        toolHookShown: (key) => (key === 'Zzz Preview.preview' ? value : undefined),
                    })
                );
            shown(false);
            assert.strictEqual(hoverOf('Zed:\n  Skills:\n  - zzzsay{m=H|i}'), undefined);
            shown(true);
            assert.strictEqual(hoverOf('Zed:\n  Skills:\n  - zzzsay{m=H|i}')?.contents.length, 1);
        });

        test("the links of the Tool hooks come after a Link's hover, with no range of their own", () => {
            const store = new NodeStore();
            store.replaceDocument(
                mobFile,
                datasetsInUse().fileTypes.getNodeFileType(mobFile)!,
                'Zed:\n  Health: 1\n'
            );
            assert.deepStrictEqual(hoverOf('Rider:\n  Mount: Z|ed', store), {
                contents: [
                    'Type: mob\n\n',
                    `[Look up the mob](https://zzz.example/?mob=Zed&${TAGS})`,
                ],
                html: false,
            });
        });
    });

    suite('of a Link', () => {
        /** A store where two files define the mob `Zed`, the first with a description. */
        function twoZeds(): NodeStore {
            const store = new NodeStore();
            const type = datasetsInUse().fileTypes.getNodeFileType(mobFile)!;
            store.replaceDocument(mobFile, type, '# The first\nZed:\n  Health: 1\n');
            store.replaceDocument(otherMobFile, type, 'Zed:\n  Health: 2\n');
            return store;
        }

        test('the Link names the Node of each file that defines its name', () => {
            const { text, here } = lookUp('Rider:\n  Mount: Z|ed\n', twoZeds());
            assert.ok(here.link, 'no Link');
            assert.strictEqual(text.substring(here.link.link.start, here.link.link.end), 'Zed');
            assert.deepStrictEqual(
                here.link.nodes.map(({ uri, name }) => `${uri} ${name.range.start.line}`),
                [`${mobFile} 1`, `${otherMobFile} 0`]
            );
        });

        test('the hover of a Link is that of the first Node it names', () => {
            const hover = hoverOf('Rider:\n  Mount: Z|ed\n', twoZeds());
            assert.strictEqual(hover?.contents[0], ' The first\n\n---\nType: mob\n\n');
        });

        test('a name that no file defines is no Link, and the hover is that of its Tool hooks', () => {
            const { here } = lookUp('Rider:\n  Mount: Nob|ody\n');
            assert.strictEqual(here.link, undefined);
            const hover = hoverOf('Rider:\n  Mount: Nob|ody\n');
            assert.deepStrictEqual(hover?.contents, [
                `[Look up the mob](https://zzz.example/?mob=Nobody&${TAGS})`,
            ]);
        });
    });
});

// The Datasets that the extension ships, as `pnpm run check-configs` reads them.
suite('The hover on the shipped data', () => {
    const shipped = useShippedNodeStore();

    /** The Markdown of the hover at the `|` of a file of the name, below `MythicMobs/`. */
    function hover(name: string, textWithCursor: string): string {
        return hoverText(textWithCursor, shipped.store, `file:///w/MythicMobs/${name}`);
    }

    const MOB = 'Mobs/hover.yml';
    const ITEM = 'Items/hover.yml';

    test('the hover of an option in a section', () => {
        assert.match(hover(MOB, 'a:\n  BossBar:\n    Ti|tle: x'), /title/i);
    });

    test('the hover of an option below a chosen name', () => {
        assert.match(hover(MOB, 'a:\n  Trades:\n    first:\n      Max|Uses: 1'), /MaxUses/);
    });

    test('a file that is one entry', () => {
        assert.match(
            hover('config/config-mobs.yml', 'Config|uration:\n  Mobs:\n'),
            /Configuration/
        );
    });

    test('a file with no file type has no hover on its mechanic lines', () => {
        assert.strictEqual(hover('notype.yml', 'a:\n  Skills:\n  - mess|age{m=hi}'), '');
    });

    test('the hover of each field of a list entry (B19)', () => {
        const bonus = (fields: string) => `Set:\n  Bonuses:\n  - ${fields}`;
        assert.match(hover('equipment-sets.yml', bonus('Pie|ces: 2')), /pieces of the set/);
        const stats = bonus('Pieces: 2\n    Sta|ts:\n    - HEALTH 5 ADDITIVE');
        assert.match(hover('equipment-sets.yml', stats), /stats granted/);
    });

    /** A line of the consume effects of an item. */
    const effect = (line: string) => `a:\n  Consumable:\n    ConsumeEffects:\n    - ${line}`;

    test('the hover of a consume effect and of its attributes', () => {
        const potion = hover(ITEM, effect('pot|ion{type=SPEED}'));
        assert.match(potion, /Consume Effect/);
        assert.match(potion, /ConsumeEffects\/Potion[?)]/);
        assert.match(hover(ITEM, effect('potion{cha|nce=1}')), /probability, chance, c/);
        const speed = hover(ITEM, effect('spe|ed{duration=60}'));
        assert.match(speed, /`speed`/);
        assert.match(speed, /ConsumeEffects\/PotionEffect/);
        assert.match(hover(ITEM, effect('speed{dura|tion=60}')), /in ticks/);
    });

    test('the hover of the mechanic of the same name', () => {
        const potion = hover(MOB, 'a:\n  Skills:\n  - pot|ion{type=SPEED}');
        assert.match(potion, /Mechanics\/potion/i);
        assert.doesNotMatch(potion, /Consume Effect/);
    });

    test('the hovers in the inline skill that a condition casts', () => {
        const line = (skill: string) =>
            `a:\n  Conditions:\n  - day castinstead [\n    - ${skill} ]`;
        assert.match(hover('Skills/hover.yml', line('dam|age{a=1} @self')), /Mechanics\/damage/i);
        assert.match(hover('Skills/hover.yml', line('damage{ignore|armor=true}')), /`ignorearmor/i);
        assert.match(hover('Skills/hover.yml', line('damage{a=1} @se|lf')), /Targeter/);
        assert.strictEqual(
            hover('Skills/hover.yml', line('dam|age{a=1}').replace('castinstead', 'power')),
            ''
        );
    });

    test('the hover of an Attribute shows the Java class', () => {
        assert.match(
            hover('Skills/hover.yml', 'a:\n  Skills:\n  - damage{ignore|armor=true}'),
            /Type `(Placeholder)?Boolean`/
        );
    });

    test('the hover of a Mechanic shows the Java class of each Attribute', () => {
        assert.match(
            hover('Skills/hover.yml', 'a:\n  Skills:\n  - dam|age{a=1}'),
            /`(Placeholder)?Boolean` \|/
        );
    });

    suite('the store has the Nodes, the text on screen has the Links', () => {
        test('an option that names a mob: `Mount: Zed`', () => {
            shipped.read(nodeFile(MOB, 'Zed:\n  Health: 1\nRider:\n  Template: Zed\n'));
            assert.match(hover(MOB, 'Zed:\n  Health: 1\nRider:\n  Mount: Z|ed\n'), /Type: mob/);
        });

        test('an option of spells names metaskills: `ChildSpells`', () => {
            const SKILL = 'Skills/links.yml';
            shipped.read(
                nodeFile(
                    SKILL,
                    'Child:\n  Skills:\n  - delay 1\nParent:\n  Skills:\n  - skill:Child\n'
                )
            );
            assert.match(
                hover(
                    SKILL,
                    'Child:\n  Skills:\n  - delay 1\nParent:\n  ChildSpells:\n  - Ch|ild\n'
                ),
                /Type: metaskill/
            );
        });
    });
});
