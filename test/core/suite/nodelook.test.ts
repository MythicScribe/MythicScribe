import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import {
    colouredPicture,
    contrastRatio,
    type GraphLook,
    graphLooks,
    initialPicture,
    lookKeyOf,
    nodeLooks,
    readableColor,
} from '../../../src/core/mythicnodes/nodeLook';
import { NodeStore } from '../../../src/core/mythicnodes/nodeStore';
import type { Icon } from '../../../src/core/datasets/types/generated';
import { nodeFileType } from '../nodeFileType';
import { checkoutRoot, shippedDatasets } from '../shippedDatasets';
import { useDatasets } from '../useDatasets';

/** The hue of a `#RRGGBB` colour, in degrees, worked out apart from the code. */
function hueOf(color: string): number {
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const span = max - Math.min(r, g, b);
    if (span === 0) {
        return 0;
    }
    const sector =
        max === r ? (g - b) / span + 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
    return (sector * 60) % 360;
}

/** The SVG text of a `data:image/svg+xml` URI, written plainly or in base64. */
function svgOf(uri: string | undefined): string {
    assert.ok(uri !== undefined, 'no picture');
    const match = /^data:image\/svg\+xml(;base64)?,(.*)$/s.exec(uri);
    assert.ok(match, `${uri.slice(0, 40)} is no SVG data: URI`);
    return match[1]
        ? Buffer.from(match[2], 'base64').toString('utf8')
        : decodeURIComponent(match[2]);
}

suite('The picture of a Node in a colour', () => {
    const red = '#c0392b';

    test('each fill and stroke of a picture takes the colour, and its root has it', () => {
        const svg =
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
            '<path fill="#000" stroke=\'blue\' d="M0 0h1"/>' +
            '<path fill="none" stroke="none" stroke-width="2" d="M1 1h1"/>' +
            '<path style="fill: green; stroke:currentColor; fill-opacity: 0.5" d="M2 2h1"/></svg>';

        const drawn = svgOf(colouredPicture(`data:image/svg+xml,${encodeURIComponent(svg)}`, red));

        assert.strictEqual(
            drawn,
            `<svg fill="${red}" color="${red}" width="10" height="10" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">` +
                `<path fill="${red}" stroke='${red}' d="M0 0h1"/>` +
                '<path fill="none" stroke="none" stroke-width="2" d="M1 1h1"/>' +
                `<path style="fill: ${red}; stroke:${red}; fill-opacity: 0.5" d="M2 2h1"/></svg>`
        );
    });

    test('a picture in base64, or with a fill on its root, takes the colour too', () => {
        const svg = "<svg fill='#123456' viewBox='0 0 512 512'><path d='M0 0h1'/></svg>";

        const drawn = svgOf(
            colouredPicture(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, red)
        );

        assert.strictEqual(
            drawn,
            `<svg color="${red}" width="512" height="512" fill='${red}' viewBox='0 0 512 512'><path d='M0 0h1'/></svg>`
        );
    });

    // A picture with a viewBox and no size is drawn by the canvas at a size of the browser's
    // choosing, which changes with the zoom: Cytoscape crops and scales it to 58% of the disc
    // only when the picture has a size of its own.
    test('a picture has a size of its own, that of its viewBox, unless it has one', () => {
        /** The width and height on the root of a picture, as `width x height`. */
        const sizeOf = (uri: string | undefined) => {
            const root = /^<svg\b[^>]*>/.exec(svgOf(uri))?.[0] ?? '';
            const attribute = (name: string) =>
                new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(root)?.[1];
            return `${attribute('width')} x ${attribute('height')}`;
        };
        const uri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

        assert.strictEqual(
            sizeOf(
                colouredPicture(uri("<svg viewBox='0 0 512 512'><path d='M0 0h1'/></svg>"), red)
            ),
            '512 x 512'
        );
        assert.strictEqual(
            sizeOf(
                colouredPicture(uri('<svg viewBox="-2,0 24.5,12"><path d="M0 0h1"/></svg>'), red)
            ),
            '24.5 x 12'
        );
        assert.strictEqual(
            sizeOf(
                colouredPicture(
                    uri(
                        '<svg width="10" height="20" viewBox="0 0 512 512"><path d="M0 0h1"/></svg>'
                    ),
                    red
                )
            ),
            '10 x 20'
        );
        // A size in percent is no size of its own.
        assert.strictEqual(
            sizeOf(
                colouredPicture(
                    uri('<svg width="100%" viewBox="0 0 64 32"><path d="M0 0h1"/></svg>'),
                    red
                )
            ),
            '64 x 32'
        );
        assert.strictEqual(sizeOf(initialPicture('Dialog', red)), '512 x 512');
    });

    test('a kind with no picture is drawn as the first letter of its title', () => {
        const drawn = svgOf(initialPicture('<dialog>', red));

        assert.match(drawn, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
        assert.match(drawn, new RegExp(`<text [^>]*fill="${red}"[^>]*>&lt;</text>`));
        assert.match(svgOf(initialPicture('dialog', red)), />D<\/text>/);
    });
});

// The look of a Node is read from the Datasets in use: a store filled from plain text, no webview.
suite('The look of a Node', () => {
    /** A one-path picture, as the Datasets write one. */
    const picture = (path: string) =>
        `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><path d='${path}'/></svg>`)}`;
    const thing = { title: 'Thing', plugin: 'MythicMobs', folder: 'Things', nodes: true };
    const holdsThings = { parts: [{ source: 'nodes' as const, fileType: 'thing' }] };
    const blue = '#3d84ea';
    const red = '#d33a3c';
    let store: NodeStore;

    setup(() => {
        store = new NodeStore();
    });
    teardown(() => useDatasets());

    /** The look key of the Node of a text of things, and the looks of the Datasets in use. */
    function drawn(text = 'One:\n  Health: 1\n') {
        store.replaceDocument('untitled:things.yml', nodeFileType('thing'), text);
        const [node] = store.nodesOf('thing');
        const datasets = datasetsInUse();
        return { key: lookKeyOf(node, datasets, store), looks: nodeLooks(datasets) };
    }

    test('each kind of the shipped Datasets has a picture and a colour of its own', () => {
        useDatasets({}, { shipped: ['fileTypes', 'objectTypes', 'enums'] });
        const looks = nodeLooks(datasetsInUse());
        const kinds = datasetsInUse().fileTypes.nodeKinds();
        assert.ok(kinds.length >= 24, kinds.join());

        for (const look of Object.keys(graphLooks) as GraphLook[]) {
            const drawnKinds = kinds.map((kind) => looks[kind][look]);
            for (const [index, { image }] of drawnKinds.entries()) {
                assert.doesNotMatch(svgOf(image), /<text/, `${kinds[index]} has only its initial`);
            }
            assert.strictEqual(new Set(drawnKinds.map(({ image }) => image)).size, kinds.length);
            assert.strictEqual(new Set(drawnKinds.map(({ color }) => color)).size, kinds.length);
        }
    });

    test('a kind with no icon is grey, with the first letter of its title', () => {
        useDatasets({ fileTypes: { thing } });

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing');
        for (const look of Object.keys(graphLooks) as GraphLook[]) {
            const { color, image } = looks.thing[look];
            assert.strictEqual(hueOf(color), 0, `${color} is a grey`);
            assert.match(svgOf(image), new RegExp(`fill="${color}"[^>]*>T</text>`));
        }
    });

    test('a kind with an icon is drawn with its picture, in its colour made readable', () => {
        useDatasets({
            fileTypes: { thing: { ...thing, icon: { image: picture('M1 1'), color: blue } } },
        });

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing');
        for (const look of Object.keys(graphLooks) as GraphLook[]) {
            const { color, image } = looks.thing[look];
            assert.strictEqual(color, readableColor(blue, graphLooks[look]));
            assert.match(svgOf(image), new RegExp(`<svg fill="${color}"[^>]*><path d='M1 1'/>`));
        }
    });

    test('the first Enum by key that holds the Node and has an icon gives its picture', () => {
        useDatasets({
            fileTypes: { thing: { ...thing, icon: { image: picture('M1 1'), color: blue } } },
            enums: {
                bpicked: { ...holdsThings, icon: { image: picture('M2 2') } },
                apicked: { ...holdsThings, icon: { image: picture('M3 3') } },
                aplain: holdsThings,
            },
        });

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing/apicked');
        const { color, image } = looks[key].ink;
        assert.strictEqual(color, looks.thing.ink.color, 'the colour stays the File type’s');
        assert.match(svgOf(image), /<path d='M3 3'\/>/);
    });

    test('an Enum that holds the Node through the Enum its part names gives its picture', () => {
        useDatasets({
            fileTypes: { thing: { ...thing, icon: { image: picture('M1 1'), color: blue } } },
            enums: {
                inner: holdsThings,
                outer: {
                    parts: [{ source: 'enum', enum: 'inner', prefix: 'a:' }],
                    icon: { image: picture('M2 2') },
                },
            },
        });

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing/outer');
        assert.match(svgOf(looks[key].ink.image), /<path d='M2 2'\/>/);
    });

    test('an Enum’s colour takes the place of the File type’s', () => {
        useDatasets({
            fileTypes: { thing: { ...thing, icon: { image: picture('M1 1'), color: blue } } },
            enums: { picked: { ...holdsThings, icon: { image: picture('M2 2'), color: red } } },
        });

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing/picked');
        assert.strictEqual(looks[key].parchment.color, readableColor(red, graphLooks.parchment));
    });

    test('a Custom dataset gives a File type and an Enum their icon', () => {
        useDatasets(
            {},
            {
                custom: [
                    {
                        fileTypes: {
                            thing: { ...thing, icon: { image: picture('M1 1'), color: blue } },
                        },
                        enums: {
                            picked: {
                                ...holdsThings,
                                icon: { image: picture('M2 2'), color: red },
                            },
                        },
                    },
                ],
            }
        );

        const { key, looks } = drawn();

        assert.strictEqual(key, 'thing/picked');
        assert.strictEqual(looks.thing.ink.color, readableColor(blue, graphLooks.ink));
        assert.match(svgOf(looks[key].ink.image), /<path d='M2 2'\/>/);
    });

    test('a Custom dataset with an icon that is no SVG data: URI is left out', () => {
        const report = useDatasets(
            {},
            {
                custom: [
                    {
                        fileTypes: {
                            thing: { ...thing, icon: { image: 'https://example.com/a.svg' } },
                        },
                    },
                    {
                        enums: {
                            picked: {
                                ...holdsThings,
                                icon: { image: picture('M2 2'), color: 'red' },
                            },
                        },
                    },
                ],
            }
        );

        assert.ok(!datasetsInUse().fileTypes.isNodeKind('thing'), JSON.stringify(report));
        assert.deepStrictEqual(datasetsInUse().enums.iconsByName(), []);
    });

    test('a Custom dataset with an icon the Dataset shape refuses is left out', () => {
        const credits = { author: 'Lorc', source: 'https://game-icons.net', license: 'CC BY 3.0' };
        // Each as a Custom dataset could write it, not as the types say.
        const refused: Record<string, unknown> = {
            'a field the shape does not have': { image: picture('M2 2'), size: 3 },
            'credits with a field the shape does not have': {
                image: picture('M2 2'),
                credits: { ...credits, year: 2020 },
            },
            'credits without a licence': {
                image: picture('M2 2'),
                credits: { author: 'Lorc', source: 'https://game-icons.net' },
            },
            'an image of another type that starts the same': {
                image: 'data:image/svg+xmlfoo,' + encodeURIComponent('<svg/>'),
            },
        };
        for (const [why, icon] of Object.entries(refused)) {
            const report = useDatasets(
                {},
                {
                    custom: [
                        {
                            enums: {
                                picked: {
                                    ...holdsThings,
                                    icon: icon as Icon,
                                },
                            },
                        },
                    ],
                }
            );

            assert.deepStrictEqual(
                datasetsInUse().enums.iconsByName(),
                [],
                `${why}: ${JSON.stringify(report)}`
            );
        }

        useDatasets(
            {},
            {
                custom: [
                    {
                        enums: {
                            picked: { ...holdsThings, icon: { image: picture('M2 2'), credits } },
                        },
                    },
                ],
            }
        );
        assert.strictEqual(datasetsInUse().enums.iconsByName().length, 1, 'with credits');
    });

    test('an Enum that does not hold the Node gives it nothing', () => {
        useDatasets({
            fileTypes: { thing: { ...thing, icon: { image: picture('M1 1'), color: blue } } },
            enums: {
                picked: {
                    parts: [
                        {
                            source: 'nodes',
                            fileType: 'thing',
                            where: { option: 'Spell', value: true },
                        },
                    ],
                    icon: { image: picture('M2 2') },
                },
            },
        });

        assert.strictEqual(drawn().key, 'thing');
    });
});

// The colours of the Node graph: a kind's colour also writes small text in the panels, so each
// look makes it readable on its canvas and its panels.
suite('The colour of a kind of Node in a look', () => {
    test('the contrast of two colours is that of WCAG', () => {
        assert.strictEqual(contrastRatio('#000000', '#ffffff'), 21);
        assert.strictEqual(contrastRatio('#ffffff', '#000000'), 21);
        assert.strictEqual(contrastRatio('#336699', '#336699'), 1);
        // #767676 is the lightest grey with 4.5:1 on white.
        assert.ok(contrastRatio('#767676', '#ffffff') >= 4.5);
        assert.ok(contrastRatio('#777777', '#ffffff') < 4.5);
    });

    test('a colour that is readable already is unchanged', () => {
        assert.strictEqual(readableColor('#f1d9a0', graphLooks.ink), '#f1d9a0');
        assert.strictEqual(readableColor('#1e2a44', graphLooks.parchment), '#1e2a44');
    });

    test('a colour too dark for Scribe’s ink is made lighter, too light for Parchment darker, with its hue', () => {
        const navy = '#0b5394';
        const lighter = readableColor(navy, graphLooks.ink);
        const yellow = '#ffd966';
        const darker = readableColor(yellow, graphLooks.parchment);

        for (const [made, from, look] of [
            [lighter, navy, graphLooks.ink],
            [darker, yellow, graphLooks.parchment],
        ] as const) {
            for (const background of look) {
                assert.ok(contrastRatio(made, background) >= 4.5, `${made} on ${background}`);
            }
            assert.ok(Math.abs(hueOf(made) - hueOf(from)) < 3, `${made} keeps the hue of ${from}`);
        }
        assert.ok(contrastRatio(lighter, '#000000') > contrastRatio(navy, '#000000'));
        assert.ok(contrastRatio(darker, '#ffffff') > contrastRatio(yellow, '#ffffff'));
    });

    test('each colour of the shipped Datasets has 4.5:1 against both looks’ canvas and panels', () => {
        const { fileTypes, enums } = shippedDatasets();
        const colors = [...Object.values(fileTypes), ...Object.values(enums)].flatMap(({ icon }) =>
            icon?.color ? [icon.color] : []
        );
        assert.ok(colors.length > 0, 'the shipped Datasets have no colour');
        for (const color of colors) {
            for (const look of Object.values(graphLooks)) {
                const made = readableColor(color, look);
                for (const background of look) {
                    assert.ok(
                        contrastRatio(made, background) >= 4.5,
                        `${color}, made ${made}, on ${background}`
                    );
                }
            }
        }
    });

    test('the backgrounds of each look are those of the page’s CSS', () => {
        const css = fs.readFileSync(
            path.join(checkoutRoot(), 'src/webviews/nodegraph.css'),
            'utf8'
        );
        /** The value of a variable in the first rule of a selector. */
        const variable = (selector: string, name: string) => {
            const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rule = new RegExp(`(^|\\n)${escaped}[^{]*\\{([^}]*)\\}`).exec(css)?.[2];
            assert.ok(rule, `the CSS has no rule for ${selector}`);
            return new RegExp(`${name}:\\s*([^;]+);`).exec(rule)?.[1].trim();
        };
        assert.deepStrictEqual(graphLooks.ink, [
            variable('body', '--canvas'),
            variable('body', '--panel-solid'),
        ]);
        assert.deepStrictEqual(graphLooks.parchment, [
            variable('body.vscode-light', '--canvas'),
            variable('body.vscode-light', '--panel-solid'),
        ]);
    });
});
