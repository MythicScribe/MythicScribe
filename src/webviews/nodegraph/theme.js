/**
 * How Cytoscape draws the graph in the page's look: the colours come from the CSS variables that
 * `nodegraph.css` sets on `body` for the theme's kind, so the canvas and the panels change
 * together when the VS Code theme does.
 */

/** The canvas's colours and strengths in the look of the page's theme. */
export function readTheme() {
    const css = getComputedStyle(document.body);
    const value = (name) => css.getPropertyValue(name).trim();
    const number = (name, otherwise) => {
        const read = Number.parseFloat(value(name));
        return Number.isNaN(read) ? otherwise : read;
    };
    return {
        edge: value('--edge'),
        edgeOpacity: number('--edge-opacity', 1),
        uses: value('--uses'),
        used: value('--used'),
        outside: value('--outside'),
        undefined: value('--undefined'),
        label: value('--label'),
        labelSelected: value('--label-selected'),
        labelOutline: value('--label-outline'),
        title: value('--title'),
        areaOpacity: number('--area-opacity', 0.1),
        accent: value('--accent'),
        fade: number('--fade', 0.35),
        selection: value('--selection') === 'seal' ? 'seal' : 'halo',
        /** Which look of the Nodes' pictures and colours the extension sent to draw. */
        look: value('--look') === 'parchment' ? 'parchment' : 'ink',
        disc: value('--panel-solid'),
        font: value('--vscode-font-family') || 'sans-serif',
    };
}

/** The width of a Node's disc, without its ring, by how many connections it has. */
const discOf = (degree) => 34 + Math.min(60, degree * 3);
/** The size of a Node's name, by how many connections it has. */
const fontSizeOf = (degree) => 13 + Math.min(17, degree * 1.5);
const RING = 3;
/** The space between a Node's disc and its name, and the outline of the name. */
const LABEL = { margin: 4, outline: 2 };
/** Below which size on the screen a Node's name is too small to read. */
const SMALLEST_NAME = 5;

/**
 * Measures Nodes as `graphStyle` draws them, for `arrange.js`: Cytoscape can too, but it takes a
 * second for some thousands of Nodes. `context` is that of any canvas; without one, as in a test, a
 * name's width is a guess.
 */
export function sizesOf(nodes, font, context) {
    return nodes.map((node) => {
        const degree = node.degree();
        const size = fontSizeOf(degree);
        const label = node.data('label') ?? '';
        if (context) {
            context.font = `${size}px ${font}`;
        }
        const written = context ? context.measureText(label).width : label.length * size * 0.55;
        const r = discOf(degree) / 2 + RING / 2;
        const under = LABEL.margin + size * 1.2 + LABEL.outline;
        return {
            r,
            w: Math.max(2 * r, written + 2 * LABEL.outline),
            h: 2 * r + under,
            dy: under / 2,
            font: size,
        };
    });
}

/**
 * Hides the names of the Nodes that are too small to read at the graph's zoom, or none. Cytoscape's
 * own `min-zoomed-font-size` does the same, but makes each frame of a zoom twice as long.
 */
export function hideNames(cy, tooSmall) {
    const zoom = cy.zoom();
    cy.batch(() => {
        cy.nodes().forEach((node) => {
            const isSmall = fontSizeOf(node.degree()) * zoom < SMALLEST_NAME;
            node.toggleClass('nameless', tooSmall && isSmall);
        });
    });
}

/** How the selected Node stands out: Scribe's ink's halo, or Parchment's seal ring. */
function selectionStyle(theme) {
    if (theme.selection === 'seal') {
        return {
            'outline-width': 2,
            'outline-color': theme.accent,
            'outline-offset': 3,
            'outline-opacity': 1,
        };
    }
    return {
        'underlay-color': theme.accent,
        'underlay-opacity': 0.3,
        'underlay-padding': 8,
        'underlay-shape': 'ellipse',
    };
}

/**
 * How a Node is drawn in the theme's look: the picture and colour of its look key among the looks
 * that the extension sent, else those of its kind, as the extension gives a Node its kind's look
 * where no Enum gives it one. Only a kind that the Datasets no longer have, and so have no look
 * for, is a ring of the outside colour with no picture.
 */
export function drawnLook(looks, theme, key, kind) {
    return (
        looks[key]?.[theme.look] ??
        looks[kind]?.[theme.look] ?? { color: theme.outside, image: undefined }
    );
}

/**
 * The Cytoscape style of the graph. A Node is a disc with a ring in its kind's colour and its
 * kind's picture inside, from the looks that the extension sent (`looks()`, by each Node's `look`);
 * a connection runs from the Node that names to the Node it names, with one arrow at the named
 * Node: dashed for a template, solid for a Link. `edgeScale` says how much wider the connections
 * are drawn, so that they stay visible when the graph is zoomed out. With `animated`, a fade (the
 * selection's, the search's) takes a quarter of a second, which costs too much on a big graph. A
 * `nameless` Node has no name (`hideNames`).
 */
export function graphStyle(theme, looks, edgeScale, animated) {
    const lookOf = (ele) => drawnLook(looks(), theme, ele.data('look'), ele.data('registry'));
    return [
        {
            selector: 'node',
            style: {
                label: 'data(label)',
                'font-family': theme.font,
                'font-size': (ele) => fontSizeOf(ele.degree()),
                'text-valign': 'bottom',
                'text-margin-y': LABEL.margin,
                color: theme.label,
                'text-outline-color': theme.labelOutline,
                'text-outline-width': LABEL.outline,
                shape: 'ellipse',
                'background-color': theme.disc,
                'background-image': (ele) => lookOf(ele).image ?? 'none',
                'background-fit': 'none',
                'background-width': '58%',
                'background-height': '58%',
                'border-width': RING,
                'border-style': 'solid',
                'border-color': (ele) => lookOf(ele).color,
                width: (ele) => discOf(ele.degree()),
                height: (ele) => discOf(ele.degree()),
            },
        },
        ...(animated
            ? [
                  {
                      selector: 'node, edge',
                      style: { 'transition-property': 'opacity', 'transition-duration': '0.25s' },
                  },
              ]
            : []),
        {
            selector: 'node[bucket = "linked"]',
            style: { 'border-style': 'dashed' },
        },
        {
            selector: 'node[bucket = "undefined"]',
            style: { 'border-style': 'dashed', 'border-color': theme.undefined },
        },
        {
            selector: 'edge',
            style: {
                width: () => 1.5 * edgeScale(),
                'curve-style': 'bezier',
                'line-color': theme.edge,
                opacity: theme.edgeOpacity,
                'source-arrow-shape': 'none',
                'target-arrow-shape': 'triangle',
                'target-arrow-color': theme.edge,
                'arrow-scale': 1.1,
            },
        },
        {
            selector: 'edge[type = "inheritance"]',
            style: {
                'line-style': 'dashed',
                'line-dash-pattern': [6, 5],
                'target-arrow-fill': 'hollow',
            },
        },
        {
            selector: 'edge[type = "association"]',
            style: { 'line-style': 'solid', 'target-arrow-fill': 'filled' },
        },
        {
            selector: 'edge.uses',
            style: {
                'line-color': theme.uses,
                'target-arrow-color': theme.uses,
                width: () => 2.5 * edgeScale(),
                opacity: 1,
                'z-index': 10,
            },
        },
        {
            selector: 'edge.used',
            style: {
                'line-color': theme.used,
                'target-arrow-color': theme.used,
                width: () => 2.5 * edgeScale(),
                opacity: 1,
                'z-index': 10,
            },
        },
        { selector: 'node.nameless', style: { 'text-opacity': 0 } },
        // It has no place yet: neither it nor its connections are drawn.
        { selector: 'node.unplaced', style: { display: 'none' } },
        { selector: 'node.faded', style: { opacity: theme.fade } },
        { selector: 'edge.faded', style: { opacity: theme.fade * theme.edgeOpacity } },
        { selector: '.searched-out', style: { opacity: 0.2 } },
        {
            selector: 'node:selected',
            style: {
                color: theme.labelSelected,
                'font-weight': 700,
                opacity: 1,
                ...selectionStyle(theme),
            },
        },
    ];
}

/** Calls back when the theme's kind changes: VS Code writes it as the class of `body`. */
export function onThemeChange(callback) {
    new MutationObserver(callback).observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
    });
}
