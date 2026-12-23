import * as assert from 'assert';
import { createRequire } from 'module';
import * as path from 'path';

import { checkoutRoot } from '../shippedDatasets';

interface Name {
    x: number;
    top: number;
    half: number;
    high: number;
    nameSize: number;
}
interface Edges {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/** The page's fit module (`src/webviews/nodegraph/fit.js`), plain JavaScript that tsc does not read. */
const { fitIn } = createRequire(__filename)(
    path.join(checkoutRoot(), 'src/webviews/nodegraph/fit.js')
) as {
    fitIn(
        area: Edges,
        box: Edges,
        names: Name[],
        zooms: { least: number; most: number }
    ): { zoom: number; pan: { x: number; y: number } };
};

suite('The fit of the Node graph', () => {
    /** What the panels leave of the canvas: 1000 by 800. */
    const area = { x1: 300, y1: 100, x2: 1300, y2: 900 };
    const zooms = { least: 0.02, most: 2 };
    /** A graph ten times as wide as what the panels leave. */
    const wide = { x1: 0, y1: 0, x2: 10000, y2: 4000 };
    const nameAt = (x: number, top = 1000): Name => ({ x, top, half: 90, high: 18, nameSize: 14 });

    /** Where the graph and its names are on the canvas. */
    function drawn(box: Edges, names: Name[]): Edges {
        const { zoom, pan } = fitIn(area, box, names, zooms);
        return {
            x1: Math.min(box.x1 * zoom, ...names.map(({ x, half }) => x * zoom - half)) + pan.x,
            x2: Math.max(box.x2 * zoom, ...names.map(({ x, half }) => x * zoom + half)) + pan.x,
            y1: Math.min(box.y1 * zoom, ...names.map(({ top, high }) => top * zoom - high)) + pan.y,
            y2: box.y2 * zoom + pan.y,
        };
    }

    test('a graph is in the middle of what the panels leave, with a space around it', () => {
        const { x1, x2, y1, y2 } = drawn(wide, []);
        assert.deepStrictEqual([x1, x2, (y1 + y2) / 2].map(Math.round), [340, 1260, 500]);
    });

    test('the names of the Families at the edges are not under the panels', () => {
        const names = [nameAt(100, 0), nameAt(9900), nameAt(5000)];
        const { x1, x2, y1, y2 } = drawn(wide, names);
        assert.ok(x1 > 335 && x2 < 1265, `from ${x1} to ${x2}`);
        assert.ok(y1 > 135 && y2 < 865, `from ${y1} to ${y2}`);
    });

    test('a name that is not drawn, as that of its Node can be read, takes no room', () => {
        const small = { x1: 0, y1: 0, x2: 500, y2: 300 };
        assert.deepStrictEqual(
            fitIn(area, small, [nameAt(0)], zooms),
            fitIn(area, small, [], zooms)
        );
    });

    test('a name wider than what the panels leave does not shrink the graph to nothing', () => {
        const plain = fitIn(area, wide, [], zooms).zoom;
        const name = { ...nameAt(5000), half: 3000 };
        assert.ok(fitIn(area, wide, [name], zooms).zoom >= plain / 2);
    });
});
