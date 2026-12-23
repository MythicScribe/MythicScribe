/**
 * The area of each Family, under the graph, and its name over it when the graph is zoomed out too far
 * to read the names of the Nodes. Two canvases, one behind Cytoscape's and one in front, drawn with
 * each of its frames.
 */
import { AREA_PADDING, NAMED_FROM } from './arrange';
import { familiesOf } from './families';
import { READABLE } from './fit';
import { connectionsOf, UNPLACED } from './layout';

/** The size of a Family's name on the screen, in pixels, at every zoom. */
const NAME_SIZE = 13;
const NAME_FONT = `600 ${NAME_SIZE}px Fraunces, Georgia, serif`;
/** How far over the area of its Family a name is written, in pixels. */
const NAME_GAP = 5;

/** The points on the outside of a set of points, in order (Andrew's monotone chain). */
function hullOf(points) {
    const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    const turns = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const half = (list) => {
        const chain = [];
        for (const point of list) {
            while (chain.length > 1 && turns(chain.at(-2), chain.at(-1), point) <= 0) {
                chain.pop();
            }
            chain.push(point);
        }
        return chain.slice(0, -1);
    };
    return [...half(sorted), ...half(sorted.reverse())];
}

/** The outline around boxes, with round corners. */
function outlineOf(boxes) {
    const corners = boxes.flatMap(({ x1, y1, x2, y2 }) => [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x1, y: y2 },
        { x: x2, y: y2 },
    ]);
    const round = hullOf(corners).flatMap(({ x, y }) =>
        Array.from({ length: 16 }, (_, step) => ({
            x: x + AREA_PADDING * Math.cos((step * Math.PI) / 8),
            y: y + AREA_PADDING * Math.sin((step * Math.PI) / 8),
        }))
    );
    return hullOf(round);
}

/**
 * Draws the areas and names of a graph's Families. `sizesOf(nodes)` measures the Nodes, `show()` says
 * which of `areas` and `names` to draw, and `look()` gives the theme and the colour of a kind.
 */
export function createAreas(cy, { sizesOf, show, look }) {
    const container = cy.container();
    const canvases = ['under', 'over'].map((side) => {
        document.getElementById(`areas-${side}`)?.remove();
        const canvas = document.createElement('canvas');
        canvas.id = `areas-${side}`;
        canvas.className = 'areas';
        canvas.setAttribute('aria-hidden', 'true');
        return canvas;
    });
    container.before(canvases[0]);
    container.after(canvases[1]);
    const [under, over] = canvases.map((canvas) => canvas.getContext('2d'));

    let families = [];
    /** The areas of each colour and strength, as one shape: many small ones are slow to fill. */
    let shapes = [];
    let theme;
    /** Something that these come from has changed since they were worked out. */
    let stale = true;

    function readFamilies() {
        stale = false;
        shapes = [];
        const { areas, names } = show();
        if (!areas && !names) {
            families = [];
            return;
        }
        const { theme: current, colorOf } = look();
        theme = current;
        over.font = NAME_FONT;
        const nodes = cy.nodes();
        const familyOf = familiesOf(
            nodes.map((node) => ({ id: node.id(), kind: node.data('registry') })),
            connectionsOf(cy)
        );
        const sizes = sizesOf(nodes);
        const byHead = new Map();
        nodes.forEach((node, index) => {
            if (node.hasClass(UNPLACED)) {
                return;
            }
            const head = familyOf.get(node.id());
            const { x, y } = node.position();
            const { w, h, dy } = sizes[index];
            const box = { x1: x - w / 2, y1: y + dy - h / 2, x2: x + w / 2, y2: y + dy + h / 2 };
            const family = byHead.get(head) ?? { head, nodes: [], boxes: [] };
            family.nodes.push(node);
            family.boxes.push(box);
            byHead.set(head, family);
        });
        families = [...byHead.values()]
            .filter((family) => family.nodes.length > 1)
            .sort((a, b) => b.nodes.length - a.nodes.length)
            .map((family) => {
                const outline = outlineOf(family.boxes);
                const path = new Path2D();
                outline.forEach(({ x, y }) => path.lineTo(x, y));
                path.closePath();
                const head = cy.getElementById(family.head);
                const name = head.data('label');
                const isFaded = family.nodes.every(
                    (node) => node.hasClass('faded') || node.hasClass('searched-out')
                );
                const xs = outline.map(({ x }) => x);
                return {
                    path,
                    isFaded,
                    color: colorOf(head.data('registry')),
                    isNamed: names && family.nodes.length >= NAMED_FROM,
                    name,
                    half: over.measureText(name).width / 2 + 4,
                    nameSize: sizesOf(head)[0].font,
                    x: (Math.min(...xs) + Math.max(...xs)) / 2,
                    top: Math.min(...outline.map(({ y }) => y)),
                };
            });
        // What the selection or the search is about has its names before the rest.
        families.sort((a, b) => Number(a.isFaded) - Number(b.isFaded));
        const byLook = new Map();
        for (const { path, color, isFaded } of areas ? families : []) {
            const key = `${color} ${isFaded}`;
            const shape = byLook.get(key) ?? { color, isFaded, path: new Path2D() };
            shape.path.addPath(path);
            byLook.set(key, shape);
        }
        shapes = [...byLook.values()];
    }

    function draw() {
        if (stale) {
            readFamilies();
        }
        const ratio = window.devicePixelRatio || 1;
        const { clientWidth, clientHeight } = container;
        for (const canvas of canvases) {
            const width = Math.round(clientWidth * ratio);
            const height = Math.round(clientHeight * ratio);
            if (canvas.width !== width || canvas.height !== height) {
                Object.assign(canvas, { width, height });
            }
            const context = canvas.getContext('2d');
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.clearRect(0, 0, width, height);
        }
        if (families.length === 0) {
            return;
        }
        const zoom = cy.zoom();
        const pan = cy.pan();
        under.setTransform(zoom * ratio, 0, 0, zoom * ratio, pan.x * ratio, pan.y * ratio);
        under.lineWidth = 1 / zoom;
        for (const { path, color, isFaded } of shapes) {
            const strength = isFaded ? theme.fade : 1;
            under.fillStyle = color;
            under.strokeStyle = color;
            under.globalAlpha = theme.areaOpacity * strength;
            under.fill(path);
            under.globalAlpha = Math.min(1, theme.areaOpacity * 2.5) * strength;
            under.stroke(path);
        }
        drawNames(zoom, pan, ratio);
    }

    /** Writes the names, those of the biggest Families first, each where no other is. */
    function drawNames(zoom, pan, ratio) {
        over.setTransform(ratio, 0, 0, ratio, 0, 0);
        over.font = NAME_FONT;
        over.textAlign = 'center';
        over.lineJoin = 'round';
        over.lineWidth = 4;
        over.strokeStyle = theme.labelOutline;
        over.fillStyle = theme.title;
        const written = [];
        for (const { name, half, top, isNamed, isFaded, ...family } of families) {
            const x = family.x * zoom + pan.x;
            const y = top * zoom + pan.y - NAME_GAP;
            const isOut = x < 0 || y < 0 || x > container.clientWidth || y > container.clientHeight;
            const isTaken = () =>
                written.some(
                    (other) =>
                        Math.abs(other.x - x) < other.half + half &&
                        Math.abs(other.y - y) < NAME_SIZE + 3
                );
            if (!isNamed || isOut || family.nameSize * zoom >= READABLE || isTaken()) {
                continue;
            }
            written.push({ x, y, half });
            over.globalAlpha = isFaded ? theme.fade : 1;
            over.strokeText(name, x, y);
            over.fillText(name, x, y);
        }
    }

    /** Reads the Families again with the next frame. */
    const refresh = () => {
        stale = true;
        cy.forceRender();
    };
    /** The names of the Families, as `fitIn` takes them. */
    const names = () => {
        if (stale) {
            readFamilies();
        }
        return families
            .filter(({ isNamed }) => isNamed)
            .map(({ x, top, half, nameSize }) => ({
                x,
                top,
                half,
                high: NAME_SIZE + NAME_GAP,
                nameSize,
            }));
    };
    cy.on('render', draw);
    cy.on('add remove position', () => {
        stale = true;
    });
    // The page has the font of the headings only once something asks for it.
    document.fonts?.load(`600 ${NAME_SIZE}px Fraunces`).then(refresh, () => undefined);
    return { refresh, names };
}
