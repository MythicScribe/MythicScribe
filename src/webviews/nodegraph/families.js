/**
 * The Families of a graph: which Nodes belong together, and which one is at the head of them. It
 * asks only who names whom, and how many Nodes each kind has: it knows no kind of Node.
 *
 * A Node here is `{ id, kind }`, and a connection `{ source, target, template }`: the source names
 * the target, as a template or by a Link.
 */

/** The order of two ids. */
export const compareIds = (a, b) => (a < b ? -1 : Number(a > b));

/** From how many Families a Node that they all lead to heads one of its own. */
const SHARED_FROM = 3;

/** The ids that each id names by a Link, and by how many each is named. */
function linksOf(nodes, connections) {
    const named = new Map(nodes.map(({ id }) => [id, []]));
    const namedBy = new Map(nodes.map(({ id }) => [id, 0]));
    for (const { source, target, template } of connections) {
        // A template is shared by its nature: it draws no Families together.
        if (!template && source !== target && named.has(source) && named.has(target)) {
            named.get(source).push(target);
            namedBy.set(target, namedBy.get(target) + 1);
        }
    }
    return { named, namedBy };
}

/**
 * The loops of the graph (Tarjan's strongly connected components): the ids that all lead to each
 * other, most of them alone. Written without recursion, as a chain of skills can be long.
 */
function loopsOf(nodes, named) {
    const order = new Map();
    const lowest = new Map();
    const open = [];
    const isOpen = new Set();
    const loops = [];
    for (const { id: start } of nodes) {
        if (order.has(start)) {
            continue;
        }
        const path = [{ id: start, next: 0 }];
        while (path.length > 0) {
            const at = path[path.length - 1];
            if (at.next === 0) {
                order.set(at.id, order.size);
                lowest.set(at.id, order.get(at.id));
                open.push(at.id);
                isOpen.add(at.id);
            }
            const target = named.get(at.id)[at.next];
            if (target !== undefined) {
                at.next++;
                if (!order.has(target)) {
                    path.push({ id: target, next: 0 });
                } else if (isOpen.has(target)) {
                    lowest.set(at.id, Math.min(lowest.get(at.id), order.get(target)));
                }
                continue;
            }
            path.pop();
            const parent = path[path.length - 1];
            if (parent) {
                lowest.set(parent.id, Math.min(lowest.get(parent.id), lowest.get(at.id)));
            }
            if (lowest.get(at.id) === order.get(at.id)) {
                const loop = open.splice(open.lastIndexOf(at.id));
                loop.forEach((id) => isOpen.delete(id));
                loops.push(loop);
            }
        }
    }
    return loops;
}

/**
 * The Nodes that no other leads to: the first ones of the Families. Of a loop that nothing outside
 * it leads to, the Node of the rarest kind in the graph: a mob and its skills that call each other
 * are the mob's.
 */
function topsOf(nodes, named) {
    const loops = loopsOf(nodes, named);
    const loopOf = new Map(loops.flatMap((loop) => loop.map((id) => [id, loop])));
    const ledTo = new Set();
    for (const [source, targets] of named) {
        targets
            .filter((target) => loopOf.get(target) !== loopOf.get(source))
            .forEach((target) => ledTo.add(loopOf.get(target)));
    }
    const kindOf = new Map(nodes.map(({ id, kind }) => [id, kind]));
    const counts = new Map();
    nodes.forEach(({ kind }) => counts.set(kind, (counts.get(kind) ?? 0) + 1));
    const place = new Map(nodes.map(({ id }, index) => [id, index]));
    return loops
        .filter((loop) => !ledTo.has(loop))
        .map((loop) =>
            loop.reduce((best, id) => {
                const better =
                    counts.get(kindOf.get(id)) - counts.get(kindOf.get(best)) ||
                    named.get(best).length - named.get(id).length ||
                    place.get(id) - place.get(best);
                return better < 0 ? id : best;
            }, loop[0])
        )
        .sort((a, b) => place.get(a) - place.get(b));
}

/**
 * The first ones that lead to each Node, nearest first, up to `SHARED_FROM` of them: walked from all
 * of them at once, so that a Node is met at most that many times.
 */
function nearestOf(starts, named, enters = () => true) {
    const nearest = new Map();
    const queue = starts.map((id) => [id, id]);
    // The queue grows while it is walked.
    for (const [id, start] of queue) {
        const known = nearest.get(id) ?? [];
        if (known.length >= SHARED_FROM || known.includes(start)) {
            continue;
        }
        nearest.set(id, [...known, start]);
        named
            .get(id)
            .filter(enters)
            .forEach((target) => queue.push([target, start]));
    }
    return nearest;
}

/**
 * The head of each Node's Family, by the Node's id. A Family is a Node that no other leads to, with
 * the Nodes it leads to by Links; a Node that several lead to is of the nearest one's. A Node that
 * three or more Families name is shared: it heads a Family of its own. The order of the Nodes changes
 * nothing: those who place the Nodes and those who draw the areas have the same Families.
 */
export function familiesOf(given, connections) {
    const nodes = [...given].sort((a, b) => compareIds(a.id, b.id));
    const { named, namedBy } = linksOf(nodes, connections);
    const nearest = nearestOf(topsOf(nodes, named), named);
    const isShared = (id) => nearest.get(id).length >= SHARED_FROM;
    const heads = nodes
        .map(({ id }) => id)
        .filter((id) => isShared(id) && namedBy.get(id) >= SHARED_FROM);
    // What only shared Nodes lead to is of the nearest of them.
    const ofShared = nearestOf(heads, named, isShared);
    return new Map(nodes.map(({ id }) => [id, (ofShared.get(id) ?? nearest.get(id))[0]]));
}
