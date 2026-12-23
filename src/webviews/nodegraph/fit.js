/**
 * How far the graph is zoomed out, and where it is moved, so that all of it shows between the
 * panels, the names of its Families too: those keep their size on the screen, so that they take more
 * of the graph the further it is zoomed out. Plain data in and out, so that a test can run it.
 */

/** Up to which size on the screen, in pixels, the name of a Node is too small to read. */
export const READABLE = 7;
/** The space left around the graph, in pixels. */
const PADDING = 40;

const middle = (from, to) => (from + to) / 2;

/**
 * The zoom and the pan that show a graph in the middle of an area of the canvas. `box` is the
 * graph's, and a name is `{ x, top, half, high, nameSize }`: the point of the graph that it is
 * written over, half its width and its height on the screen, and the size of the name of the
 * Family's head, which is written in its place where it can be read. The zoom stays from `least` to
 * `most`.
 */
export function fitIn(area, box, names, { least, most }) {
    const width = Math.max(area.x2 - area.x1 - 2 * PADDING, 50);
    const height = Math.max(area.y2 - area.y1 - 2 * PADDING, 50);
    const boxAt = (zoom) => {
        const at = { x1: box.x1 * zoom, x2: box.x2 * zoom, y1: box.y1 * zoom, y2: box.y2 * zoom };
        for (const { x, top, half, high, nameSize } of names) {
            if (nameSize * zoom < READABLE) {
                at.x1 = Math.min(at.x1, x * zoom - half);
                at.x2 = Math.max(at.x2, x * zoom + half);
                at.y1 = Math.min(at.y1, top * zoom - high);
            }
        }
        return at;
    };
    /** How many times bigger the graph could be drawn. */
    const roomFor = ({ x1, y1, x2, y2 }) =>
        Math.min(width / Math.max(x2 - x1, 0.01), height / Math.max(y2 - y1, 0.01));

    const first = Math.min(most, Math.max(least, roomFor(box)));
    // Names too wide for the area never fit: they do not shrink the graph past half its size.
    const lowest = Math.max(least, first / 2);
    let zoom = first;
    // The names do not shrink with the graph: each round comes nearer.
    for (let round = 0; round < 12 && roomFor(boxAt(zoom)) < 0.999; round++) {
        zoom = Math.max(lowest, zoom * roomFor(boxAt(zoom)));
    }
    const drawn = boxAt(zoom);
    return {
        zoom,
        pan: {
            x: middle(area.x1, area.x2) - middle(drawn.x1, drawn.x2),
            y: middle(area.y1, area.y2) - middle(drawn.y1, drawn.y2),
        },
    };
}
