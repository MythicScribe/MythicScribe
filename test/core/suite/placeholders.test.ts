import * as assert from 'assert';

import type { CompletionItem } from 'vscode-languageserver-types';

import { splitCursor } from '../cursorMarker';
import { DESCRIPTION_WITH_LINKS, taggedFor } from '../linksInDescriptions';
import { completionsAt } from '../../../src/core/completions';
import { mergePlaceholderDatasets } from '../../../src/core/datasets/ScribePlaceholder';
import type { Datasets, MetaKeyword } from '../../../src/core/datasets/types/generated';
import type { Placeholder } from '../../../src/core/datasets/types/Placeholder';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import { noNodesInUse } from '../../../src/core/mythicnodes/nodesInUse';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { listing, useDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

function placeholder(fields: Partial<Placeholder> = {}): Placeholder {
    return { aliases: [], description: '', returnType: 'ALL', ...fields };
}

/** Puts in use a set of these placeholders, of MythicMobs, these Meta keywords and these Datasets. */
function usePlaceholders(
    placeholders: Record<string, Placeholder>,
    metaKeywords: MetaKeyword[] = [],
    datasets: Datasets = {}
): void {
    useDatasets({ ...datasets, placeholders: { MythicMobs: placeholders }, metaKeywords });
}

/** Each segment that a written placeholder reads to, as `node name start-end`. */
function segmentsOf(written: string): string[] {
    return datasetsInUse()
        .placeholders.parseWritten(written, noNodesInUse)
        .segments.map(({ node, name, start, end }) => `${node} ${name} ${start}-${end}`);
}

suite('A written placeholder', () => {
    suiteSetup(() =>
        usePlaceholders(
            {
                'caster.stat.[Stat]': placeholder(),
                'caster.var.[VariableName]': placeholder(),
            },
            [
                {
                    keyword: 'clamp{min=[Float];max=[Float]}',
                    originType: 'ALL',
                    returnType: 'STRING',
                    returnValue: '',
                },
            ],
            { enums: { stat: listing('STR') } }
        )
    );
    suiteTeardown(() => useDatasets());

    test('each segment, with its place', () => {
        assert.deepStrictEqual(
            datasetsInUse().placeholders.parseWritten('caster.stat.STR', noNodesInUse).parsed,
            true
        );
        assert.deepStrictEqual(segmentsOf('caster.stat.STR'), [
            'caster caster 0-6',
            'stat stat 7-11',
            '[stat] STR 12-15',
        ]);
    });

    test('a segment with arguments: its name without them, its place with them', () => {
        assert.deepStrictEqual(segmentsOf('caster.var.x.clamp{min=1;max=2}'), [
            'caster caster 0-6',
            'var var 7-10',
            '[variablename] x 11-12',
            'clamp clamp 13-31',
        ]);
    });

    test('a `.` in an argument group does not end the segment', () => {
        const parsed = datasetsInUse().placeholders.parseWritten(
            'caster.var.x.clamp{min=1.5;max=2.5}',
            noNodesInUse
        );
        assert.strictEqual(parsed.parsed, true);
        assert.deepStrictEqual(segmentsOf('caster.var.x.clamp{min=1.5;max=2.5}'), [
            'caster caster 0-6',
            'var var 7-10',
            '[variablename] x 11-12',
            'clamp clamp 13-35',
        ]);
    });

    test('the segments up to the first unknown one, and that it did not parse', () => {
        const parsed = datasetsInUse().placeholders.parseWritten(
            'caster.nothing.STR',
            noNodesInUse
        );
        assert.strictEqual(parsed.parsed, false);
        assert.deepStrictEqual(segmentsOf('caster.nothing.STR'), ['caster caster 0-6']);
    });
});

/** The labels that complete at the `|` of a row. */
function labelsAt(rowWithCursor: string): string[] | undefined {
    const { text, offset } = splitCursor(rowWithCursor);
    return datasetsInUse()
        .placeholders.completionsAt(text, offset, noNodesInUse)
        ?.map(({ label }) => label);
}

suite('Placeholder completions', () => {
    suiteSetup(() =>
        usePlaceholders({
            'caster.name': placeholder(),
            'caster.var.[VariableName]': placeholder(),
            'target.name': placeholder(),
        })
    );

    test('after `<`, the first segments, with that of the Custom Placeholders', () => {
        assert.deepStrictEqual(labelsAt('  - message{m=<|'), ['caster', 'target', 'placeholder']);
    });

    test("after a known segment's `.`, the segments that follow it", () => {
        assert.deepStrictEqual(labelsAt('  - message{m=<caster.|'), ['name', 'var']);
    });

    test('after an unknown segment, none', () => {
        assert.strictEqual(labelsAt('  - message{m=<nothing.|'), undefined);
        assert.strictEqual(labelsAt('  - message{m=<caster.nothing.|'), undefined);
    });

    test('while a segment is written, those that can be written there', () => {
        assert.deepStrictEqual(labelsAt('  - message{m=<cas|'), [
            'caster',
            'target',
            'placeholder',
        ]);
        assert.deepStrictEqual(labelsAt('  - message{m=<caster.na|'), ['name', 'var']);
    });

    test('outside a placeholder, none', () => {
        assert.strictEqual(labelsAt('  - message{m=caster.|'), undefined);
        assert.strictEqual(labelsAt('  - message{m=<caster.name> and.|'), undefined);
    });
});

suite('Placeholder completions of a placeholder that another one goes on from', () => {
    const longer = { 'caster.item.amount': placeholder({ returnType: 'INTEGER' }) };
    const shorter = {
        'caster.item': placeholder({ returnType: 'ITEM', description: 'The item in hand' }),
    };
    const metaKeyword = (keyword: string, originType: string) => ({
        keyword,
        originType,
        returnType: 'STRING',
        returnValue: '',
    });

    for (const [order, placeholders] of [
        ['before', { ...shorter, ...longer }],
        ['after', { ...longer, ...shorter }],
    ] as const) {
        test(`it is offered finished, and its meta keywords after it, when it comes ${order} the longer one`, () => {
            usePlaceholders(placeholders, [
                metaKeyword('serialized', 'ITEM'),
                metaKeyword('abs', 'INTEGER'),
            ]);
            assert.deepStrictEqual(labelsAt('  - message{m=<caster.|'), ['item>', 'item']);
            const row = '  - message{m=<caster.';
            assert.deepStrictEqual(
                datasetsInUse()
                    .placeholders.completionsAt(row, row.length, noNodesInUse)
                    ?.map((item) => [item.detail, item.documentation]),
                Array(2).fill(['ITEM', { kind: 'markdown', value: 'The item in hand' }])
            );
            assert.deepStrictEqual(labelsAt('  - message{m=<caster.item.|'), [
                'amount>',
                'amount',
                'serialized',
            ]);
            assert.deepStrictEqual(labelsAt('  - message{m=<caster.item.amount.|'), ['abs']);
        });
    }
});

suite('Placeholder segments', () => {
    suiteSetup(() =>
        usePlaceholders({
            'caster.vector.[Vector]': placeholder(),
            'caster.map.[Map]': placeholder(),
        })
    );

    /** Whether `caster.<kind>.<value>` reads to its end, so `value` is of that kind. */
    function isOfKind(kind: string, value: string): boolean {
        return datasetsInUse().placeholders.parseWritten(`caster.${kind}.${value}`, noNodesInUse)
            .parsed;
    }

    // A written placeholder is split on `.`, so a Vector with decimals cannot be read whole.
    test('a Vector is three numbers, written without decimals or with negative numbers', () => {
        assert.ok(isOfKind('vector', '1,2,3'));
        assert.ok(isOfKind('vector', '0,-1,2'));
        assert.ok(!isOfKind('vector', '1,2'));
    });

    test('a Map is a key, an `=` and anything after it', () => {
        assert.ok(isOfKind('map', 'a=b'));
        assert.ok(isOfKind('map', 'a=b;c=d'));
        assert.ok(isOfKind('map', 'a=b;c'));
        assert.ok(!isOfKind('map', 'ab'));
        assert.ok(!isOfKind('map', '=b'));
    });
});

/** The text and the type that a completion shows beside its label. */
function shownWith(item: CompletionItem): { text: string; type?: string } {
    const { documentation } = item;
    const text = typeof documentation === 'string' ? documentation : documentation?.value;
    return { text: text ?? '', type: item.detail };
}

suite('Placeholders', () => {
    test("a placeholder's aliases complete like its name", () => {
        usePlaceholders({
            'caster.absorption': placeholder({ aliases: ['caster.absorb'] }),
        });
        assert.deepStrictEqual(labelsAt('<caster.|'), ['absorption', 'absorb']);
        assert.strictEqual(
            datasetsInUse().placeholders.parseWritten('caster.absorb', noNodesInUse).parsed,
            true
        );
    });

    test('a placeholder completes with its description and the type it returns', () => {
        usePlaceholders({
            'caster.absorption': placeholder({
                description: 'The absorption health',
                returnType: 'Double',
            }),
        });
        const [absorption] = datasetsInUse().placeholders.completionsAt(
            '<caster.',
            8,
            noNodesInUse
        )!;
        assert.deepStrictEqual(shownWith(absorption), {
            text: 'The absorption health',
            type: 'Double',
        });
    });

    test('the links of its description are tagged for the wiki and the completion, and no image', () => {
        usePlaceholders({
            'caster.absorption': placeholder({ description: DESCRIPTION_WITH_LINKS }),
        });
        // The completions leave the core through `completionsAt`, where the tagging is.
        const [absorption] = completionsAt('<caster.', 8, undefined, '.', new NodeStore())!;
        assert.strictEqual(shownWith(absorption).text, taggedFor('completion'));
    });

    test('a change of MythicScribe.wikiSource reaches the links of its description at the next request', () => {
        let wikiSource = 'Stellius';
        setSettings(defaultSettings({ wikiSource: () => wikiSource }));
        usePlaceholders(
            {
                'caster.absorption': placeholder({
                    description:
                        'Read [the page](https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Placeholders).',
                }),
            },
            [],
            {
                wikiSources: [
                    {
                        name: 'Stellius',
                        wikis: { MythicMobs: ['https://wiki.stellius.studio/mythicmobs/'] },
                    },
                    {
                        name: 'MythicCraft',
                        wikis: {
                            MythicMobs: ['https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/'],
                        },
                    },
                ],
            }
        );
        const documentation = () =>
            shownWith(completionsAt('<caster.', 8, undefined, '.', new NodeStore())![0]).text;
        try {
            const onStellius = documentation();
            assert.ok(
                onStellius.includes('(https://wiki.stellius.studio/mythicmobs/Placeholders?utm_'),
                onStellius
            );

            wikiSource = 'MythicCraft';

            const onGitLab = documentation();
            assert.ok(
                onGitLab.includes(
                    '(https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Placeholders?utm_'
                ),
                onGitLab
            );
        } finally {
            useDatasets();
            setSettings(defaultSettings());
        }
    });
});

suite('The Placeholder Datasets of the Plugins', () => {
    test('a later Plugin of the list of Plugins replaces the text of a placeholder of the same name', () => {
        const merged = mergePlaceholderDatasets(
            [
                {
                    plugin: 'mythiccrucible',
                    dataset: { 'item.amount': placeholder({ description: 'Crucible' }) },
                },
                {
                    plugin: 'mythicmobs',
                    dataset: {
                        'item.amount': placeholder({ description: 'MythicMobs' }),
                        'caster.name': placeholder(),
                    },
                },
                { plugin: 'unlisted', dataset: { 'caster.hp': placeholder() } },
            ],
            ['MythicMobs', 'ModelEngine', 'MythicCrucible']
        );
        assert.deepStrictEqual(Object.keys(merged), ['item.amount', 'caster.name', 'caster.hp']);
        assert.strictEqual(merged['item.amount'].description, 'Crucible');
    });
});

suite('Meta keywords', () => {
    test('a Meta keyword completes after a placeholder of its type, with what it returns', () => {
        usePlaceholders(
            {
                'caster.absorption': placeholder({ returnType: 'Double' }),
                'caster.name': placeholder({ returnType: 'String' }),
            },
            [
                {
                    keyword: 'round',
                    originType: 'DOUBLE',
                    returnType: 'INTEGER',
                    returnValue: 'The value rounded to an integer',
                },
            ]
        );
        const [round] = datasetsInUse().placeholders.completionsAt(
            '<caster.absorption.',
            19,
            noNodesInUse
        )!;
        assert.strictEqual(round.label, 'round');
        assert.deepStrictEqual(shownWith(round), {
            text: 'The value rounded to an integer',
            type: 'INTEGER',
        });
        assert.deepStrictEqual(labelsAt('<caster.name.|'), []);
    });

    suite('with arguments', () => {
        suiteSetup(() => {
            usePlaceholders({ 'caster.var.[VariableName]': placeholder() }, [
                {
                    keyword: 'indexof{value=[String]}',
                    originType: 'STRING',
                    returnType: 'INTEGER',
                    returnValue: '',
                },
                { keyword: 'formatted', originType: 'ALL', returnType: 'STRING', returnValue: '' },
                {
                    keyword: 'remove{value=text}',
                    originType: 'STRING',
                    returnType: 'STRING',
                    returnValue: '',
                },
                {
                    keyword: 'clamp{min=[Float];max=[Float]}',
                    originType: 'ALL',
                    returnType: 'STRING',
                    returnValue: '',
                },
            ]);
        });

        /** The segments that a written placeholder reads to. */
        function readSegments(written: string): string[] {
            return datasetsInUse()
                .placeholders.parseWritten(written, noNodesInUse)
                .segments.map(({ node }) => node.toString());
        }

        test('a placeholder with two Meta keywords with arguments reads to its end', () => {
            assert.deepStrictEqual(
                readSegments('caster.var.x.indexof{value=a}.formatted.remove{value=b}'),
                ['caster', 'var', '[variablename]', 'indexof', 'formatted', 'remove']
            );
        });

        test('a placeholder with one Meta keyword with arguments reads to its end', () => {
            assert.deepStrictEqual(readSegments('caster.var.x.indexof{value=a}.formatted'), [
                'caster',
                'var',
                '[variablename]',
                'indexof',
                'formatted',
            ]);
        });

        test('a Meta keyword with several arguments keeps its identifier', () => {
            assert.deepStrictEqual(readSegments('caster.var.x.clamp{min=1;max=2}'), [
                'caster',
                'var',
                '[variablename]',
                'clamp',
            ]);
        });

        test('after a Meta keyword with arguments, the Meta keywords of what it returns', () => {
            const labels = labelsAt('<caster.var.x.remove{value=a.b}.|');
            assert.ok(labels?.includes('indexof'), labels?.join());
            assert.ok(labels?.includes('formatted'), labels?.join());
        });

        test('in an argument group, none', () => {
            assert.strictEqual(labelsAt('<caster.var.x.clamp{min=1.|'), undefined);
        });
    });

    suite('after the name of a variable', () => {
        suiteSetup(() => {
            usePlaceholders(
                {
                    'newscope.var.[VariableName]': placeholder({ returnType: 'STRING' }),
                    'caster.furniture.var.[VariableName]': placeholder({ returnType: 'STRING' }),
                    'caster.name': placeholder({ returnType: 'STRING' }),
                },
                [
                    {
                        keyword: 'round',
                        originType: 'DOUBLE',
                        returnType: 'INTEGER',
                        returnValue: '',
                    },
                    { keyword: 'size', originType: 'LIST', returnType: 'INTEGER', returnValue: '' },
                ]
            );
        });

        test('of any scope, every Meta keyword', () => {
            assert.deepStrictEqual(labelsAt('<newscope.var.x.|'), ['round', 'size']);
        });

        test('of a scope two deep, every Meta keyword', () => {
            assert.deepStrictEqual(labelsAt('<caster.furniture.var.x.|'), ['round', 'size']);
        });

        test('after another placeholder, only those of its type', () => {
            assert.deepStrictEqual(labelsAt('<caster.name.|'), []);
        });
    });
});
