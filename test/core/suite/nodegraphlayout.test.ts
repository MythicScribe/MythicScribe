import * as assert from 'assert';
import { createRequire } from 'module';
import * as path from 'path';

import cytoscape from 'cytoscape';

import { checkoutRoot } from '../shippedDatasets';

interface Request {
    whole: boolean;
    graph: { nodes: { id: string; x?: number; y?: number }[] };
}
type Places = { id: string; x: number; y: number }[];

/** What the page's layout module exports (`src/webviews/nodegraph/layout.js`, with no types). */
interface LayoutModule {
    UNPLACED: string;
    createLayout(
        cy: cytoscape.Core,
        page: {
            arranger: {
                arrange(request: Request, done: (places: Places) => void): void;
                cancel(): void;
            };
            sizesOf(nodes: cytoscape.NodeCollection): object[];
            options(): object;
            onBusy(busy: boolean): void;
            onPlaced(fits: boolean): void;
        }
    ): {
        layOutWhole(): void;
        layOutNew(added: cytoscape.NodeCollection): void;
        remember(leaving: cytoscape.CollectionReturnValue): void;
        forget(): void;
    };
}

/**
 * The page's layout module, loaded by path: it is plain JavaScript, which tsc does not read. The
 * tests' loader (tsx) turns its `export`s into those of a CommonJS module.
 */
const { createLayout, UNPLACED } = createRequire(__filename)(
    path.join(checkoutRoot(), 'src/webviews/nodegraph/layout.js')
) as LayoutModule;

// Cytoscape runs headless here, and a stand-in for the worker answers when the test says so: each
// Node that waits for a place goes to `at`, 100, 200.
suite('The layout of the Node graph', () => {
    let cy: cytoscape.Core;
    let busy: boolean;
    let placed: boolean[];
    let asked: Request[];
    /** Answers the last request, unless it was dropped. */
    let answer: ((at?: number) => void) | undefined;
    let layout: ReturnType<LayoutModule['createLayout']>;

    setup(() => {
        cy = cytoscape({ headless: true, styleEnabled: true });
        busy = false;
        placed = [];
        asked = [];
        answer = undefined;
        layout = createLayout(cy, {
            arranger: {
                arrange: (request, done) => {
                    asked.push(request);
                    answer = (at = 100) =>
                        done(
                            request.graph.nodes
                                .filter(({ x }) => request.whole || x === undefined)
                                .map(({ id }) => ({ id, x: at, y: 200 }))
                        );
                },
                cancel: () => {
                    answer = undefined;
                },
            },
            sizesOf: (nodes) => nodes.map(() => ({ r: 20, w: 40, h: 60, dy: 10 })),
            options: () => ({}),
            onBusy: (now) => {
                busy = now;
            },
            onPlaced: (fits) => placed.push(fits),
        });
    });
    teardown(() => cy.destroy());

    /** Adds Nodes to the graph as the page does, and asks for their places. */
    function add(...ids: string[]): void {
        const added = cy.add(ids.map((id) => ({ data: { id }, classes: UNPLACED })));
        layout.layOutNew(added.nodes());
    }
    function remove(...ids: string[]): void {
        const leaving = cy.nodes().filter((node) => ids.includes(node.id()));
        layout.remember(leaving);
        leaving.remove();
        layout.layOutNew(cy.collection().nodes());
    }
    const placeOf = (id: string) => cy.getElementById(id).position();
    const waiting = () => cy.nodes(`.${UNPLACED}`).map((node) => node.id());

    test('a graph that opens is laid out whole, and its Nodes are not drawn until then', () => {
        add('a', 'b', 'c');
        assert.deepStrictEqual(
            [asked.at(-1)?.whole, busy, waiting()],
            [true, true, ['a', 'b', 'c']]
        );

        answer?.();

        assert.deepStrictEqual([busy, placed, waiting()], [false, [true], []]);
        assert.deepStrictEqual(placeOf('a'), { x: 100, y: 200 });
    });

    test('Nodes added get places, and those drawn keep theirs', () => {
        add('a', 'b', 'c');
        answer?.();
        add('d');

        assert.deepStrictEqual(
            [asked.at(-1)?.whole, asked.at(-1)?.graph.nodes.filter(({ x }) => x === undefined)],
            [false, [{ id: 'd', kind: undefined, label: undefined, r: 20, w: 40, h: 60, dy: 10 }]]
        );
        answer?.(500);

        assert.deepStrictEqual([placeOf('a').x, placeOf('d').x], [100, 500]);
    });

    test('more Nodes than were drawn lay the whole graph out again', () => {
        add('a');
        answer?.();
        add('b', 'c');
        assert.strictEqual(asked.at(-1)?.whole, true);
    });

    test('a Node that comes back goes where it was, with no layout', () => {
        add('a', 'b', 'c');
        answer?.();
        cy.getElementById('b').position({ x: 7, y: 8 });
        const before = asked.length;
        for (let round = 0; round < 3; round++) {
            remove('b');
            add('b');
        }
        assert.deepStrictEqual(placeOf('b'), { x: 7, y: 8 });
        assert.deepStrictEqual([asked.length, busy, waiting()], [before, false, []]);
    });

    test('a whole layout forgets where the Nodes that left were', () => {
        add('a', 'b', 'c');
        answer?.();
        remove('b');
        layout.layOutWhole();
        answer?.();
        add('b');
        assert.deepStrictEqual(waiting(), ['b']);
    });

    test('a graph that changes while it is laid out is laid out as it is then', () => {
        add('a', 'b', 'c');
        answer?.();
        layout.layOutWhole();
        remove('b');
        add('d');

        assert.strictEqual(asked.at(-1)?.whole, true);
        assert.deepStrictEqual(
            asked.at(-1)?.graph.nodes.map(({ id }) => id),
            ['a', 'c', 'd']
        );
        answer?.(300);

        assert.deepStrictEqual(
            [waiting(), busy, placeOf('a').x, placeOf('d').x],
            [[], false, 300, 300]
        );
    });

    test('a graph emptied while it is laid out awaits nothing', () => {
        add('a', 'b');
        remove('a', 'b');
        assert.deepStrictEqual([busy, answer], [false, undefined]);
    });

    test('an imported graph with its places is not laid out', () => {
        add('a', 'b');
        cy.nodes().remove();
        cy.add([{ data: { id: 'z' }, position: { x: 1, y: 2 } }]);
        layout.forget();
        assert.deepStrictEqual([busy, answer, placeOf('z')], [false, undefined, { x: 1, y: 2 }]);
        assert.deepStrictEqual(placed, [true], 'the view does not follow it');
    });

    test('an imported graph with few places missing is brought into view once it has them', () => {
        cy.add(['x', 'y', 'z'].map((id) => ({ data: { id }, position: { x: 9000, y: 0 } })));
        cy.add({ data: { id: 'new' }, classes: UNPLACED });
        layout.forget();
        assert.deepStrictEqual([asked.at(-1)?.whole, placed], [false, []]);
        answer?.();
        assert.deepStrictEqual([placeOf('x').x, placed], [9000, [true]]);

        add('later');
        answer?.();
        assert.deepStrictEqual(placed, [true, false], 'a Node added later moves the view');
    });
});
