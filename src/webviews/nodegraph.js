import './nodegraph.css';

import cytoscape from 'cytoscape';
import contextMenus from 'cytoscape-context-menus';

import { createAreas } from './nodegraph/areas';
import { arrangeNew, arrangeWhole, boxOf } from './nodegraph/arrange';
import { fitIn } from './nodegraph/fit';
import { createLayout, UNPLACED, workerArranger } from './nodegraph/layout';
import {
    focusDetails,
    renderCounts,
    renderDetails,
    renderKinds,
    renderView,
} from './nodegraph/panels';
import {
    drawnLook,
    graphStyle,
    hideNames,
    onThemeChange,
    readTheme,
    sizesOf,
} from './nodegraph/theme';
import workerText from './nodegraph/worker.js?text';

cytoscape.use(contextMenus);

const vscode = acquireVsCodeApi();

let cy = null;
let cyContextMenuInstance = null;

/** The kinds of Node of the Datasets in use, each with its title. */
let kinds = [];
/**
 * The picture and colour of each look of the Nodes, by look key: each kind's, and that of a kind's
 * Nodes that an Enum with an `icon` holds. A Node's `look` names its key.
 */
let looks = {};
/** What the left panel chose: the scope, and the hidden kinds. */
let choices = { scope: 'all', hidden: [] };
/** How the user wants the graph drawn: the switches of `MythicScribe.nodeGraph`, by their keys. */
let view = {};
/** The places of the Nodes, and the areas of their Families: made with the graph. */
let layout = null;
let areas = null;
/**
 * How many graphs the page asked for (a scope, a kind toggled, a Refresh) that the extension has
 * not sent yet. The extension answers each in turn; only the last answer is drawn, and until it
 * comes the page's own choices are the newest.
 */
let awaitedGraphs = 0;
/** What the page waits for: the extension to read the files, and the Nodes to get their places. */
const waits = { reading: false, layingOut: false };

let wheelSensitivity = document.getElementById('wheelSensitivity').value
    ? Number.parseFloat(document.getElementById('wheelSensitivity').value)
    : 2;
if (Number.isNaN(wheelSensitivity) || wheelSensitivity <= 0) {
    // eslint-disable-next-line no-console
    console.warn('Invalid wheel sensitivity value, using default of 2');
    wheelSensitivity = 2;
}

const elements = {
    search: document.getElementById('search'),
    scope: document.getElementById('scope'),
    kinds: document.getElementById('kinds'),
    view: document.getElementById('view'),
    counts: document.getElementById('counts'),
    busy: document.getElementById('busy'),
    details: document.getElementById('details'),
    zoomLevel: document.getElementById('zoom-level'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Listen for messages from the extension
window.addEventListener('message', (event) => {
    const message = event.data;
    if (message.type === 'graphData') {
        takeChoices(message);
        renderGraph(message.data);
    } else if (message.type === 'filesRead') {
        takeWaits({ reading: message.reading });
        // With a graph asked for, the answer to come has the Nodes of these files too.
        if (awaitedGraphs === 0) {
            takeChoices(message);
            drawAnew(message.data);
        }
    } else if (message.type === 'updatedGraph') {
        awaitedGraphs = Math.max(0, awaitedGraphs - 1);
        if (awaitedGraphs > 0 && cy) {
            // A newer graph is on its way: drawing this one would only be undone.
            return;
        }
        takeChoices(message);
        drawAnew(message.data);
    } else if (message.type === 'addGraphData') {
        addDiscovered(message.data);
    } else if (message.type === 'importedData') {
        takeLooks(message);
        importGraph(message.data);
    } else if (message.type === 'view') {
        takeView(message.view);
    } else if (message.type === 'looks') {
        takeLooks(message);
        if (cy) {
            takeLookKeys(message.lookKeys ?? {});
            cy.style(graphStyleOfTheme());
            areas.refresh();
            showPanels();
        }
    }
});

/** Draws a graph in place of the one drawn, if any. */
function drawAnew(graphData) {
    if (cy) {
        updateGraph(graphData);
    } else {
        renderGraph(graphData);
    }
}

/** Says what the page waits for, if anything. */
function takeWaits(changed) {
    Object.assign(waits, changed);
    elements.busy.hidden = !waits.reading && !waits.layingOut;
    elements.busy.textContent = waits.reading ? 'Reading files…' : 'Laying out…';
}

/** Asks the extension for the graph of a new choice, or of a Refresh. */
function askForGraph(type, data) {
    awaitedGraphs++;
    vscode.postMessage({ type, data });
}

/** Takes the kinds of Node and their looks from a message of the extension. */
function takeLooks(message) {
    kinds = message.kinds ?? kinds;
    looks = message.looks ?? looks;
}

/**
 * Gives each drawn Node the look key that the extension worked out for it anew, by its id. A Node
 * that no file defines has none, and keeps its kind's.
 */
function takeLookKeys(lookKeys) {
    cy.batch(() => {
        cy.nodes().forEach((node) => {
            const key = lookKeys[node.id()];
            if (key !== undefined) {
                node.data('look', key);
            }
        });
    });
}

/** Draws the graph as the settings say now: only what they change. */
function takeView(next) {
    const before = view;
    view = next ?? view;
    renderView(elements.view, view);
    if (!cy) {
        return;
    }
    const changed = (...keys) => keys.some((key) => before[key] !== view[key]);
    if (changed('hideSmallNames')) {
        hideNames(cy, view.hideSmallNames);
    }
    if (changed('groupFamilies') || (view.groupFamilies && changed('topToBottom'))) {
        layout.layOutWhole();
    }
    areas.refresh();
}

/** Takes the left panel's choices, the kinds of Node and their looks from a message. */
function takeChoices(message) {
    choices = message.choices ?? choices;
    takeWaits({ reading: message.reading });
    takeLooks(message);
    takeView(message.view);
    elements.scope.value = choices.scope;
}

/** The title of each kind of Node, and its colour in the look of a theme, as a function of the kind. */
function kindsIn(theme) {
    return (kind) => {
        const known = kinds.find((each) => each.kind === kind) ?? { kind, title: kind };
        return { ...known, color: drawnLook(looks, theme, kind, kind).color };
    };
}

/**
 * How much wider the connections are drawn than at a zoom of 100%: as much as the graph is zoomed
 * out, so that they keep about the same width on the screen.
 */
let edgeScale = 1;

/**
 * Up to how many Nodes a fade is animated: on a bigger graph, animating the opacity of every
 * element made selecting a Node stall.
 */
const ANIMATED_UP_TO = 400;

/** Whether the style drawn animates the fades. */
let animated = true;

function graphStyleOfTheme(count = cy.nodes().length) {
    animated = count <= ANIMATED_UP_TO;
    return graphStyle(
        readTheme(),
        () => looks,
        () => edgeScale,
        animated
    );
}

/** Draws the graph's style anew when it grew past the animated fades, or shrank back. */
function restyleForSize() {
    if (animated !== cy.nodes().length <= ANIMATED_UP_TO) {
        cy.style(graphStyleOfTheme());
    }
}

/** The wait for the zoom to rest before the connections take their new width. */
let edgeScaleTimer;
/** When the zoom last changed. */
let zoomedAt = 0;

/**
 * Once the zoom has rested, hides or shows the names that became too small or big enough to read, and
 * draws the connections again if their width changed by a tenth or more:
 * restyling every element on each step of a zoom stalled it on a big graph.
 */
function scaleEdges() {
    clearTimeout(edgeScaleTimer);
    // On a graph so big that a frame takes longer than the wait, the next step of the zoom comes
    // after it: the wait is then twice the time between two steps, up to a second.
    const since = performance.now() - zoomedAt;
    zoomedAt += since;
    const wait = Math.min(1000, Math.max(150, since < 1000 ? 2 * since : 0));
    edgeScaleTimer = setTimeout(() => {
        hideNames(cy, view.hideSmallNames);
        const scale = Math.max(1, 1 / cy.zoom());
        if (Math.abs(scale - edgeScale) / edgeScale >= 0.1) {
            edgeScale = scale;
            cy.edges().updateStyle();
        }
    }, wait);
}

/** The part of the canvas that no panel covers, in rendered pixels. */
function freeArea() {
    const canvas = cy.container().getBoundingClientRect();
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const area = {
        x1: box('.side.left').right - canvas.left,
        x2: box('.side.right').left - canvas.left,
        y1: box('.toolbar').bottom - canvas.top,
        y2: box('.zoom').top - canvas.top,
    };
    // In a narrow window the panels leave little between them: use the whole width.
    return area.x2 - area.x1 < 200 ? { ...area, x1: 0, x2: canvas.width } : area;
}

/** The pan that puts a point of the graph in the middle of the free area, at a zoom level. */
function panTo(point, level) {
    const area = freeArea();
    return {
        x: (area.x1 + area.x2) / 2 - level * point.x,
        y: (area.y1 + area.y2) / 2 - level * point.y,
    };
}

/** Fits the graph, with the names of its Families, in the part of the canvas between the panels. */
function fitView() {
    const drawn = cy.nodes();
    if (drawn.empty()) {
        return;
    }
    // Cytoscape's own box of the graph measures each name again, which takes long on a big one.
    const sizes = drawnSizes(drawn);
    const box = boxOf(drawn.map((node, index) => ({ ...node.position(), ...sizes[index] })));
    cy.viewport(fitIn(freeArea(), box, areas.names(), { least: cy.minZoom(), most: 2 }));
}

/** A canvas that is never shown, to measure the names. */
const measuring = document.createElement('canvas').getContext('2d');

/** The sizes of Nodes as they are drawn. */
const drawnSizes = (nodes) => sizesOf(nodes, readTheme().font, measuring);

/** The places of the drawn graph's Nodes: a whole graph laid out, or imported, is fitted. */
function layoutOf(graph) {
    return createLayout(graph, {
        arranger: workerArranger(workerText, (request) =>
            (request.whole ? arrangeWhole : arrangeNew)(request.graph, request.options)
        ),
        sizesOf: drawnSizes,
        options: () => view,
        onBusy: (layingOut) => takeWaits({ layingOut }),
        onPlaced: (fits) => {
            areas.refresh();
            if (fits) {
                fitView();
            }
            // Before they are drawn: a name drawn once takes as long as one that stays.
            hideNames(graph, view.hideSmallNames);
        },
    });
}

/** The areas of the Families: the user sees them only where the Families are laid out together. */
function areasOf(graph) {
    return createAreas(graph, {
        sizesOf: drawnSizes,
        show: () => ({
            areas: view.groupFamilies && view.familyAreas,
            names: view.groupFamilies && view.familyNames,
        }),
        look: () => {
            const theme = readTheme();
            const kindOf = kindsIn(theme);
            return { theme, colorOf: (kind) => kindOf(kind).color };
        },
    });
}

/** Lays out the Nodes added, around those drawn. The style follows the graph's new size. */
function layOutAdded(added) {
    restyleForSize();
    layout.layOutNew(added);
}

/**
 * Adds the Nodes and edges of a graph that are not drawn yet, and gives each drawn Node that
 * `takesData` accepts the data the graph sends for it. Returns the Nodes added.
 */
function addElements({ nodes, edges }, takesData) {
    const added = cy.collection();
    cy.batch(() => {
        nodes.forEach((node) => {
            const existing = cy.getElementById(node.data.id);
            if (existing.empty()) {
                added.merge(cy.add({ ...node, classes: UNPLACED }));
            } else if (takesData(existing)) {
                const { id: _id, ...data } = node.data;
                existing.data(data);
            }
        });
        cy.add(edges.filter((edge) => cy.getElementById(edge.data.id).empty()));
    });
    return added;
}

/** Adds the Nodes that Discover found, fills in the Node it discovered, and their edges. */
function addDiscovered(graphData) {
    layOutAdded(addElements(graphData, (existing) => existing.data('unknown') === true));
    searchNodes();
    showSelection();
}

/**
 * Draws the graph of new choices or of a Refresh: removes what is gone, keeps the places of the
 * Nodes still there, and lays out those that appear. The extension sends the Nodes that Discover
 * added with a kind toggled, and leaves them out after a scope chosen or a Refresh.
 */
function updateGraph(graphData) {
    const wanted = new Set([...graphData.nodes, ...graphData.edges].map(({ data }) => data.id));
    let added = cy.collection();
    cy.batch(() => {
        const leaving = cy.elements().filter((element) => !wanted.has(element.id()));
        layout.remember(leaving);
        leaving.remove();
        added = addElements(graphData, () => true);
    });
    layOutAdded(added);
    searchNodes();
    showSelection();
}

/**
 * Draws an imported graph in the current look, in place of the one drawn: the extension sends its
 * Nodes, each with its look key and its position, and its connections.
 */
function importGraph(graph) {
    if (!cy) {
        return;
    }
    cy.batch(() => {
        cy.elements().remove();
        cy.add([
            ...graph.nodes.map((node) => ({ ...node, classes: node.position ? '' : UNPLACED })),
            ...graph.edges,
        ]);
    });
    restyleForSize();
    layout.forget();
    searchNodes();
    showSelection();
}

/**
 * Centres the view on a Node, between the panels; at once where the system asks for reduced
 * motion.
 */
function centre(node) {
    const pan = panTo(node.position(), cy.zoom());
    if (reducedMotion.matches) {
        cy.pan(pan);
    } else {
        cy.animate({ pan }, { duration: 250 });
    }
}

/** Selects a Node, alone, and centres it. */
function selectAndCentre(node) {
    cy.nodes(':selected').not(node).unselect();
    node.select();
    centre(node);
}

/** Posts a message about a Node, named as the extension finds it. */
function postAbout(type, node) {
    vscode.postMessage({
        type,
        data: { registry: node.data('registry'), label: node.data('label') },
    });
}

/**
 * Shows the selection: what the selected Node names in the uses colour, what names it in the used
 * colour, the rest faded; then the panels.
 */
function showSelection() {
    const selected = cy.nodes(':selected').first();
    cy.batch(() => {
        cy.elements().removeClass('faded uses used');
        if (selected.nonempty()) {
            selected.outgoers('edge').addClass('uses');
            selected.incomers('edge').addClass('used');
            cy.elements().difference(selected.closedNeighborhood()).addClass('faded');
        }
    });
    areas.refresh();
    showPanels(selected);
}

/** Writes the panels anew from the elements and the choices. */
function showPanels(selected = cy.nodes(':selected').first()) {
    const kindOf = kindsIn(readTheme());
    const counts = new Map();
    cy.nodes().forEach((node) => {
        const kind = node.data('registry');
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
    });
    renderKinds(elements.kinds, {
        kinds: kinds.map(({ kind }) => kindOf(kind)),
        hidden: choices.hidden,
        counts,
        reading: waits.reading,
        onToggle: (kind) => {
            const hidden = choices.hidden.includes(kind)
                ? choices.hidden.filter((other) => other !== kind)
                : [...choices.hidden, kind];
            // A second click before the graph comes toggles from this choice, not the last drawn.
            choices = { ...choices, hidden };
            askForGraph('setHiddenKinds', hidden);
            showPanels();
        },
    });
    renderCounts(elements.counts, cy);
    renderDetails(elements.details, selected.nonempty() ? selected : undefined, {
        kindOf,
        onSelect: (node) => {
            selectAndCentre(node);
            focusDetails(elements.details);
        },
        onGoTo: (node) => postAbout('goToNode', node),
        onDiscover: (node) => postAbout('discoverNode', node),
    });
}

function showZoom() {
    elements.zoomLevel.textContent = `${Math.round(cy.zoom() * 100)}%`;
}

/** Zooms by a factor about the middle of the canvas. */
function zoomBy(factor) {
    const level = Math.min(cy.maxZoom(), Math.max(cy.minZoom(), cy.zoom() * factor));
    cy.zoom({ level, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
}

const contextMenusOptions = {
    contextMenuClasses: ['context-menu'],
    menuItemClasses: ['context-menu-li'],
    menuItems: [
        {
            id: 'goToNode',
            content: 'Go to Definition',
            tooltipText: 'Navigate to the node in the source code',
            selector: 'node',
            onClickFunction: (event) => postAbout('goToNode', event.target),
        },
        {
            id: 'goToEdge',
            content: 'Go to Edge Definition',
            tooltipText: 'Navigate to the edge in the source code',
            selector: 'edge',
            onClickFunction: (event) => {
                vscode.postMessage({ type: 'goToEdge', data: event.target.data() });
            },
        },
        {
            id: 'discoverNode',
            content: 'Discover Node',
            tooltipText: 'Discover the Node and its outgoing connections',
            selector: 'node',
            show: false,
            onClickFunction: (event) => {
                if (event.target.data('unknown')) {
                    postAbout('discoverNode', event.target);
                }
            },
        },
    ],
};

/** The Nodes whose name holds the search, an exact name first, then by name. */
function matchesOf(query) {
    return cy
        .nodes()
        .filter((node) => node.data('label').toLowerCase().includes(query))
        .sort((a, b) => {
            const exact = (node) => (node.data('label').toLowerCase() === query ? 0 : 1);
            return exact(a) - exact(b) || a.data('label').localeCompare(b.data('label'));
        });
}

/** Fades what does not match the search: run again each time the drawn elements change. */
function searchNodes() {
    const query = elements.search.value.trim().toLowerCase();
    cy.batch(() => {
        cy.elements().removeClass('searched-out');
        if (query !== '') {
            const matched = matchesOf(query);
            cy.elements()
                .difference(matched.union(matched.connectedEdges()))
                .addClass('searched-out');
        }
    });
    areas.refresh();
}

/** Enter in the search box: selects the first match, centres it, and moves to the right panel. */
function selectFirstMatch() {
    const query = elements.search.value.trim().toLowerCase();
    const first = query === '' ? cy.collection() : matchesOf(query).first();
    if (first.nonempty()) {
        // The right panel is the way on from the search box: Tab reaches Go to Definition.
        setCollapsed('right', false);
        selectAndCentre(first);
        focusDetails(elements.details);
    }
}

/** Whether a side panel is collapsed to a rail. */
function isCollapsed(side) {
    return document.getElementById(`${side}-panel`).classList.contains('collapsed');
}

/**
 * Collapses a side panel to a rail, or expands it again, and tells the extension, which keeps the
 * choice for the workspace. The graph keeps its place in the middle of the part the panels leave.
 */
function setCollapsed(side, collapsed) {
    if (isCollapsed(side) === collapsed) {
        return;
    }
    const toggle = document.getElementById(`${side}-toggle`);
    const before = cy && freeArea();
    document.getElementById(`${side}-panel`).classList.toggle('collapsed', collapsed);
    document.getElementById(toggle.getAttribute('aria-controls')).hidden = collapsed;
    const label = `${collapsed ? 'Expand' : 'Collapse'} the ${side} panel`;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    if (cy) {
        const after = freeArea();
        cy.panBy({ x: (after.x1 + after.x2 - before.x1 - before.x2) / 2, y: 0 });
    }
    vscode.postMessage({
        type: 'setCollapsed',
        data: { left: isCollapsed('left'), right: isCollapsed('right') },
    });
}

/** Sends the graph to export: the extension writes its Nodes, connections and places, no look. */
function exportGraph() {
    vscode.postMessage({ type: 'export', data: { elements: cy.json().elements } });
}

// Function to initialize and render the graph using Cytoscape
function renderGraph(graphData) {
    cy = cytoscape({
        container: document.getElementById('cy'),
        elements: [
            ...graphData.nodes.map((node) => ({ ...node, classes: UNPLACED })),
            ...graphData.edges,
        ],
        style: graphStyleOfTheme(graphData.nodes.length),
        minZoom: 0.02,
        maxZoom: 8,
        boxSelectionEnabled: false,
        selectionType: 'single',
        wheelSensitivity: wheelSensitivity,
    });

    cyContextMenuInstance = cy.contextMenus(contextMenusOptions);

    cy.on('select unselect', 'node', () => showSelection());

    // Double-click is Go to Definition.
    cy.on('dbltap', 'node', (event) => postAbout('goToNode', event.target));

    cy.on('cxttap', 'node', function (event) {
        const unknown = event.target.data('unknown');
        if (unknown) {
            cyContextMenuInstance.showMenuItem('discoverNode');
        } else {
            cyContextMenuInstance.hideMenuItem('discoverNode');
        }
    });

    cy.on('zoom', () => {
        showZoom();
        scaleEdges();
    });
    layout = layoutOf(cy);
    areas = areasOf(cy);
    layout.layOutNew(cy.nodes());
    showZoom();
    showSelection();
}

onThemeChange(() => {
    if (cy) {
        cy.style(graphStyleOfTheme());
        areas.refresh();
        // The kinds' colours are those of the look.
        showPanels();
    }
});

elements.view.addEventListener('change', ({ target }) => {
    // Drawn at once; the extension writes the setting, and sends the settings again.
    takeView({ ...view, [target.dataset.setting]: target.checked });
    vscode.postMessage({
        type: 'setView',
        data: { setting: target.dataset.setting, on: target.checked },
    });
});
elements.search.addEventListener('input', () => cy && searchNodes());
elements.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && cy) {
        event.preventDefault();
        selectFirstMatch();
    }
});
elements.scope.addEventListener('change', () => {
    choices = { ...choices, scope: elements.scope.value };
    askForGraph('setScope', elements.scope.value);
});
document
    .getElementById('layout-button')
    .addEventListener('click', () => cy && layout.layOutWhole());
document.getElementById('fit-button').addEventListener('click', () => cy && fitView());
document.getElementById('refresh-button').addEventListener('click', () => askForGraph('refresh'));
document.getElementById('export-button').addEventListener('click', () => cy && exportGraph());
document.getElementById('import-button').addEventListener('click', () => {
    vscode.postMessage({ type: 'import' });
});
for (const side of ['left', 'right']) {
    document
        .getElementById(`${side}-toggle`)
        .addEventListener('click', () => setCollapsed(side, !isCollapsed(side)));
}
document.getElementById('zoom-in').addEventListener('click', () => cy && zoomBy(1.25));
document.getElementById('zoom-out').addEventListener('click', () => cy && zoomBy(1 / 1.25));
