import * as assert from 'assert';

import type { CompletionItem } from 'vscode-languageserver-types';
import { URI } from 'vscode-uri';

import { rowAfter } from '../rowAfter';
import { splitCursor } from '../cursorMarker';
import { defaultSettings } from '../defaultSettings';
import { shippedComposedEnums, shippedDatasets, shippedSigns } from '../shippedDatasets';
import { byPlugin, useDatasets } from '../useDatasets';
import { completionsAt } from '../../../src/core/completions';
import type { Attribute } from '../../../src/core/datasets/types/Attribute';
import type { Enum } from '../../../src/core/datasets/types/Enum';
import type { Mechanic } from '../../../src/core/datasets/types/Mechanic';
import type { SchemaDataset } from '../../../src/core/datasets/types/Schema';
import { doubledSemicolonAt } from '../../../src/core/mechanicLineCompletions';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { attributeAliasUsedInCompletions } from '../../../src/core/packageData';
import { setSettings } from '../../../src/core/settings';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

/*
 * What can be written at a place of a Mechanic line, of a comment, or of a placeholder, as
 * `completionsAt` answers it. The cases are those that 05 pinned through the editor's providers.
 */

/** An item as the user sees it. */
interface Shown {
    /** With the description of its label in brackets, if it has one. */
    label: string;
    /** The text it puts in: its edit's, else its own, else its label. */
    insertText: string;
    /** The command it runs once inserted. */
    command?: string;
    /** What its edit replaces, when it has one: `line:column-line:column`. */
    range?: string;
}

const AGAIN = 'editor.action.triggerSuggest';

function plain(label: string, insertText = label): Shown {
    return { label, insertText };
}

function again(label: string, insertText = label): Shown {
    return { label, insertText, command: AGAIN };
}

function shown(item: CompletionItem): Shown {
    const label = item.labelDetails?.description
        ? `${item.label} (${item.labelDetails.description})`
        : item.label;
    const edit = item.textEdit && 'range' in item.textEdit ? item.textEdit : undefined;
    const result: Shown = { label, insertText: edit?.newText ?? item.insertText ?? item.label };
    if (item.command) {
        result.command = item.command.command;
    }
    if (edit) {
        const { start, end } = edit.range;
        result.range = `${start.line}:${start.character}-${end.line}:${end.character}`;
    }
    return result;
}

function byLabel(a: Shown, b: Shown): number {
    const key = (shown: Shown) => `${shown.label}\u0000${shown.insertText}`;
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

/** Where a request is made. */
interface Place {
    /** The character typed last; else the user asked for completions. */
    trigger?: string;
    /** The folder of the file below `MythicMobs/`: `Mobs/` if not given. */
    folder?: string;
    /** The columns of one indent in the editor: 2 if not given. */
    indent?: number;
}

/** The Nodes in use of every request: the metaskills of a file of skills, which complete. */
const store = new NodeStore();

function fileTypeIn(folder = 'Mobs/') {
    return datasetsInUse().fileTypes.getFileType(
        URI.file(`/srv/MythicMobs/${folder}completions.yml`).toString()
    );
}

/** What the user is offered at the `|` of the text, sorted by label. */
function offered(textWithCursor: string, place: Place = {}): Shown[] {
    const { text, offset } = splitCursor(textWithCursor);
    const items =
        completionsAt(text, offset, fileTypeIn(place.folder), place.trigger, store, {
            indent: place.indent,
        }) ?? [];
    return items.map(shown).sort(byLabel);
}

function assertOffered(textWithCursor: string, place: Place, expected: Shown[]): void {
    assert.deepStrictEqual(offered(textWithCursor, place), [...expected].sort(byLabel));
}

function object(
    name: string,
    attributes: ({ name: string[] } & Partial<Attribute>)[] = [],
    implementsTypes?: string[]
): Mechanic {
    return {
        plugin: 'CoreCompletions',
        class: name,
        name: [name],
        description: `the ${name}`,
        link: '',
        attributes: attributes.map((attribute) => ({
            description: '',
            default_value: '',
            ...attribute,
        })),
        ...(implementsTypes ? { implements: implementsTypes } : {}),
    };
}

const mobSchema: SchemaDataset = {
    Name: { type: 'string', description: '' },
    Skills: { type: 'list', lines: 'mechanic', triggers: ['pinnedtrigger'], description: '' },
    Conditions: { type: 'list', lines: 'condition', description: '' },
    AIGoalSelectors: { type: 'list', lines: 'aigoal', description: '' },
    AITargetSelectors: { type: 'list', lines: 'aitarget', description: '' },
    ConsumeEffects: { type: 'list', lines: 'consumeeffect', description: '' },
};

const metaskillSchema: SchemaDataset = {
    Skills: { type: 'list', lines: 'mechanic', description: '' },
    Conditions: { type: 'list', lines: 'condition', description: '' },
};

const metaskillFile = URI.file('/srv/MythicMobs/Skills/core-metaskills.yml').toString();

const MECHANICS = [
    again('damage', 'damage{$0}'),
    again('message', 'message{$0}'),
    again('skill', 'skill{$0}'),
];
/** Conditions with no Attributes: their names alone. */
const CONDITIONS = [plain('incombat'), plain('onground')];
const COLORS = [plain('BLUE'), plain('RED')];

/** Under a Node of a mob file. */
const mob = (rows: string) => `Pinned:\n${rows}`;
/** In the list of mechanics of a mob, with the cursor at the end. */
const skills = (row: string) => mob(`  Skills:\n  - ${row}|`);
/** In the list of conditions of a mob, with the cursor at the end. */
const conditions = (row: string) => mob(`  Conditions:\n  - ${row}|`);
const SKILLS_FOLDER = { folder: 'Skills/' };

/** The objects of these tests, by their Object type. */
function testObjects(): Record<string, Mechanic[]> {
    return {
        mechanic: [
            object('damage', [
                { name: ['amount', 'a'] },
                { name: ['type', 't'], enum: 'pinnedcolor' },
            ]),
            object('skill', [
                { name: ['skill', 's'] },
                { name: ['conditions'], type: 'list', lines: 'condition' },
            ]),
            object('message', [{ name: ['message', 'm'] }]),
        ],
        condition: [object('incombat'), object('onground')],
        targeter: [object('Self'), object('Target')],
        trigger: [object('onAttack', [], ['pinnedtrigger']), object('onUse', [], ['othertrigger'])],
        aigoal: [object('meleeattack')],
        aitarget: [object('attacker')],
        consumeeffect: [object('heal')],
    };
}

/**
 * Puts in use the Datasets of these tests: their objects, with these others after them by their
 * Object type, their Schemas, condition actions and placeholders, and these Enums too.
 */
function useObjects(
    added: Record<string, Mechanic[]> = {},
    enums: Record<string, Pick<Enum, 'parts'>> = {}
): void {
    const objects = testObjects();
    for (const [type, mechanics] of Object.entries(added)) {
        objects[type] = [...(objects[type] ?? []), ...mechanics];
    }
    useDatasets(
        {
            objects: Object.fromEntries(
                Object.entries(objects).map(([type, mechanics]) => [type, byPlugin(mechanics)])
            ),
            schemas: { mob: mobSchema, metaskill: metaskillSchema },
            enums: {
                pinnedcolor: { values: { RED: {}, BLUE: {} } },
                conditionaction: {
                    values: {
                        true: { description: '' },
                        cast: { description: '', argument: { type: 'enum', enum: 'metaskill' } },
                    },
                },
                ...enums,
            },
            placeholders: {
                MythicMobs: {
                    'caster.name': { aliases: [], description: '', returnType: 'STRING' },
                },
            },
            metaKeywords: [
                {
                    keyword: 'uppercase',
                    originType: 'STRING',
                    returnType: 'STRING',
                    returnValue: '',
                },
                { keyword: 'abs', originType: 'INTEGER', returnType: 'INTEGER', returnValue: '' },
            ],
        },
        { shipped: ['objectTypes', 'fileTypes'] }
    );
}

/** Puts in use the Datasets of these tests, with these other mechanics. */
function useRegistries(...mechanics: Mechanic[]): void {
    useObjects({ mechanic: mechanics });
}

suite('Completions', () => {
    suiteSetup(() => {
        setSettings(defaultSettings());
        useRegistries();

        store.replaceDocument(
            metaskillFile,
            datasetsInUse().fileTypes.getNodeFileType(metaskillFile)!,
            'Fireball:\n  Skills:\n  - damage{a=1}\nIcebolt:\n  Skills:\n  - damage{a=2}\n'
        );
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });

    suite('Objects of a line', () => {
        test('after the dash of a mechanic list, the mechanics', () => {
            assertOffered(skills(''), { trigger: ' ' }, MECHANICS);
            assertOffered(skills(''), {}, MECHANICS);
            assertOffered(
                'Fireball:\n  Skills:\n  - |',
                { trigger: ' ', ...SKILLS_FOLDER },
                MECHANICS
            );
        });

        test('on typing the dash, nothing', () => {
            assertOffered(mob('  Skills:\n  -|'), { trigger: '-' }, []);
        });

        // Accepted, `  -` becomes `  - damage{}`.
        test('asked right after the dash, each mechanic puts a space before itself', () => {
            assertOffered(
                mob('  Skills:\n  -|'),
                {},
                MECHANICS.map((item) => ({
                    ...item,
                    insertText: ` ${item.insertText}`,
                    range: '2:3-2:3',
                }))
            );
        });

        test('asked after the start of a name, the mechanics', () => {
            assertOffered(skills('dam'), {}, MECHANICS);
        });

        test('after the name of a mechanic and a space, no mechanic', () => {
            assertOffered(skills('damage '), { trigger: ' ' }, [
                again('?'),
                again('@'),
                again('~'),
            ]);
        });

        test('in a comment, nothing', () => {
            assertOffered(mob('  Skills:\n  # - |'), { trigger: ' ' }, []);
        });

        test('in the list of an inline metaskill, the mechanics', () => {
            assertOffered(skills('skill{s=[\n    - '), { trigger: ' ' }, MECHANICS);
        });

        test('in a list of conditions in a value, the conditions', () => {
            assertOffered(skills('skill{conditions=[\n    - '), { trigger: ' ' }, CONDITIONS);
        });

        test('after the dash of each other Object type, its objects', () => {
            assertOffered(mob('  AIGoalSelectors:\n  - |'), { trigger: ' ' }, [
                plain('meleeattack'),
            ]);
            assertOffered(mob('  AITargetSelectors:\n  - |'), { trigger: ' ' }, [
                plain('attacker'),
            ]);
            assertOffered(mob('  ConsumeEffects:\n  - |'), { trigger: ' ' }, [plain('heal')]);
        });

        test('below a key that holds no lines, nothing', () => {
            assertOffered(mob('  Name:\n  - |'), { trigger: ' ' }, []);
        });

        // A Mechanic's completion is made at the first request, and every request offers it again.
        test('a second request gets the same items for the Mechanics', () => {
            const skillIn = () => {
                const { text, offset } = splitCursor(skills(''));
                return completionsAt(text, offset, fileTypeIn(), ' ', store)?.find(
                    ({ label }) => label === 'skill'
                );
            };
            const first = skillIn();
            assert.ok(first);
            assert.strictEqual(skillIn(), first);
        });

        test('a mechanic with two names, an item for each, with its description', () => {
            useRegistries({ ...object('heal', [{ name: ['amount'] }]), name: ['heal', 'h'] });
            try {
                const { text, offset } = splitCursor(skills(''));
                const heal = (completionsAt(text, offset, fileTypeIn(), ' ', store) ?? [])
                    .filter(({ detail }) => detail === 'the heal')
                    .map(({ label, insertText }) => `${label}=${insertText}`);
                assert.deepStrictEqual(heal, ['heal=heal{$0}', 'h=h{$0}']);
            } finally {
                useRegistries();
            }
        });

        test('a mechanic with no Attributes of its own, but some of its parent, gets braces', () => {
            // Each child comes before its parent, one in another registry.
            useObjects({
                aigoal: [
                    { ...object('fromothers'), extends: 'mechanic:OtherParent' },
                    { ...object('fromown'), extends: 'OwnParent' },
                    { ...object('fromhidden'), extends: 'HiddenParent' },
                    object('OwnParent', [{ name: ['range'] }]),
                    object('HiddenParent', [{ name: ['secret'], inheritable: false }]),
                ],
                mechanic: [object('OtherParent', [{ name: ['speed'] }])],
            });
            try {
                assertOffered(mob('  AIGoalSelectors:\n  - |'), { trigger: ' ' }, [
                    plain('meleeattack'),
                    again('fromothers', 'fromothers{$0}'),
                    again('fromown', 'fromown{$0}'),
                    plain('fromhidden'),
                    again('OwnParent', 'OwnParent{$0}'),
                    again('HiddenParent', 'HiddenParent{$0}'),
                ]);
            } finally {
                useRegistries();
            }
        });

        test('a Shared name gets braces when one of its mechanics has Attributes', () => {
            useObjects({
                consumeeffect: [{ ...object('heal', [{ name: ['amount'] }]), plugin: 'Other' }],
                aitarget: [{ ...object('attacker'), plugin: 'Other' }],
            });
            try {
                assertOffered(mob('  ConsumeEffects:\n  - |'), { trigger: ' ' }, [
                    again('heal (shared by CoreCompletions and Other)', 'heal{$0}'),
                ]);
                assertOffered(mob('  AITargetSelectors:\n  - |'), { trigger: ' ' }, [
                    plain('attacker (shared by CoreCompletions and Other)', 'attacker'),
                ]);
            } finally {
                useRegistries();
            }
        });
    });

    suite('Names, over what is written of the name', () => {
        const runnerFile = URI.file('/srv/MythicMobs/Skills/runner.yml').toString();

        /** Puts in use objects with a prefix in their names. */
        function usePrefixed(): void {
            useObjects({
                mechanic: [
                    { ...object('geyser'), name: ['effect:geyser', 'e:geyser'] },
                    object('aura', [
                        { name: ['components'], type: 'list', lines: 'auracomponent' },
                    ]),
                ],
                auracomponent: [{ ...object('glow'), name: ['effect:glow', 'e:glow'] }],
                targeter: [object('near:Owner')],
                trigger: [object('on!Hold', [], ['pinnedtrigger'])],
            });
        }

        suiteSetup(() => {
            usePrefixed();
            store.replaceDocument(
                runnerFile,
                datasetsInUse().fileTypes.getNodeFileType(runnerFile)!,
                '# @mechanic\nZzrunner:\n  Skills:\n  - damage{a=1}\n'
            );
        });
        suiteTeardown(() => {
            store.forgetDocument(runnerFile);
            useRegistries();
        });

        /** The items at the `|` of a row of `Skills`, which a request of the user gets. */
        function itemsAt(row: string): CompletionItem[] {
            const { text, offset } = splitCursor(mob(`  Skills:\n  - ${row}`));
            return completionsAt(text, offset, fileTypeIn(), undefined, store) ?? [];
        }

        /** The row once the item of the label is taken, as an editor that inserts writes it. */
        function taken(row: string, label: string, mode?: 'insert' | 'replace'): string {
            return rowAfter(mob(`  Skills:\n  - ${row}`), itemsAt(row), label, mode);
        }

        test('a Lambda Mechanic takes the place of its `skill:`, in any case', () => {
            for (const prefix of ['skill:', 'SKILL:']) {
                assert.strictEqual(taken(`${prefix}Zzr|`, 'skill:Zzrunner'), '  - skill:Zzrunner');
            }
        });

        test('a Lambda Mechanic leaves a `meta:` as it is typed, and is over the name alone', () => {
            for (const prefix of ['meta:', 'META:']) {
                assert.strictEqual(
                    taken(`${prefix}Zzr|`, 'skill:Zzrunner'),
                    `  - ${prefix}Zzrunner`
                );
                // An editor offers an item only where its label matches what its range covers.
                const item = itemsAt(`${prefix}Zzr|`).find(
                    ({ label }) => label === 'skill:Zzrunner'
                );
                const edit = item?.textEdit;
                assert.ok(edit && 'insert' in edit);
                assert.strictEqual(edit.insert.start.character, `  - ${prefix}`.length);
            }
        });

        test('a Lambda Mechanic leaves the `meta:` also where a mechanic has it in its name', () => {
            useRegistries(object('meta:other'));
            try {
                assert.strictEqual(taken('meta:Zzr|', 'skill:Zzrunner'), '  - meta:Zzrunner');
                assert.strictEqual(taken('meta:ot|', 'meta:other'), '  - meta:other');
            } finally {
                usePrefixed();
            }
        });

        test('a mechanic takes the place of its prefix', () => {
            assert.strictEqual(taken('effect:gey|', 'effect:geyser'), '  - effect:geyser');
            assert.strictEqual(taken('e:gey|', 'e:geyser'), '  - e:geyser');
        });

        test('in a list of aura components in a value, one takes the place of its prefix', () => {
            assert.strictEqual(
                taken('aura{components=[\n    - effect:gl|', 'effect:glow'),
                '    - effect:glow'
            );
        });

        test('after a sign, a name takes the place of its prefix', () => {
            assert.strictEqual(taken('damage @near:Ow|', 'near:Owner'), '  - damage @near:Owner');
            assert.strictEqual(taken('damage ~on!Ho|', 'on!Hold'), '  - damage ~on!Hold $0');
        });

        test('in the middle of a name after a sign, it is over the start, or over all where the editor replaces', () => {
            const row = 'damage @near:Ow|ner{a=1} ~onAttack';
            assert.strictEqual(
                taken(row, 'near:Owner'),
                '  - damage @near:Ownerner{a=1} ~onAttack'
            );
            assert.strictEqual(
                taken(row, 'near:Owner', 'replace'),
                '  - damage @near:Owner{a=1} ~onAttack'
            );
        });

        // VS Code converts an item once: a new one for each Mechanic would cost at every request.
        test('with no prefix typed, the items have no range, and those of the Datasets are the same ones', () => {
            for (const row of ['|', 'dam|', 'Zzr|', 'damage @|', 'damage @ne|']) {
                const items = itemsAt(row);
                const secondItems = itemsAt(row);
                assert.ok(items.length > 0, row);
                for (const [index, item] of items.entries()) {
                    assert.strictEqual(item.textEdit, undefined, `${item.label} at ${row}`);
                    if (item.label !== 'skill:Zzrunner') {
                        assert.strictEqual(secondItems[index], item, `${item.label} at ${row}`);
                    }
                }
            }
            const lambda = itemsAt('Zzr|').find(({ label }) => label === 'skill:Zzrunner');
            assert.strictEqual(lambda?.insertText, 'skill:Zzrunner');
        });

        test('right after `skill:` or `meta:`, the metaskills, over nothing', () => {
            for (const prefix of ['skill:', 'meta:']) {
                assertOffered(skills(prefix), { trigger: ':' }, [
                    again('Fireball', 'Fireball{$0}'),
                    again('Icebolt', 'Icebolt{$0}'),
                    again('Zzrunner', 'Zzrunner{$0}'),
                ]);
            }
        });
    });

    suite('After the mechanic of a line', () => {
        const NEXT = [again('?'), again('@'), again('~')];

        test('a condition, a targeter and a trigger', () => {
            assertOffered(skills('damage{amount=1} '), { trigger: ' ' }, NEXT);
            assertOffered(skills('damage '), {}, NEXT);
        });

        test('in a metaskill file, no trigger', () => {
            assertOffered(
                'Fireball:\n  Skills:\n  - damage{amount=1} |',
                { trigger: ' ', ...SKILLS_FOLDER },
                [again('?'), again('@')]
            );
        });

        test('after a targeter, no other targeter; after a trigger, no other trigger', () => {
            assertOffered(skills('damage @self '), { trigger: ' ' }, [again('?'), again('~')]);
            assertOffered(skills('damage ~onAttack '), { trigger: ' ' }, [again('?'), again('@')]);
        });

        test('after an inline condition, only another condition', () => {
            assertOffered(skills('damage ?incombat '), { trigger: ' ' }, [again('?')]);
        });

        test('inside the braces, nothing', () => {
            assertOffered(skills('damage{a=1; '), { trigger: ' ' }, []);
        });
    });

    suite('Conditions', () => {
        const OPERATORS = [again('&&', '&& $0'), again('||', '|| $0')];
        const ACTIONS = [again('cast', 'cast $0'), again('true', 'true $0')];

        // `cast` takes a `metaskill`, which draws from every metaskill while the Datasets say so.
        suiteSetup(() =>
            useObjects(
                {},
                shippedComposedEnums((name) => name === 'metaskill')
            )
        );
        suiteTeardown(() => useRegistries());

        test('after the dash, the conditions and a bracket', () => {
            const expected = [again('(', '( $0 )'), ...CONDITIONS];
            assertOffered(conditions(''), { trigger: ' ' }, expected);
            assertOffered(conditions(''), {}, expected);
        });

        test('after a condition or its action, the operators in open brackets alone', () => {
            const places: [row: string, actions: boolean, operators: boolean][] = [
                ['incombat ', true, false],
                ['incombat{} ', true, false],
                ['( incombat ) ', true, false],
                ['incombat true ', false, false],
                ['( incombat ', true, true],
                ['( incombat{} ', true, true],
                ['(( incombat ) ', true, true],
                ['(incombat\n    && incombat ', true, true],
                ['( incombat true ', false, true],
                ['incombat{a=(} ', true, false],
                ['( incombat )\n  - incombat ', true, false],
            ];
            for (const [row, actions, operators] of places) {
                assertOffered(conditions(row), { trigger: ' ' }, [
                    ...(actions ? ACTIONS : []),
                    ...(operators ? OPERATORS : []),
                ]);
            }
        });

        test('after an action that takes a metaskill, the metaskills', () => {
            assertOffered(conditions('incombat cast '), { trigger: ' ' }, [
                again('Fireball', 'Fireball $0'),
                again('Icebolt', 'Icebolt $0'),
            ]);
        });

        suite('in the skill that a condition casts', () => {
            /** In the skill, on a row of its own, with the cursor at the end. */
            const inCast = (skill: string) => conditions(`incombat cast [\n    ${skill}`);
            const inAttribute = (skill: string) => skills(`skill{unknown=[\n    ${skill}`);
            const NAMES = ['damage', 'message', 'skill'];
            const AFTER_CONDITION = ['&&', 'cast', 'true', '||'];

            test('what a skill in an attribute has', () => {
                const places: [skill: string, trigger: string | undefined, labels: string[]][] = [
                    ['- ', ' ', NAMES],
                    ['- dam', undefined, NAMES],
                    ['- damage{a=1} ', ' ', ['?', '@']],
                    ['- damage @', '@', ['Self', 'Target']],
                    ['- damage{', '{', ['amount, a', 'type, t']],
                    ['- damage{t=', '=', ['BLUE', 'RED']],
                    ['- damage{a=1; ', ' ', []],
                    ['- message{m=hello ', ' ', []],
                    ['- skill:', ':', ['Fireball', 'Icebolt']],
                    ['- skill{conditions=[', '[', ['Conditions']],
                    ['- damage ?(incombat ', ' ', AFTER_CONDITION],
                ];
                for (const [skill, trigger, labels] of places) {
                    const labelsOf = (row: string) =>
                        offered(row, { trigger }).map(({ label }) => label);
                    assert.deepStrictEqual(labelsOf(inCast(skill)), labels, skill);
                    // No condition runs on a Trigger.
                    const others = labelsOf(inAttribute(skill)).filter((label) => label !== '~');
                    assert.deepStrictEqual(others, labels, skill);
                }
            });

            test('its list, after the bracket', () => {
                const list = [again('Inline Metaskill', '\n  - $0\n  ')];
                assertOffered(conditions('incombat cast ['), { trigger: '[' }, list);
                assertOffered(conditions('incombat cast ['), {}, list);
                assertOffered(conditions('incombat true ['), { trigger: '[' }, []);
                assertOffered(conditions('incombat cast[ '), { trigger: ' ' }, []);
            });
        });

        test('in an open bracket, both brackets and the conditions', () => {
            assertOffered(conditions('( '), { trigger: ' ' }, [
                again('(', '( $0 )'),
                again(')', ') $0'),
                ...CONDITIONS,
            ]);
            assertOffered(conditions('incombat && '), { trigger: ' ' }, [
                again('(', '( $0 )'),
                ...CONDITIONS,
            ]);
        });

        test('on typing the bracket, in a comment, or in the braces, nothing', () => {
            assertOffered(conditions('('), { trigger: '(' }, []);
            assertOffered(mob('  Conditions:\n  # - |'), { trigger: ' ' }, []);
            assertOffered(conditions('incombat{'), {}, []);
        });

        test('in a list of mechanics, no condition grammar', () => {
            assertOffered(skills('damage{} '), { trigger: ' ' }, [
                again('?'),
                again('@'),
                again('~'),
            ]);
        });
    });

    suite('Targeters', () => {
        const TARGETERS = [plain('Self'), plain('Target')];

        test('after `@`, the targeters', () => {
            assertOffered(skills('damage @'), { trigger: '@' }, TARGETERS);
            assertOffered(skills('damage @Se'), {}, TARGETERS);
        });

        test('in a list of conditions, nothing', () => {
            assertOffered(conditions('incombat @'), { trigger: '@' }, []);
        });
    });

    suite('Triggers', () => {
        const TRIGGERS = [again('onAttack', 'onAttack $0')];

        test('after `~`, the triggers of the types that the key runs on', () => {
            assertOffered(skills('damage ~'), { trigger: '~' }, TRIGGERS);
            assertOffered(skills('damage ~'), {}, TRIGGERS);
        });

        test('in a list of conditions, or in a metaskill file, nothing', () => {
            assertOffered(conditions('incombat ~'), { trigger: '~' }, []);
            assertOffered(
                'Fireball:\n  Skills:\n  - damage ~|',
                { trigger: '~', ...SKILLS_FOLDER },
                []
            );
        });
    });

    suite('Inline conditions', () => {
        /** What each longer sign of a condition has after this one. */
        const restOf = (sign: string) =>
            shippedSigns('condition')
                .filter((longer) => longer !== sign && longer.startsWith(sign))
                .map((longer) => again(longer.substring(sign.length)));

        test('after `?`, the conditions and what can follow it', () => {
            const rest = restOf('?');
            assert.ok(rest.length > 0);
            assertOffered(skills('damage ?'), { trigger: '?' }, [...rest, ...CONDITIONS]);
        });

        test('each sign that can follow says what it means', () => {
            const { text, offset } = splitCursor(skills('damage ?'));
            const rest = completionsAt(text, offset, fileTypeIn(), '?', store)!.find(
                ({ label }) => label === '~!'
            );
            assert.strictEqual(
                rest?.documentation,
                shippedDatasets().objectTypes.condition.signs!['?~!']
            );
        });

        test('after `?~` or `?@`, the conditions and what can follow it, and no trigger or targeter', () => {
            assertOffered(skills('damage ?~'), { trigger: '~' }, [...restOf('?~'), ...CONDITIONS]);
            assertOffered(skills('damage ?@'), { trigger: '@' }, [...restOf('?@'), ...CONDITIONS]);
        });

        test('after `?!`, `?~!` or `?@!`, the conditions', () => {
            for (const sign of ['?!', '?~!', '?@!']) {
                assertOffered(skills(`damage ${sign}`), { trigger: '!' }, CONDITIONS);
            }
        });

        test('asked in the name of an inline condition, the conditions', () => {
            assertOffered(skills('damage ?inc'), {}, CONDITIONS);
        });

        test('after a `?` or `!` not at the start of a word, nothing', () => {
            assertOffered(skills('damage{a=?'), { trigger: '?' }, []);
            assertOffered(skills('damage !'), { trigger: '!' }, []);
        });

        test('in a list of conditions, nothing', () => {
            assertOffered(conditions('incombat ?'), { trigger: '?' }, []);
        });

        suite('in a group', () => {
            const OPEN = again('(', '( $0 )');
            const CLOSE = again(')', ') $0');
            const AFTER_CONDITION = [
                again('&&', '&& $0'),
                again('||', '|| $0'),
                again('cast', 'cast $0'),
                again('true', 'true $0'),
            ];

            test('after a bracket or an operator, the conditions and the brackets', () => {
                const expected = [OPEN, CLOSE, ...CONDITIONS];
                for (const sign of shippedSigns('condition')) {
                    assertOffered(skills(`damage ${sign}(`), { trigger: '(' }, expected);
                }
                assertOffered(skills('damage ?('), {}, expected);
                assertOffered(skills('damage ?( '), { trigger: ' ' }, expected);
                assertOffered(skills('damage ?(incombat && '), { trigger: ' ' }, expected);
                assertOffered(skills('damage ?(incombat && ('), { trigger: '(' }, expected);
                assertOffered(skills('skill{s=[ - damage ?('), { trigger: '(' }, expected);
            });

            test('on typing the first letter of an operator, nothing', () => {
                assertOffered(skills('damage ?(incombat &'), { trigger: '&' }, []);
            });

            test('asked in a name, the conditions', () => {
                assertOffered(skills('damage ?(inc'), {}, CONDITIONS);
            });

            test('after a condition, the actions and the operators, and no sign', () => {
                assertOffered(skills('damage ?(incombat '), { trigger: ' ' }, AFTER_CONDITION);
                assertOffered(skills('damage ?((incombat) '), { trigger: ' ' }, AFTER_CONDITION);
            });

            test('after the group, what follows an inline condition', () => {
                assertOffered(skills('damage ?(incombat) '), { trigger: ' ' }, [again('?')]);
                assertOffered(skills('damage ?(incombat) ?'), { trigger: '?' }, [
                    ...restOf('?'),
                    ...CONDITIONS,
                ]);
            });
        });
    });

    suite('Metaskills', () => {
        test('after `=[`, an inline metaskill, one indent of the editor deeper', () => {
            assertOffered(skills('skill{s=['), { trigger: '[' }, [
                again('Inline Metaskill', '\n  - $0\n  '),
            ]);
            assertOffered(skills('skill{s=['), { trigger: '[', indent: 4 }, [
                again('Inline Metaskill', '\n    - $0\n    '),
            ]);
        });

        test('after the `=[` of an attribute that holds conditions, a list of them', () => {
            assertOffered(skills('skill{conditions=['), { trigger: '[' }, [
                again('Conditions', '\n  - $0\n  '),
            ]);
            assertOffered(skills('skill{conditions=['), {}, [again('Conditions', '\n  - $0\n  ')]);
        });

        test('after the `=[` of an attribute that holds aura components, a list of them', () => {
            useRegistries(
                object('aura', [{ name: ['components'], type: 'list', lines: 'auracomponent' }])
            );
            try {
                assertOffered(skills('aura{components=['), { trigger: '[' }, [
                    again('Aura Components', '\n  - $0\n  '),
                ]);
            } finally {
                useRegistries();
            }
        });

        test('on an AI goal, after the `=[` of an attribute that holds conditions, and no other', () => {
            const goals = (row: string) => mob(`  AIGoalSelectors:\n  - ${row}|`);
            useObjects({
                aigoal: [
                    object('flee', [
                        { name: ['mobconditions'], type: 'list', lines: 'condition' },
                        { name: ['types'], enum: 'pinnedcolor' },
                    ]),
                ],
            });
            try {
                assertOffered(goals('flee{mobconditions=['), { trigger: '[' }, [
                    again('Conditions', '\n  - $0\n  '),
                ]);
                assertOffered(goals('flee{types=['), { trigger: '[' }, []);
                assertOffered(goals('flee{mobconditons=['), { trigger: '[' }, []);
                assertOffered(goals('nosuchgoal{conditions=['), { trigger: '[' }, []);
            } finally {
                useRegistries();
            }
        });

        test('after the `=[` of an attribute whose Enum is of something else, nothing', () => {
            useRegistries(
                object('paint', [{ name: ['colors'], enum: 'pinnedcolor' }, { name: ['onend'] }])
            );
            try {
                assertOffered(skills('paint{colors=['), { trigger: '[' }, []);
                const metaskill = [again('Inline Metaskill', '\n  - $0\n  ')];
                // Some attributes that hold a metaskill have no Enum in the Datasets.
                assertOffered(skills('paint{onend=['), { trigger: '[' }, metaskill);
                assertOffered(skills('paint{nosuch=['), { trigger: '[' }, metaskill);
            } finally {
                useRegistries();
            }
        });

        test('after `=[` in a list of conditions, nothing', () => {
            assertOffered(conditions('skill{s=['), { trigger: '[' }, []);
        });

        test('after `skill:`, the metaskills', () => {
            assertOffered(skills('skill:'), { trigger: ':' }, [
                again('Fireball', 'Fireball{$0}'),
                again('Icebolt', 'Icebolt{$0}'),
            ]);
        });

        test('after `meta:`, in any case, the metaskills', () => {
            for (const prefix of ['meta:', 'META:', 'skill{s=[ - Meta:']) {
                assertOffered(skills(prefix), { trigger: ':' }, [
                    again('Fireball', 'Fireball{$0}'),
                    again('Icebolt', 'Icebolt{$0}'),
                ]);
            }
        });

        test('a metaskill whose name has a blank is not offered where a blank ends the name', () => {
            const old = 'file:///srv/MythicMobs/Skills/old.yml';
            const text = '# @mechanic\n# Burns\nBig Fire:\n  Skills: []\n';
            // With the Enum of the metaskills, `cast` takes one.
            useObjects(
                {},
                shippedComposedEnums((name) => name === 'metaskill')
            );
            store.replaceDocument(old, datasetsInUse().fileTypes.getNodeFileType(old)!, text);
            try {
                assert.ok(store.getNode('metaskill', 'Big Fire'));
                for (const row of [skills('skill:'), conditions('incombat cast '), skills('')]) {
                    const labels = offered(row).map(({ label }) => label);
                    assert.ok(labels.length > 0, row);
                    assert.ok(!labels.some((label) => label.includes('Big')), row);
                }
            } finally {
                store.forgetDocument(old);
                useRegistries();
            }
        });

        test('after another mechanic and `:`, or in a list of conditions, nothing', () => {
            assertOffered(skills('damage:'), { trigger: ':' }, []);
            assertOffered(conditions('skill:'), { trigger: ':' }, []);
        });

        test('after a mechanic whose name ends in `skill` or `meta`, nothing', () => {
            assertOffered(skills('castmeta:'), { trigger: ':' }, []);
            assertOffered(skills('xskill:'), { trigger: ':' }, []);
        });
    });

    suite('Attributes', () => {
        const ATTRIBUTES = [plain('amount, a', 'amount='), again('type, t', 'type=')];

        test('after the brace, the attributes of the mechanic', () => {
            assertOffered(skills('damage{'), { trigger: '{' }, ATTRIBUTES);
        });

        test('after `;`, the attributes of the mechanic', () => {
            assertOffered(skills('damage{amount=1;'), { trigger: ';' }, ATTRIBUTES);
            assertOffered(skills('damage{amount=1;'), {}, ATTRIBUTES);
        });

        test('asked at the start of the row below the brace, the attributes', () => {
            assertOffered(skills('damage{\n'), {}, ATTRIBUTES);
        });

        test('asked at the start of the row below the brace, with CRLF rows, the attributes', () => {
            assertOffered(skills('damage{\n').replace(/\n/g, '\r\n'), {}, ATTRIBUTES);
        });

        test('after a second `;`, or a `;` after the brace, nothing', () => {
            assertOffered(skills('damage{amount=1;;'), { trigger: ';' }, []);
            assertOffered(skills('damage{;'), { trigger: ';' }, []);
        });

        test('with no key above, or an unknown mechanic, nothing', () => {
            assertOffered(mob('  - damage{|'), { trigger: '{' }, []);
            assertOffered(skills('nosuch{'), { trigger: '{' }, []);
        });

        suite('by attributeAliasUsedInCompletions', () => {
            suiteSetup(() =>
                useRegistries(
                    object('aura', [{ name: ['radius', 'r', 'rad'] }]),
                    object('nameless', [{ name: [] }, { name: ['radius', 'r'] }])
                )
            );
            suiteTeardown(() => {
                useRegistries();
                setSettings(defaultSettings());
            });

            const bySetting: Record<attributeAliasUsedInCompletions, Shown[]> = {
                main: [plain('radius, r, rad', 'radius=')],
                shorter: [plain('r, radius, rad', 'r=')],
                longer: [plain('radius, r, rad', 'radius=')],
            };
            for (const setting of attributeAliasUsedInCompletions) {
                test(`${setting}: the name it inserts comes first`, () => {
                    setSettings(
                        defaultSettings({ attributeAliasUsedInCompletions: () => setting })
                    );
                    const expected = bySetting[setting];
                    assertOffered(skills('aura{'), { trigger: '{' }, expected);
                });
            }

            test('none set: the names in their order', () => {
                setSettings(defaultSettings({ attributeAliasUsedInCompletions: () => undefined }));
                assertOffered(skills('aura{'), { trigger: '{' }, bySetting.main);
            });

            test('an attribute with no names is left out', () => {
                setSettings(defaultSettings({ attributeAliasUsedInCompletions: () => 'shorter' }));
                assertOffered(skills('nameless{'), { trigger: '{' }, [plain('r, radius', 'r=')]);
            });
        });
    });

    suite('A second `;`', () => {
        /** What goes before the completions answer at the `|`, as `line:column-line:column`. */
        function removed(textWithCursor: string, trigger?: string): string | undefined {
            const { text, offset } = splitCursor(textWithCursor);
            const range = doubledSemicolonAt(text, offset, fileTypeIn(), trigger, store);
            return (
                range &&
                `${range.start.line}:${range.start.character}-${range.end.line}:${range.end.character}`
            );
        }

        test('in the braces of an object, it goes', () => {
            assert.strictEqual(removed(skills('damage{amount=1;;'), ';'), '2:20-2:21');
            assert.strictEqual(removed(skills('damage{;'), ';'), '2:11-2:12');
            assert.strictEqual(removed(skills('damage{amount=1;;')), '2:20-2:21');
        });

        test('after one `;`, or outside braces, or in a comment, nothing goes', () => {
            assert.strictEqual(removed(skills('damage{amount=1;'), ';'), undefined);
            assert.strictEqual(removed(mob('  Name: a;;|'), ';'), undefined);
            assert.strictEqual(removed(mob('  Skills:\n  # - damage{;;|'), ';'), undefined);
        });
    });

    suite('Attribute values', () => {
        test('after `=` or `,`, the values of the Enum of the attribute', () => {
            assertOffered(skills('damage{type='), { trigger: '=' }, COLORS);
            assertOffered(skills('damage{type=RED,'), { trigger: ',' }, COLORS);
            assertOffered(skills('damage{type=R'), {}, COLORS);
        });

        test('in quotes that hold a sign of the line, and after them, those of the place', () => {
            for (const quote of ["'", '"']) {
                for (const text of ['a;b=c', 'a} @b', 'a [b', 'a {b']) {
                    const written = `${quote}${text}${quote}`;
                    const row = `damage{amount=${written};type=`;
                    assertOffered(skills(row), { trigger: '=' }, COLORS);
                    assertOffered(skills(`damage{type=${written},`), { trigger: ',' }, COLORS);
                    assert.deepStrictEqual(
                        offered(skills(`damage{amount=${written}} @`), { trigger: '@' }),
                        offered(skills('damage{amount=1} @'), { trigger: '@' }),
                        written
                    );
                }
                assertOffered(mob(`  Skills:\n  - damage{type=${quote}R|${quote}}`), {}, COLORS);
            }
        });

        test('after an attribute with no Enum, nothing', () => {
            assertOffered(skills('damage{amount='), { trigger: '=' }, []);
        });

        suite('over what is written of the value', () => {
            suiteSetup(() =>
                useObjects(
                    { mechanic: [object('bind', [{ name: ['value'], enum: 'pinnedprefixed' }])] },
                    {
                        pinnedprefixed: {
                            parts: [
                                { source: 'values', values: ['HEALTH'], prefix: 'stat.' },
                                { source: 'values', values: ['sharpness'], prefix: 'minecraft:' },
                                { source: 'values', values: ['PLAIN'] },
                            ],
                        },
                    }
                )
            );
            suiteTeardown(() => useRegistries());

            /** The row once the item of the label is taken, as an editor that inserts writes it. */
            function taken(row: string, label: string, mode?: 'insert' | 'replace'): string {
                const marked = mob(`  Skills:\n  - ${row}`);
                const { text, offset } = splitCursor(marked);
                const items = completionsAt(text, offset, fileTypeIn(), undefined, store);
                return rowAfter(marked, items, label, mode);
            }

            test('a value takes the place of its prefix', () => {
                for (const before of ['', 'PLAIN,', '"', '"PLAIN,']) {
                    for (const written of ['', 'stat.', 'stat.he']) {
                        assert.strictEqual(
                            taken(`bind{value=${before}${written}|`, 'stat.HEALTH'),
                            `  - bind{value=${before}stat.HEALTH`
                        );
                    }
                    assert.strictEqual(
                        taken(`bind{value=${before}minecraft:sh|`, 'minecraft:sharpness'),
                        `  - bind{value=${before}minecraft:sharpness`
                    );
                }
            });

            test('a value with no prefix takes the place of its start', () => {
                assert.strictEqual(taken('bind{value=PL|}', 'PLAIN'), '  - bind{value=PLAIN}');
            });

            test('after a prefix that no value has, a value leaves the prefix', () => {
                for (const before of ['', 'PLAIN,', '"']) {
                    assert.strictEqual(
                        taken(`bind{value=${before}mythic:pl|`, 'PLAIN'),
                        `  - bind{value=${before}mythic:PLAIN`
                    );
                }
            });

            test('in the name of the attribute, or before its `=`, no value', () => {
                for (const row of [
                    'bind{val|ue=PLAIN}',
                    'bind{value|=PLAIN}',
                    'bind{a=1;value|=P}',
                ]) {
                    const values = offered(mob(`  Skills:\n  - ${row}`));
                    assert.ok(!values.some(({ label }) => label === 'PLAIN'), row);
                }
            });

            test('in the middle of a value, it is over the start, or over all where the editor replaces', () => {
                const row = 'bind{value=stat.HE|ALTH;a=1}';
                assert.strictEqual(
                    taken(row, 'stat.HEALTH'),
                    '  - bind{value=stat.HEALTHALTH;a=1}'
                );
                assert.strictEqual(
                    taken(row, 'stat.HEALTH', 'replace'),
                    '  - bind{value=stat.HEALTH;a=1}'
                );
            });

            test('after a closing quote, a blank or a placeholder, no value', () => {
                for (const value of ['"PLAIN"|', 'PLAIN |', '<caster.|']) {
                    const values = offered(mob(`  Skills:\n  - bind{value=${value}`));
                    assert.ok(!values.some(({ label }) => label === 'PLAIN'), value);
                }
            });
        });
    });

    suite('Which keys hold mechanic lines', () => {
        test('in a file with a type, only its Schema says', () => {
            assertOffered(mob('  Skills:\n  - |'), { trigger: ' ' }, MECHANICS);
            assertOffered(mob('  Other:\n  - |'), { trigger: ' ' }, []);
        });

        test('in a file with no type, no key holds them', () => {
            for (const key of Object.keys(mobSchema).filter((key) => key !== 'Name')) {
                assertOffered(mob(`  ${key}:\n  - |`), { trigger: ' ', folder: '' }, []);
            }
        });
    });

    suite('Placeholders', () => {
        const ROOTS = [again('caster', 'caster.'), again('placeholder', 'placeholder.')];

        test('after `<`, the first segments', () => {
            assertOffered(skills('message{m=<'), { trigger: '<' }, ROOTS);
        });

        test('after a placeholder and `.`, typed or asked, its Meta keywords', () => {
            const KEYWORDS = [again('uppercase', 'uppercase.'), plain('uppercase>')];
            assertOffered(skills('message{m=<caster.name.'), { trigger: '.' }, KEYWORDS);
            assertOffered(skills('message{m=<caster.name.'), {}, KEYWORDS);
        });

        test("a case's value takes the place of its prefix, and leaves the next segment", () => {
            useDatasets({
                enums: {
                    pinnedprefixed: {
                        parts: [{ source: 'values', values: ['sharpness'], prefix: 'minecraft:' }],
                    },
                },
                placeholders: {
                    MythicMobs: {
                        'caster.level.[pinnedprefixed]': {
                            aliases: [],
                            description: '',
                            returnType: 'INTEGER',
                        },
                    },
                },
            });
            try {
                const row = '<caster.level.minecraft:sh|arp.abs>';
                const { text, offset } = splitCursor(row);
                const items = completionsAt(text, offset, undefined, undefined, store);
                const label = 'minecraft:sharpness';
                assert.strictEqual(
                    rowAfter(row, items, label),
                    '<caster.level.minecraft:sharpness>arp.abs>'
                );
                assert.strictEqual(
                    rowAfter(row, items, label, 'replace'),
                    '<caster.level.minecraft:sharpness>.abs>'
                );
            } finally {
                useRegistries();
            }
        });

        test('after a `.` outside a placeholder, nothing', () => {
            assertOffered(mob('  Speed: 0.|'), { trigger: '.' }, []);
        });

        test('in a comment, nothing', () => {
            assertOffered(mob('  # <|'), { trigger: '<' }, []);
            assertOffered(mob('  # <|'), {}, []);
        });
    });

    suite('Comment tags', () => {
        const TAGS = [
            plain('author', 'author $0'),
            again('extend', 'extend $0'),
            plain('link', 'link $0'),
            plain('mechanic', 'mechanic $0'),
            again('param', 'param {$1} ${2:paramName} - ${3:description}'),
            plain('plugin', 'plugin $0'),
        ];

        test('after `# @` in a metaskill file, the tags', () => {
            assertOffered('Fireball:\n# @|', { trigger: '@', ...SKILLS_FOLDER }, TAGS);
        });

        test('in a mob file, or not right after `# `, nothing', () => {
            assertOffered(mob('# @|'), { trigger: '@' }, []);
            assertOffered('Fireball:\n#  @|', { trigger: '@', ...SKILLS_FOLDER }, []);
        });

        test('after `@extend`, the classes of the mechanics, over the one written', () => {
            const classes = (range: string) =>
                ['damage', 'message', 'skill'].map((name) => ({ ...plain(name), range }));
            for (const trigger of [undefined, ' ']) {
                assertOffered('# @extend |', { trigger, ...SKILLS_FOLDER }, classes('0:10-0:10'));
            }
            assertOffered('# @extend da|mage', SKILLS_FOLDER, classes('0:10-0:16'));
            assertOffered('# @extend damage |', SKILLS_FOLDER, []);
            assertOffered('# @extend |', {}, []);
            assertOffered('  # @extend |', SKILLS_FOLDER, []);
        });

        test('in the braces of `@param`, the Enums, over the one written', () => {
            // The Enums of the code are in each set, beside those of these tests.
            const enums = (range: string) =>
                ['boolean', 'color', 'conditionaction', 'pinnedcolor', 'rgbcolor'].map((name) => ({
                    ...plain(name),
                    range,
                }));
            for (const trigger of [undefined, '{']) {
                assertOffered(
                    '# @param {|} name - text',
                    { trigger, ...SKILLS_FOLDER },
                    enums('0:10-0:10')
                );
            }
            assertOffered('# @param {pin|ned} name', SKILLS_FOLDER, enums('0:10-0:16'));
            assertOffered('# @param {a,|} name', SKILLS_FOLDER, []);
            assertOffered('# @param {a} |', SKILLS_FOLDER, []);
        });

        // Such an Enum is named by its values, with commas between them.
        test('the Enum of the values that an attribute lists itself is not offered', () => {
            useRegistries(object('turn', [{ name: ['side'], values: ['left', 'right'] }]));
            try {
                const { text, offset } = splitCursor('# @param {|}');
                const items =
                    completionsAt(text, offset, fileTypeIn(SKILLS_FOLDER.folder), '{', store) ?? [];
                assert.deepStrictEqual(
                    items.filter(({ label }) => label.includes(',')),
                    []
                );
            } finally {
                useRegistries();
            }
        });
    });

    suite('Line comment', () => {
        const check = (name: string) => ({ ...plain(name), range: '1:35-1:35' });
        const CHECKS = [
            check('disabled-plugin-name'),
            check('dropped-text'),
            check('duplicate-attribute'),
            check('duplicate-entry'),
            check('duplicate-key'),
            check('duplicate-template'),
            check('missing-node'),
            check('name-case'),
            check('style'),
            check('unknown-name'),
        ];

        test('after the tag, the Checks', () => {
            assertOffered(mob('  # mythicscribe-disable-next-line |'), { trigger: ' ' }, CHECKS);
        });

        test('after a comma, the Checks that the comment does not name yet, over the name', () => {
            assertOffered(
                mob('  # mythicscribe-disable-next-line missing-node,unk|'),
                { trigger: ',' },
                CHECKS.filter(({ label }) => label !== 'missing-node').map((shown) => ({
                    ...shown,
                    range: '1:48-1:51',
                }))
            );
        });

        test('in a name, the Checks over the whole name, not the next one', () => {
            assertOffered(
                mob('  # mythicscribe-disable-next-line un|known-name, missing-node'),
                {},
                CHECKS.filter(({ label }) => label !== 'missing-node').map((shown) => ({
                    ...shown,
                    range: '1:35-1:47',
                }))
            );
        });

        test('each says what its Check reports', () => {
            const { text, offset } = splitCursor(mob('  # mythicscribe-disable-next-line |'));
            const items = completionsAt(text, offset, fileTypeIn(), ' ', store) ?? [];
            const missing = items.find((item) => item.label === 'missing-node');
            assert.match(JSON.stringify(missing?.documentation), /no file defines/);
        });

        test('in another comment, or in a file with no Nodes, nothing', () => {
            assertOffered(mob('  # a comment |'), { trigger: ' ' }, []);
            assertOffered(
                '# mythicscribe-disable-next-line |',
                { trigger: ' ', folder: 'NoSuchFolder/' },
                []
            );
        });
    });

    test('asked with no trigger, each place answers as its family does on its trigger', () => {
        const places: [string, Place, string][] = [
            ['Fireball:\n# @|', SKILLS_FOLDER, '@'],
            [mob('  # mythicscribe-disable-next-line |'), {}, ' '],
            [skills('message{m=<'), {}, '<'],
            [skills('damage @'), {}, '@'],
            [mob('  |'), {}, '\n'],
        ];
        for (const [text, place, trigger] of places) {
            const onTrigger = offered(text, { ...place, trigger });
            assert.notDeepStrictEqual(onTrigger, [], text);
            assert.deepStrictEqual(offered(text, place), onTrigger, text);
        }
    });
});
