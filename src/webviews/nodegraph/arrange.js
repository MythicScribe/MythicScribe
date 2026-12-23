/**
 * Where the Nodes of a graph go. It takes plain data and returns plain data, with no page and no
 * Cytoscape, so that a Web Worker runs it (`worker.js`) and a test can too. The same graph is always
 * arranged the same way.
 *
 * A Node here is a disc with its name under it: `{ id, kind, label, r, w, h, dy }`, where `r` is the
 * disc's radius, `w` and `h` the size of the box around the disc and the name, and `dy` how far
 * under the disc's middle the box's middle is. A connection is `{ source, target, template }`.
 */
import { forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import { quadtree } from 'd3-quadtree';

import { compareIds, familiesOf } from './families';

/** The least space between two boxes. */
const GAP = 5;
/** From how many Nodes a Family has its name over it when zoomed out: room is kept for it. */
export const NAMED_FROM = 4;
/** The space around the Nodes of a Family, inside its area. */
export const AREA_PADDING = 22;

/** The boxes that a box, `gap` wider all round, may meet: each pair once. */
function eachOverlap(nodes, gap, act) {
    const widest = nodes.reduce((most, { w }) => Math.max(most, w), 0);
    const highest = nodes.reduce((most, { h }) => Math.max(most, h), 0);
    const places = new Map(nodes.map((node, index) => [node, index]));
    const tree = quadtree(
        nodes,
        (node) => node.x + node.vx,
        (node) => node.y + node.vy + node.dy
    );
    for (const a of nodes) {
        const reachX = (a.w + widest) / 2 + gap;
        const reachY = (a.h + highest) / 2 + gap;
        tree.visit((quad, x1, y1, x2, y2) => {
            const ax = a.x + a.vx;
            const ay = a.y + a.vy + a.dy;
            for (let leaf = quad.length ? undefined : quad; leaf; leaf = leaf.next) {
                const b = leaf.data;
                if (places.get(b) <= places.get(a)) {
                    continue;
                }
                const dx = ax - b.x - b.vx;
                const dy = ay - b.y - b.vy - b.dy;
                const overX = (a.w + b.w) / 2 + gap - Math.abs(dx);
                const overY = (a.h + b.h) / 2 + gap - Math.abs(dy);
                if (overX > 0 && overY > 0) {
                    act(a, b, dx < 0 ? -overX : overX, dy < 0 ? -overY : overY);
                }
            }
            return x1 > ax + reachX || x2 < ax - reachX || y1 > ay + reachY || y2 < ay - reachY;
        });
    }
}

/** Whether a Node keeps its place, as d3 reads it. */
const isFixed = (node) => node.fx !== undefined;

/**
 * Pushes apart the boxes that overlap, the shorter way, the smaller box more: a d3 force. It returns
 * how far the two that overlap most do.
 */
function apart(strength) {
    let nodes = [];
    const force = () => {
        let most = 0;
        eachOverlap(nodes, GAP, (a, b, overX, overY) => {
            most = Math.max(most, Math.min(Math.abs(overX), Math.abs(overY)));
            const share = isFixed(a) ? 0 : isFixed(b) ? 1 : (b.r * b.r) / (a.r * a.r + b.r * b.r);
            if (Math.abs(overX) < Math.abs(overY)) {
                a.vx += overX * strength * share;
                b.vx -= overX * strength * (1 - share);
            } else {
                a.vy += overY * strength * share;
                b.vy -= overY * strength * (1 - share);
            }
        });
        return most;
    };
    force.initialize = (given) => {
        nodes = given;
    };
    return force;
}

/**
 * Moves the boxes that overlap until none does, or for so many rounds; returns whether none does.
 */
function separate(nodes, rounds) {
    const push = apart(0.5);
    push.initialize(nodes);
    for (let round = 0; round < rounds; round++) {
        nodes.forEach((node) => {
            node.vx = 0;
            node.vy = 0;
        });
        // The boxes are apart once each pair is less than the gap nearer than it should be.
        if (push() < GAP) {
            return true;
        }
        for (const node of nodes.filter((each) => !isFixed(each))) {
            node.x += node.vx;
            node.y += node.vy;
        }
    }
    return false;
}

/** How much wider a crowd is spread when its boxes find no room, and how often. */
const SPREAD = { by: 1.2, times: 12 };

/** Moves the boxes apart; where they find no room, spreads them all, unless some keep their places. */
function separateAll(nodes, rounds) {
    for (let time = 0; !separate(nodes, rounds) && time < SPREAD.times; time++) {
        if (nodes.some(isFixed)) {
            return;
        }
        nodes.forEach((node) => {
            node.x *= SPREAD.by;
            node.y *= SPREAD.by;
        });
    }
}

/**
 * Arranges connected Nodes by forces: a connection pulls, every Node pushes. The connections come
 * untangled first, with the Nodes free to pass each other, then the boxes are pushed apart.
 */
function byForces(nodes, connections, { length, push, pull, untangle, settle, rounds, reach }) {
    const degrees = new Map();
    for (const { source, target } of connections) {
        degrees.set(source, (degrees.get(source) ?? 0) + 1);
        degrees.set(target, (degrees.get(target) ?? 0) + 1);
    }
    const simulation = forceSimulation(nodes)
        .stop()
        .force(
            'connections',
            forceLink(connections.map(({ source, target }) => ({ source, target })))
                .id(({ id }) => id)
                .distance(({ source, target }) => source.r + target.r + length)
        )
        .force(
            'push',
            forceManyBody()
                .strength(({ id }) => -push * (1 + Math.sqrt(degrees.get(id) ?? 0) / 2))
                .distanceMax(reach ?? Infinity)
        )
        // A screen is wider than it is high: so is the graph.
        .force('x', forceX(0).strength(pull))
        .force('y', forceY(0).strength(pull * 1.4));
    simulation.alphaDecay(1 - 0.02 ** (1 / untangle)).tick(untangle);
    simulation
        .force('apart', apart(0.6))
        .alpha(0.3)
        .alphaDecay(1 - 0.003 ** (1 / settle))
        .tick(settle);
    separateAll(nodes, rounds);
}

/** How the Nodes of a group are arranged by forces. */
const NODE_FORCES = { length: 40, push: 420, pull: 0.03, untangle: 200, settle: 100, rounds: 120 };
/** How the Families that name each other are, each a box that cannot be entered. */
const FAMILY_FORCES = {
    length: 60,
    push: 2500,
    pull: 0.08,
    untangle: 200,
    settle: 120,
    rounds: 200,
};

/** The box around the boxes of the Nodes. */
export function boxOf(nodes) {
    const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
    for (const { x, y, w, h, dy } of nodes) {
        box.x1 = Math.min(box.x1, x - w / 2);
        box.x2 = Math.max(box.x2, x + w / 2);
        box.y1 = Math.min(box.y1, y + dy - h / 2);
        box.y2 = Math.max(box.y2, y + dy + h / 2);
    }
    return { ...box, w: box.x2 - box.x1, h: box.y2 - box.y1 };
}

/** The values in lists by their key, in the order the keys are met. */
function grouped(values, keyOf) {
    const groups = new Map();
    for (const value of values) {
        const key = keyOf(value);
        const group = groups.get(key);
        if (group) {
            group.push(value);
        } else {
            groups.set(key, [value]);
        }
    }
    return groups;
}

/** The groups of Nodes that connections join, the biggest first, each with its connections. */
function connectedGroups(nodes, connections) {
    const parents = new Map(nodes.map(({ id }) => [id, id]));
    const topOf = (id) => {
        let top = id;
        while (parents.get(top) !== top) {
            parents.set(top, parents.get(parents.get(top)));
            top = parents.get(top);
        }
        return top;
    };
    connections.forEach(({ source, target }) => parents.set(topOf(source), topOf(target)));
    const held = grouped(connections, ({ source }) => topOf(source));
    return [...grouped(nodes, ({ id }) => topOf(id))]
        .map(([top, group]) => ({ nodes: group, connections: held.get(top) ?? [] }))
        .sort((a, b) => b.nodes.length - a.nodes.length);
}

/** The space between two Nodes side by side in a tree, and between a Node and those under it. */
const TREE_GAP = { across: 14, down: 34, rows: 14 };

/** Blocks side by side, in as many rows as it takes to stay in the width. */
function rowsOf(blocks, width) {
    const rows = [];
    let left = 0;
    for (const block of blocks) {
        if (rows.length === 0 || left < block.w) {
            rows.push([]);
            left = width;
        }
        rows[rows.length - 1].push(block);
        left -= block.w + TREE_GAP.across;
    }
    return rows;
}

/**
 * Arranges a Family as a tree: its head at the top, and under each Node those it leads to, first the
 * ones that lead no further. A Node that several lead to is under the one nearest the head.
 */
function asTree(nodes, connections, head) {
    const named = grouped(connections, ({ source }) => source);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const under = new Map();
    const met = new Set();
    const tops = [];
    for (const top of [head, ...byId.keys()]) {
        if (met.has(top)) {
            continue;
        }
        tops.push(top);
        met.add(top);
        const queue = [top];
        for (const id of queue) {
            const next = (named.get(id) ?? [])
                .map(({ target }) => target)
                .filter((target) => !met.has(target) && met.add(target));
            under.set(id, next);
            queue.push(...next);
        }
    }

    // From the last Node met to the first, so that those under a Node have their blocks before it.
    const blocks = new Map();
    for (const id of [...under.keys()].reverse()) {
        blocks.set(
            id,
            blockOf(
                byId.get(id),
                under.get(id).map((each) => blocks.get(each))
            )
        );
    }
    let left = 0;
    for (const top of tops) {
        Object.assign(blocks.get(top), { x: left, y: 0 });
        left += blocks.get(top).w + 2 * TREE_GAP.across;
    }
    // From the first Node met to the last: a block has its place before those it holds.
    for (const id of under.keys()) {
        placeBlock(blocks.get(id));
    }
}

/** The block of a Node with the blocks under it, in rows: how big it is. */
function blockOf(node, under) {
    const area = under.reduce((sum, { w, h }) => sum + w * h, 0);
    const width = Math.max(330, Math.sqrt(area * 2), ...under.map(({ w }) => w));
    const leaves = under.filter(({ rows }) => rows.length === 0);
    const others = under.filter(({ rows }) => rows.length > 0).sort((a, b) => a.h - b.h);
    const rows = [...rowsOf(leaves, width), ...rowsOf(others, width)].map((blocks) => ({
        blocks,
        w: blocks.reduce((sum, { w }) => sum + w + TREE_GAP.across, -TREE_GAP.across),
        h: Math.max(...blocks.map(({ h }) => h)),
    }));
    return {
        node,
        rows,
        w: Math.max(node.w, ...rows.map(({ w }) => w)),
        h: rows.reduce(
            (sum, { h }, index) => sum + h + (index === 0 ? TREE_GAP.down : TREE_GAP.rows),
            node.h
        ),
    };
}

/** Places the Node of a block that has its place, and the blocks it holds, under it. */
function placeBlock({ node, rows, x, y, w }) {
    node.x = x + w / 2;
    node.y = y + node.h / 2 - node.dy;
    let top = y + node.h + TREE_GAP.down;
    for (const row of rows) {
        let left = x + (w - row.w) / 2;
        for (const block of row.blocks) {
            Object.assign(block, { x: left, y: top });
            left += block.w + TREE_GAP.across;
        }
        top += row.h + TREE_GAP.rows;
    }
}

/** Puts Nodes that nothing connects in rows, by kind and name. */
function asGrid(nodes) {
    nodes.sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
    const w = Math.max(...nodes.map((node) => node.w)) + 14;
    const h = Math.max(...nodes.map((node) => node.h)) + 14;
    const columns = Math.max(1, Math.round(Math.sqrt((nodes.length * h * 2.2) / w)));
    nodes.forEach((node, index) => {
        node.x = (index % columns) * w;
        node.y = Math.floor(index / columns) * h;
    });
}

/**
 * Moves groups of Nodes so that they lie side by side, the biggest in the middle and each next one
 * at the free place nearest it. A place is free by a grid of cells that the Nodes' boxes cover, so
 * that a small group fits in a bay of a big one.
 */
function pack(groups, gap) {
    const boxes = groups
        .map((nodes) => ({ nodes, ...boxOf(nodes) }))
        .sort((a, b) => b.w * b.h - a.w * a.h);
    const area = boxes.reduce((sum, { w, h }) => sum + w * h, 0);
    const cell = Math.max(60, Math.sqrt(area) / 90);
    const taken = new Set();
    // Two cells far apart in the biggest graph still have two keys.
    const keyOf = (i, j) => i * 1_000_003 + j;
    let from = 0;
    let last;
    for (const box of boxes) {
        const covered = new Map();
        for (const { x, y, w, h, dy } of box.nodes) {
            const at = (value) => Math.floor(value / cell);
            const middle = y + dy;
            for (
                let i = at(x - w / 2 - gap / 2 - box.x1);
                i <= at(x + w / 2 + gap / 2 - box.x1);
                i++
            ) {
                for (
                    let j = at(middle - h / 2 - gap / 2 - box.y1);
                    j <= at(middle + h / 2 + gap / 2 - box.y1);
                    j++
                ) {
                    covered.set(keyOf(i, j), [i, j]);
                }
            }
        }
        const cells = [...covered.values()];
        const isFree = (i, j) => cells.every(([x, y]) => !taken.has(keyOf(x + i, y + j)));
        // Where one group found no room, the next finds none if it is as big: it starts there.
        if (!last || box.w < last.w || box.h < last.h) {
            from = 0;
        }
        last = box;
        const [i, j] = firstPlace(from, box.w / cell / 2, box.h / cell / 2, isFree);
        from = Math.max(
            0,
            Math.floor(Math.hypot((i + box.w / cell / 2) / 1.25, (j + box.h / cell / 2) / 0.8)) - 1
        );
        cells.forEach(([x, y]) => taken.add(keyOf(x + i, y + j)));
        for (const node of box.nodes) {
            node.x += i * cell - box.x1;
            node.y += j * cell - box.y1;
        }
    }
}

/** The first free cell on ever wider rings round the middle, wider than they are high. */
function firstPlace(from, halfW, halfH, isFree) {
    for (let ring = from; ; ring++) {
        const steps = Math.max(1, ring * 5);
        for (let step = 0; step < steps; step++) {
            const angle = (step / steps) * 2 * Math.PI;
            const i = Math.round(ring * 1.25 * Math.cos(angle) - halfW);
            const j = Math.round(ring * 0.8 * Math.sin(angle) - halfH);
            if (isFree(i, j)) {
                return [i, j];
            }
        }
    }
}

/** Arranges connected groups each alone, the Nodes that nothing connects in a grid, side by side. */
function sideBySide(nodes, connections, isLone, arrangeGroup, gap) {
    const groups = connectedGroups(nodes, connections);
    const lone = groups.filter((group) => isLone(group.nodes)).flatMap((group) => group.nodes);
    const others = groups.filter((group) => !isLone(group.nodes));
    others.forEach((group) => arrangeGroup(group.nodes, group.connections));
    if (lone.length > 0) {
        asGrid(lone);
    }
    pack([...others.map((group) => group.nodes), ...(lone.length > 0 ? [lone] : [])], gap);
}

/**
 * Arranges each Family alone, as a tree or by forces, then the Families as boxes that nothing else
 * enters, those that name each other near.
 */
function byFamilies(nodes, connections, topToBottom) {
    const familyOf = familiesOf(nodes, connections);
    const inner = grouped(
        connections.filter(({ source, target }) => familyOf.get(source) === familyOf.get(target)),
        ({ source }) => familyOf.get(source)
    );
    const boxes = [...grouped(nodes, ({ id }) => familyOf.get(id))].map(([head, members]) => {
        const held = inner.get(head) ?? [];
        if (members.length === 1) {
            members[0].x = 0;
            members[0].y = 0;
        } else if (topToBottom) {
            asTree(
                members,
                held.filter(({ template }) => !template),
                head
            );
        } else {
            byForces(members, held, NODE_FORCES);
        }
        const box = boxOf(members);
        for (const member of members) {
            member.x -= (box.x1 + box.x2) / 2;
            member.y -= (box.y1 + box.y2) / 2;
        }
        // A Node alone has no area; a Family of a few has one, and a bigger one its name over it.
        const around = members.length > 1 ? 2 * AREA_PADDING + 12 : 0;
        const name = members.length >= NAMED_FROM ? 34 : 0;
        const first = members.find(({ id }) => id === head);
        return {
            id: head,
            kind: first.kind,
            label: first.label,
            members,
            w: box.w + around,
            h: box.h + around + name,
            dy: -name / 2,
            r: Math.sqrt((box.w + around) * (box.h + around)) / 2,
        };
    });
    const across = new Map();
    for (const { source, target } of connections) {
        const pair = [familyOf.get(source), familyOf.get(target)].sort(compareIds);
        if (pair[0] !== pair[1]) {
            across.set(JSON.stringify(pair), { source: pair[0], target: pair[1] });
        }
    }
    sideBySide(
        boxes,
        [...across.values()],
        (group) => group.length === 1 && group[0].members.length === 1,
        (group, held) => {
            if (group.length === 1) {
                group[0].x = 0;
                group[0].y = 0;
            } else {
                byForces(group, held, FAMILY_FORCES);
            }
        },
        40
    );
    for (const box of boxes) {
        for (const member of box.members) {
            member.x += box.x;
            member.y += box.y;
        }
    }
}

/** The connections between two different Nodes of the list. */
function between(nodes, connections) {
    const ids = new Set(nodes.map(({ id }) => id));
    return connections.filter(
        ({ source, target }) => source !== target && ids.has(source) && ids.has(target)
    );
}

/** The place of each Node, by its id. */
const placesOf = (nodes) => nodes.map(({ id, x, y }) => ({ id, x, y }));

/**
 * Arranges a whole graph. With `groupFamilies`, the Nodes of each Family are together, clear of the
 * others, and with `topToBottom` too, each Family is a tree with its head at the top.
 */
export function arrangeWhole({ nodes: given, connections: all }, { groupFamilies, topToBottom }) {
    // In an order of their own: the page's changes as kinds are hidden and shown.
    const nodes = given.map((node) => ({ ...node })).sort((a, b) => compareIds(a.id, b.id));
    const connections = between(nodes, all).sort(
        (a, b) => compareIds(a.source, b.source) || compareIds(a.target, b.target)
    );
    if (nodes.length === 0) {
        return [];
    }
    if (groupFamilies) {
        byFamilies(nodes, connections, topToBottom);
    } else {
        sideBySide(
            nodes,
            connections,
            (group) => group.length === 1,
            (group, held) => byForces(group, held, NODE_FORCES),
            60
        );
    }
    return placesOf(nodes);
}

/**
 * Moves each new Node that is still on another to the free place nearest it, on ever wider rings: in
 * a crowd that keeps its places, pushing finds it no room.
 */
function toFreePlaces(added, drawn) {
    const all = [...drawn, ...added];
    // Two boxes that meet are in the same cell of a grid, or in two side by side.
    const cellW = all.reduce((most, { w }) => Math.max(most, w), 1) + GAP;
    const cellH = all.reduce((most, { h }) => Math.max(most, h), 1) + GAP;
    const cellOf = ({ x, y, dy }) => [Math.floor(x / cellW), Math.floor((y + dy) / cellH)];
    const keyOf = (i, j) => `${i} ${j}`;
    const cells = grouped(all, (node) => keyOf(...cellOf(node)));
    const isFree = (node, gap) => {
        const [column, row] = cellOf(node);
        return [-1, 0, 1].every((i) =>
            [-1, 0, 1].every((j) =>
                (cells.get(keyOf(column + i, row + j)) ?? []).every(
                    (other) =>
                        other.id === node.id ||
                        Math.abs(other.x - node.x) >= (other.w + node.w) / 2 + gap ||
                        Math.abs(other.y + other.dy - node.y - node.dy) >=
                            (other.h + node.h) / 2 + gap
                )
            )
        );
    };
    for (const node of added.filter((each) => !isFree(each, 0))) {
        const from = keyOf(...cellOf(node));
        cells.set(
            from,
            cells.get(from).filter((other) => other !== node)
        );
        Object.assign(
            node,
            freePlaceBy(node, (place) => isFree({ ...node, ...place }, GAP))
        );
        const to = keyOf(...cellOf(node));
        cells.set(to, [...(cells.get(to) ?? []), node]);
    }
}

/** The first free place on ever wider rings around a place. */
function freePlaceBy({ x, y }, isFree) {
    for (let ring = 1; ; ring++) {
        const steps = ring * 6;
        for (let step = 0; step < steps; step++) {
            const angle = (step / steps) * 2 * Math.PI;
            const place = {
                x: x + ring * 20 * Math.cos(angle),
                y: y + ring * 20 * Math.sin(angle),
            };
            if (isFree(place)) {
                return place;
            }
        }
    }
}

/** How far from a new Node's first place a drawn Node is near enough to matter to it. */
const NEAR = 1200;

/**
 * Finds places for the Nodes that come into a drawn graph, whose Nodes (those with an `x` and a `y`)
 * all stay where they are. A new Node goes by those it is connected to; new Nodes that nothing
 * connects to the drawn ones are arranged alone, under the graph.
 */
export function arrangeNew({ nodes, connections: all }, options) {
    const drawn = nodes.filter(({ x }) => x !== undefined);
    const added = nodes.filter(({ x }) => x === undefined);
    const connections = between(nodes, all);
    const places = new Map(drawn.map((node) => [node.id, node]));
    const groups = connectedGroups(added, between(added, connections));
    const anchors = new Map();
    for (const { source, target } of connections) {
        if (places.has(source) !== places.has(target)) {
            const [anchor, id] = places.has(source) ? [source, target] : [target, source];
            anchors.set(id, [...(anchors.get(id) ?? []), places.get(anchor)]);
        }
    }
    const isAnchored = (group) => group.nodes.some(({ id }) => anchors.has(id));
    const anchored = groups.filter(isAnchored).flatMap((group) => group.nodes);
    const starts = [];
    for (const group of groups.filter(isAnchored)) {
        const first = group.nodes.find(({ id }) => anchors.has(id));
        for (const node of group.nodes) {
            const beside = anchors.get(node.id) ?? anchors.get(first.id);
            const mean = (key) => beside.reduce((sum, at) => sum + at[key], 0) / beside.length;
            // A spiral by the golden angle, so that no two new Nodes start on the same spot.
            const angle = starts.length * 2.39996;
            const away = 90 + 12 * Math.sqrt(starts.length);
            starts.push({
                ...node,
                x: mean('x') + away * Math.cos(angle),
                y: mean('y') + away * Math.sin(angle),
            });
        }
    }
    const isNear = ({ x, y }) =>
        starts.some((at) => Math.abs(at.x - x) < NEAR && Math.abs(at.y - y) < NEAR);
    const held = drawn.filter(isNear).map((node) => ({ ...node, fx: node.x, fy: node.y }));
    if (anchored.length > 0) {
        const near = [...held, ...starts];
        byForces(near, between(near, connections), {
            ...NODE_FORCES,
            pull: 0,
            reach: 500,
            untangle: 120,
        });
        toFreePlaces(starts, drawn);
    }
    const alone = groups.filter((group) => !isAnchored(group)).flatMap((group) => group.nodes);
    const apartFrom = arrangeWhole({ nodes: alone, connections }, options);
    const sizes = new Map(alone.map((node) => [node.id, node]));
    const under = boxOf([...drawn, ...starts]);
    const own = boxOf(apartFrom.map((place) => ({ ...sizes.get(place.id), ...place })));
    return [
        ...placesOf(starts),
        ...apartFrom.map(({ id, x, y }) => ({
            id,
            x: x + (under.x1 + under.x2 - own.x1 - own.x2) / 2,
            y: y + under.y2 + 120 - own.y1,
        })),
    ];
}
