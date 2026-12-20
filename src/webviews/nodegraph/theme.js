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
        accent: value('--accent'),
        fade: number('--fade', 0.35),
        selection: value('--selection') === 'seal' ? 'seal' : 'halo',
        /** Which look of the Nodes' pictures and colours the extension sent to draw. */
        look: value('--look') === 'parchment' ? 'parchment' : 'ink',
        disc: value('--panel-solid'),
        font: value('--vscode-font-family') || 'sans-serif',
    };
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
 * selection's, the search's) takes a quarter of a second, which costs too much on a big graph.
 */
export function graphStyle(theme, looks, edgeScale, animated) {
    const lookOf = (ele) => drawnLook(looks(), theme, ele.data('look'), ele.data('registry'));
    return [
        {
            selector: 'node',
            style: {
                label: 'data(label)',
                'font-family': theme.font,
                'font-size': (ele) => 20 + ele.degree() * 2,
                'text-valign': 'bottom',
                'text-margin-y': 6,
                color: theme.label,
                'text-outline-color': theme.labelOutline,
                'text-outline-width': 2,
                shape: 'ellipse',
                'background-color': theme.disc,
                'background-image': (ele) => lookOf(ele).image ?? 'none',
                'background-fit': 'none',
                'background-width': '58%',
                'background-height': '58%',
                'border-width': 3,
                'border-style': 'solid',
                'border-color': (ele) => lookOf(ele).color,
                width: (ele) => 30 + ele.degree() * 2,
                height: (ele) => 30 + ele.degree() * 2,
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
