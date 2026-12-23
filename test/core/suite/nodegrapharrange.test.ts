import * as assert from 'assert';
import { createRequire } from 'module';
import * as path from 'path';

import { checkoutRoot } from '../shippedDatasets';

interface Connection {
    source: string;
    target: string;
    template?: boolean;
}
interface Place {
    id: string;
    x: number;
    y: number;
}
/** A Node as the page sends it to be arranged: a disc with its name under it. */
interface Sized {
    id: string;
    kind: string;
    label: string;
    r: number;
    w: number;
    h: number;
    dy: number;
    x?: number;
    y?: number;
}
interface Options {
    groupFamilies: boolean;
    topToBottom: boolean;
}

/**
 * The page's modules, loaded by path: they are plain JavaScript, which tsc does not read. The tests'
 * loader (tsx) turns their `export`s into those of a CommonJS module.
 */
function pageModule<T>(name: string): T {
    const load = createRequire(__filename);
    return load(path.join(checkoutRoot(), 'src/webviews/nodegraph', name)) as T;
}
const { familiesOf } = pageModule<{
    familiesOf(
        nodes: { id: string; kind: string }[],
        connections: Connection[]
    ): Map<string, string>;
}>('families.js');
const { arrangeWhole, arrangeNew } = pageModule<{
    arrangeWhole(graph: { nodes: Sized[]; connections: Connection[] }, options: Options): Place[];
    arrangeNew(graph: { nodes: Sized[]; connections: Connection[] }, options: Options): Place[];
}>('arrange.js');

/** `a>b` is a Link from a to b, `a:b` says that a has the template b. */
function connections(...written: string[]): Connection[] {
    return written.map((each) => {
        const [, source, sign, target] = /^(\w+)([>:])(\w+)$/.exec(each)!;
        return { source, target, template: sign === ':' };
    });
}

/** The Nodes that connections name, of the kind that the first letter says: `m` a mob, else a skill. */
function nodesOf(all: Connection[], ...others: string[]): Sized[] {
    const ids = new Set([...all.flatMap(({ source, target }) => [source, target]), ...others]);
    return [...ids].map((id) => ({
        id,
        kind: id.startsWith('m') ? 'mob' : 'metaskill',
        label: id,
        r: 18,
        w: 120,
        h: 60,
        dy: 12,
    }));
}

/** Each Family as `head: members`. */
function families(all: Connection[], ...others: string[]): string[] {
    const nodes = nodesOf(all, ...others);
    const groups = new Map<string, string[]>();
    for (const [id, head] of familiesOf(nodes, all)) {
        groups.set(head, [...(groups.get(head) ?? []), id]);
    }
    return [...groups].map(([head, ids]) => `${head}: ${ids.sort().join(' ')}`).sort();
}

/** The pairs of Nodes whose boxes, disc and name, overlap. */
function overlaps(nodes: Sized[], places: Place[]): string[] {
    const placeOf = new Map(places.map((place) => [place.id, place]));
    const boxes = nodes.map((node) => ({ ...node, ...placeOf.get(node.id) }) as Required<Sized>);
    return boxes.flatMap((a, index) =>
        boxes
            .slice(index + 1)
            .filter(
                (b) =>
                    Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
                    Math.abs(a.y + a.dy - b.y - b.dy) < (a.h + b.h) / 2
            )
            .map((b) => `${a.id} ${b.id}`)
    );
}

/** Mobs with skills that call more skills, some of them shared, and one template of them all. */
function pack(mobs: number): Connection[] {
    return Array.from({ length: mobs }, (_, mob) => [
        `m${mob}:mBase`,
        ...Array.from({ length: 2 + (mob % 9) }, (_, skill) =>
            skill % 3 === 2 ? `s${mob}_${skill - 1}>s${mob}_${skill}` : `m${mob}>s${mob}_${skill}`
        ),
        ...(mob % 3 === 0 ? [`s${mob}_0>shared`] : []),
    ]).flatMap((written) => connections(...written));
}

const TREES = { groupFamilies: true, topToBottom: true };
const CLUSTERS = { groupFamilies: true, topToBottom: false };
const FREE = { groupFamilies: false, topToBottom: false };

suite('The Families of the Node graph', () => {
    test('a Family is a Node that no other names, with all that it leads to', () => {
        assert.deepStrictEqual(families(connections('m1>a', 'a>b', 'm2>c'), 'alone'), [
            'alone: alone',
            'm1: a b m1',
            'm2: c m2',
        ]);
    });

    test('a template joins no Families', () => {
        assert.deepStrictEqual(families(connections('m1:mBase', 'm2:mBase', 'm1>a', 'mBase>b')), [
            'm1: a m1',
            'm2: m2',
            'mBase: b mBase',
        ]);
    });

    test('a Node that two lead to is of the nearest one', () => {
        assert.deepStrictEqual(families(connections('m1>a', 'a>b', 'm2>b')), [
            'm1: a m1',
            'm2: b m2',
        ]);
    });

    test('a Node as near to two is of the same one, whatever the order of the Nodes', () => {
        const all = connections('m1>a', 'm2>a');
        const nodes = nodesOf(all);
        assert.deepStrictEqual(
            [nodes, [...nodes].reverse()].map((given) => familiesOf(given, all).get('a')),
            ['m1', 'm1']
        );
    });

    test('a Node that three Families name heads one of its own, with what only it leads to', () => {
        assert.deepStrictEqual(
            families(connections('m1>shared', 'm2>shared', 'm3>shared', 'shared>x', 'm1>a')),
            ['m1: a m1', 'm2: m2', 'm3: m3', 'shared: shared x']
        );
    });

    test('Nodes that name each other in a loop are the rarest kind’s', () => {
        assert.deepStrictEqual(families(connections('a>m1', 'm1>b', 'b>a', 'b>c')), [
            'm1: a b c m1',
        ]);
    });

    test('a Node that names itself, and a long chain, are Families too', () => {
        const chain = Array.from({ length: 20000 }, (_, at) => ({
            source: `s${at}`,
            target: `s${at + 1}`,
        }));
        assert.deepStrictEqual(families(connections('a>a')), ['a: a']);
        const found = familiesOf(nodesOf(chain), chain);
        assert.deepStrictEqual([...new Set(found.values())], ['s0']);
    });
});

suite('The arrangement of the Node graph', () => {
    for (const [name, options] of Object.entries({ TREES, CLUSTERS, FREE })) {
        test(`no two Nodes overlap, names included, and each has a place: ${name}`, () => {
            const all = pack(40);
            const nodes = nodesOf(all, 'lone1', 'lone2', 'lone3');

            const places = arrangeWhole({ nodes, connections: all }, options);

            assert.deepStrictEqual(
                places.map(({ id }) => id).sort(),
                nodes.map((n) => n.id).sort()
            );
            assert.ok(places.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
            assert.deepStrictEqual(overlaps(nodes, places), []);
        });
    }

    test('the same graph is arranged the same way each time, whatever the order of its Nodes', () => {
        const all = pack(12);
        const nodes = nodesOf(all);
        const byId = (places: Place[]) => new Map(places.map((place) => [place.id, place]));
        for (const options of [TREES, CLUSTERS, FREE]) {
            const once = byId(arrangeWhole({ nodes, connections: all }, options));
            const turned = { nodes: [...nodes].reverse(), connections: [...all].reverse() };
            for (const [id, place] of byId(arrangeWhole(turned, options))) {
                assert.deepStrictEqual(place, once.get(id));
            }
        }
    });

    test('top to bottom, each Node is above those of its Family that it alone names', () => {
        const all = connections('m1>a', 'm1>b', 'a>c', 'c>d', 'b>e', 'b>f');
        const places = arrangeWhole({ nodes: nodesOf(all), connections: all }, TREES);
        const heightOf = new Map(places.map(({ id, y }) => [id, y]));
        for (const { source, target } of all) {
            assert.ok(heightOf.get(source)! < heightOf.get(target)!, `${source} above ${target}`);
        }
    });

    test('no Node stands among those of another Family', () => {
        const all = pack(30);
        const nodes = nodesOf(all);
        const familyOf = familiesOf(nodes, all);
        const places = arrangeWhole({ nodes, connections: all }, CLUSTERS);
        for (const head of new Set(familyOf.values())) {
            const own = places.filter(({ id }) => familyOf.get(id) === head);
            const xs = own.map(({ x }) => x);
            const ys = own.map(({ y }) => y);
            const inside = places.filter(
                ({ id, x, y }) =>
                    familyOf.get(id) !== head &&
                    x > Math.min(...xs) &&
                    x < Math.max(...xs) &&
                    y > Math.min(...ys) &&
                    y < Math.max(...ys)
            );
            assert.deepStrictEqual(inside, [], `among the Nodes of ${head}`);
        }
    });

    test('a chain of thousands of Nodes, and an empty graph, are arranged', () => {
        const chain = Array.from({ length: 5000 }, (_, at) => ({
            source: `s${at}`,
            target: `s${at + 1}`,
        }));
        assert.strictEqual(
            arrangeWhole({ nodes: nodesOf(chain), connections: chain }, TREES).length,
            5001
        );
        assert.deepStrictEqual(arrangeWhole({ nodes: [], connections: [] }, TREES), []);
    });

    test('Nodes that come into a crowd go to the free places nearest it, on no other Node', () => {
        // Rows of Nodes with no room between them, and new ones that the Node in the middle names.
        const crowd = Array.from({ length: 225 }, (_, at) => `m${at}`);
        const added = Array.from({ length: 12 }, (_, at) => ({
            source: 'm112',
            target: `new${at}`,
        }));
        const nodes = nodesOf(added, ...crowd).map((node) => {
            const at = crowd.indexOf(node.id);
            return at < 0 ? node : { ...node, x: (at % 15) * 126, y: Math.floor(at / 15) * 66 };
        });
        const places = arrangeNew({ nodes, connections: added }, TREES);

        assert.deepStrictEqual(
            places.map(({ id }) => id).sort(),
            added.map((c) => c.target).sort()
        );
        const drawn = nodes.filter((node): node is Sized & Place => node.x !== undefined);
        assert.deepStrictEqual(overlaps(nodes, [...drawn, ...places]), []);
        for (const { id, x, y } of places) {
            const away = Math.hypot(x - 882, y - 462);
            assert.ok(away < 1300, `${id} is ${Math.round(away)} away`);
        }
    });

    test('Nodes that come into a drawn graph go by those they are connected to, clear of all', () => {
        const all = pack(20);
        const nodes = nodesOf(all);
        const places = new Map(
            arrangeWhole({ nodes, connections: all }, TREES).map((place) => [place.id, place])
        );
        const drawn = nodes.map((node) => ({ ...node, ...places.get(node.id) }));
        const more = connections('m3>new1', 'm3>new2', 'new2>new3', 'other1>other2');
        const added = nodesOf(more).filter(({ id }) => !places.has(id));

        const found = arrangeNew(
            { nodes: [...drawn, ...added], connections: [...all, ...more] },
            TREES
        );

        assert.deepStrictEqual(
            found.map(({ id }) => id).sort(),
            ['new1', 'new2', 'new3', 'other1', 'other2'],
            'a drawn Node was given a place'
        );
        assert.deepStrictEqual(overlaps([...drawn, ...added], found), []);
        const by = places.get('m3')!;
        for (const { id, x, y } of found.filter((place) => /new[12]/.test(place.id))) {
            assert.ok(Math.hypot(x - by.x, y - by.y) < 700, `${id} is far from the Node naming it`);
        }
    });
});
