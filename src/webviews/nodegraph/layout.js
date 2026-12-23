/**
 * Gives the drawn Nodes their places. `arrange.js` works them out, away from the page's thread: this
 * module asks it, and puts what it answers in the graph, unless the graph has changed since. It takes
 * the Cytoscape instance and the arranger, so that a test can run it on a headless one.
 */

/**
 * The class of a Node that has no place yet: it is not drawn. A Node is added with it, as to give it
 * later styles every Node once more.
 */
export const UNPLACED = 'unplaced';

/**
 * The places of one graph's Nodes. `arranger.arrange(request, done)` works a request out and calls
 * back, and drops the one before; `arranger.cancel()` drops it with none to follow. `sizesOf(nodes)`
 * measures the Nodes, `options()` says how the user wants them, `onBusy` hears whether an answer is
 * awaited, and `onPlaced` that Nodes have new places, and whether the view is to be fitted to them, as
 * all of them do or another graph took the place of the one drawn: in the same batch, so that what it
 * changes of their style costs no second pass.
 */
export function createLayout(cy, { arranger, sizesOf, options, onBusy, onPlaced }) {
    /** Whether the whole graph is to be laid out, once the answer comes. */
    let wholeAwaited = false;
    /** Whether another graph took the place of the one that the view was fitted to. */
    let isReplaced = false;
    /** Where the Nodes that left the graph were: one that comes back goes there. */
    let left = new Map();

    const unplaced = () => cy.nodes(`.${UNPLACED}`);

    /** Asks for the places that the graph needs now, in place of what was asked before. */
    function ask() {
        const waiting = unplaced();
        const drawn = cy.nodes().difference(waiting);
        // Around a few Nodes, many new ones would find poor places: all of them are laid out.
        wholeAwaited ||= waiting.length > drawn.length;
        if (cy.nodes().empty() || (!wholeAwaited && waiting.empty())) {
            wholeAwaited = false;
            arranger.cancel();
            onBusy(false);
            if (isReplaced) {
                isReplaced = false;
                onPlaced(true);
            }
            return;
        }
        const whole = wholeAwaited;
        const sizes = sizesOf(cy.nodes());
        const nodes = cy.nodes().map((node, index) => ({
            id: node.id(),
            kind: node.data('registry'),
            label: node.data('label'),
            ...sizes[index],
            ...(!whole && !node.hasClass(UNPLACED) && node.position()),
        }));
        const connections = connectionsOf(cy);
        onBusy(true);
        arranger.arrange({ whole, graph: { nodes, connections }, options: options() }, (places) => {
            const placeOf = new Map(places.map(({ id, x, y }) => [id, { x, y }]));
            wholeAwaited = false;
            if (whole) {
                left = new Map();
            }
            cy.batch(() => {
                cy.nodes()
                    .filter((node) => placeOf.has(node.id()))
                    .positions((node) => placeOf.get(node.id()))
                    .removeClass(UNPLACED);
                onPlaced(whole || isReplaced);
            });
            isReplaced = false;
            onBusy(false);
        });
    }

    return {
        /** Lays out the whole graph anew. The Nodes stay where they are until it is done. */
        layOutWhole() {
            wholeAwaited = true;
            ask();
        },
        /**
         * The graph has changed: the Nodes added, each `UNPLACED`, get places, those that were there
         * keep theirs. One that was in the graph before goes back to where it was.
         */
        layOutNew(added) {
            cy.batch(() => {
                added.forEach((node) => {
                    const place = left.get(node.id());
                    if (place) {
                        node.position(place).removeClass(UNPLACED);
                    }
                });
            });
            ask();
        },
        /** Keeps the places of the Nodes about to leave the graph. */
        remember(leaving) {
            leaving.nodes().forEach((node) => {
                if (!node.hasClass(UNPLACED)) {
                    left.set(node.id(), { ...node.position() });
                }
            });
        },
        /** Another graph takes the place of this one, with places of its own. */
        forget() {
            left = new Map();
            wholeAwaited = false;
            isReplaced = true;
            ask();
        },
    };
}

/** The connections of the graph as `arrange.js` and `families.js` take them. */
export function connectionsOf(cy) {
    return cy.edges().map((edge) => ({
        source: edge.data('source'),
        target: edge.data('target'),
        template: edge.data('type') === 'inheritance',
    }));
}

/**
 * The arranger of the page: a Web Worker from the text of `worker.js`, one for each request, so that
 * a newer request need not wait for the one before. Where no worker starts, `arrangeHere` works the
 * request out on the page's own thread, once the page has drawn that it is busy.
 */
export function workerArranger(workerText, arrangeHere) {
    const url = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }));
    let worker;
    let timer;
    const cancel = () => {
        worker?.terminate();
        worker = undefined;
        clearTimeout(timer);
    };
    return {
        cancel,
        arrange(request, done) {
            cancel();
            const here = () => {
                cancel();
                timer = setTimeout(() => done(arrangeHere(request)), 30);
            };
            try {
                worker = new Worker(url);
            } catch {
                here();
                return;
            }
            worker.addEventListener('message', ({ data }) => {
                cancel();
                done(data);
            });
            worker.addEventListener('error', here);
            worker.postMessage(request);
        },
    };
}
