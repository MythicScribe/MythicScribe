/**
 * Where the Nodes go: fcose lays out a whole graph, or only the Nodes that appear in one already
 * drawn, around the Nodes that stay where they are. Each function takes the Cytoscape instance,
 * so that a test can run it on a headless one.
 */

/** How fcose lays out a whole graph. */
const layoutOptions = {
    name: 'fcose',
    animate: false,
    padding: 40, // adds padding around the entire graph
    spacingFactor: 4, // increases the distance between nodes
    componentSpacing: 4, // increases the distance between components
    gravity: 0.2, // pulls nodes towards the center
    idealEdgeLength: 4,
    nodeDimensionsIncludeLabels: true,
    // The view fits the part of the canvas between the panels instead: `fitView`.
    fit: false,
};

/** Lays out the whole graph. */
export function layOutWhole(cy) {
    cy.layout(layoutOptions).run();
}

/** How far from a new Node, across or down, a kept Node is near enough to push it. */
const NEAR = 200;

/**
 * Starts each new Node beside a Node it is connected to, then lays out the new ones only: the
 * Nodes that were there keep their places. With none kept, lays out the whole graph, and returns
 * true, so that the caller fits the view to it.
 */
export function layOutNew(cy, added) {
    if (added.empty()) {
        return false;
    }
    const kept = cy.nodes().difference(added);
    if (kept.empty()) {
        layOutWhole(cy);
        return true;
    }
    const middle = kept.boundingBox();
    added.forEach((node, index) => {
        const anchor = node.neighborhood('node').intersection(kept).first();
        const base = anchor.nonempty()
            ? anchor.position()
            : { x: (middle.x1 + middle.x2) / 2, y: (middle.y1 + middle.y2) / 2 };
        // A spiral by the golden angle, so that no two new Nodes start on the same spot.
        const angle = index * 2.39996;
        const radius = 60 + 12 * Math.sqrt(index);
        node.position({
            x: base.x + radius * Math.cos(angle),
            y: base.y + radius * Math.sin(angle),
        });
    });
    // Only the kept Nodes near a new one can push it: fcose runs on those, held in place, and on
    // the new Nodes, not on the whole graph, which took seconds on a big one.
    const near = kept.filter((node) => {
        const { x, y } = node.position();
        return added.some((other) => {
            const at = other.position();
            return Math.abs(at.x - x) < NEAR && Math.abs(at.y - y) < NEAR;
        });
    });
    const part = added.union(near);
    part.union(part.edgesWith(part))
        .layout({
            ...layoutOptions,
            // Each group of new Nodes stays by the Nodes it is connected to.
            packComponents: false,
            // Cytoscape spreads every Node it lays out, the fixed ones too, from the middle by the
            // spacing factor: each run would push the whole graph out four times as far. The new
            // Nodes take the whole layout's spacing from a longer connection instead.
            spacingFactor: 1,
            idealEdgeLength: layoutOptions.idealEdgeLength * layoutOptions.spacingFactor,
            randomize: false,
            quality: 'default',
            fit: false,
            fixedNodeConstraint: near.map((node) => ({
                nodeId: node.id(),
                position: { ...node.position() },
            })),
        })
        .run();
    return false;
}
