import * as assert from 'assert';
import { createRequire } from 'module';
import * as path from 'path';

import cytoscape from 'cytoscape';
// @ts-expect-error: cytoscape-fcose has no types of its own.
import fcose from 'cytoscape-fcose';

import { checkoutRoot } from '../shippedDatasets';

/** What the page's layout module exports (`src/webviews/nodegraph/layout.js`, with no types). */
interface Layout {
    layOutWhole(cy: cytoscape.Core): void;
    layOutNew(cy: cytoscape.Core, added: cytoscape.NodeCollection): boolean;
}

/**
 * The page's layout module, loaded by path: it is plain JavaScript, which tsc does not read. The
 * tests' loader (tsx) turns its `export`s into those of a CommonJS module.
 */
function layout(): Layout {
    const load = createRequire(__filename);
    return load(path.join(checkoutRoot(), 'src/webviews/nodegraph/layout.js')) as Layout;
}

/** A ring of `count` Nodes, each connected to the next, and named `n<index>`. */
function ring(count: number): cytoscape.ElementDefinition[] {
    const nodes = Array.from({ length: count }, (_, index) => ({ data: { id: `n${index}` } }));
    const edges = nodes.map((_, index) => ({
        data: { id: `e${index}`, source: `n${index}`, target: `n${(index + 1) % count}` },
    }));
    return [...nodes, ...edges];
}

/** Each Node's place, by its id. */
function placesOf(cy: cytoscape.Core): Map<string, cytoscape.Position> {
    return new Map(cy.nodes().map((node) => [node.id(), { ...node.position() }]));
}

// The page lays out the Nodes that a kind shown again, a scope or Discover adds, around the
// Nodes already drawn. Cytoscape runs headless here, with the fcose that the page uses.
suite('The layout of the Node graph', () => {
    cytoscape.use(fcose);

    let cy: cytoscape.Core | undefined;
    teardown(() => cy?.destroy());

    test('the Nodes added are laid out around the Nodes drawn, which keep their places, however many times', () => {
        const { layOutWhole, layOutNew } = layout();
        cy = cytoscape({ headless: true, styleEnabled: true, elements: ring(30) });
        layOutWhole(cy);
        const drawn = placesOf(cy);

        // A kind hidden and shown again, three times: its Nodes go, then come back.
        for (let round = 1; round <= 3; round++) {
            cy.remove('#extra1, #extra2');
            const added = cy.add([
                { data: { id: 'extra1' } },
                { data: { id: 'extra2' } },
                { data: { id: 'toExtra1', source: 'n3', target: 'extra1' } },
                { data: { id: 'toExtra2', source: 'n17', target: 'extra2' } },
            ]);

            assert.strictEqual(layOutNew(cy, added.nodes()), false);

            for (const [id, place] of drawn) {
                const now = cy.getElementById(id).position();
                assert.ok(
                    Math.abs(now.x - place.x) < 0.5 && Math.abs(now.y - place.y) < 0.5,
                    `round ${round}: ${id} moved from ${JSON.stringify(place)} to ${JSON.stringify(now)}`
                );
            }
            const box = cy.nodes().difference(added).boundingBox();
            for (const node of added.nodes()) {
                const { x, y } = node.position();
                assert.ok(
                    Number.isFinite(x) && Number.isFinite(y),
                    `round ${round}: ${node.id()} at ${x}, ${y}`
                );
                const margin = Math.max(box.w, box.h);
                assert.ok(
                    x > box.x1 - margin &&
                        x < box.x2 + margin &&
                        y > box.y1 - margin &&
                        y < box.y2 + margin,
                    `round ${round}: ${node.id()} at ${x}, ${y}, far from the graph ${JSON.stringify(box)}`
                );
            }
        }
    });
});
