/**
 * The left panel's kind toggles and counts, and the right panel of the selected Node. Each is
 * written anew from the elements that Cytoscape holds, with `textContent` for every name. A kind's
 * colour is that of the theme's look, which the extension made readable on the panels (4.5:1), so
 * it also writes the kind's name in the toggles and the badge.
 */

const SVG = 'http://www.w3.org/2000/svg';

/** How the right panel says what a Node does under the mouse. */
const MOUSE_HINT =
    'Click a Node to select it · right-click for more · double-click to open its file';

/** An element, its attributes, listeners (`on<event>`) and children. */
function htmlElement(tag, props, ...children) {
    const element = document.createElement(tag);
    Object.entries(props ?? {}).forEach(([key, value]) => {
        if (value === undefined || value === null || value === false) {
            return;
        }
        if (key === 'class') {
            element.className = value;
        } else if (key === 'style') {
            Object.assign(element.style, value);
        } else if (key.startsWith('on')) {
            element.addEventListener(key.slice(2), value);
        } else {
            element.setAttribute(key, value === true ? '' : String(value));
        }
    });
    element.append(...children.flat().filter((child) => child !== undefined && child !== null));
    return element;
}

/** A line icon, drawn in the colour of its text. */
function icon(path, size) {
    const svg = document.createElementNS(SVG, 'svg');
    Object.entries({
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
        focusable: 'false',
    }).forEach(([key, value]) => svg.setAttribute(key, String(value)));
    const line = document.createElementNS(SVG, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
}

const icons = {
    shown: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    hidden: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.8 9.8 0 0 0 5.4-1.6',
    file: 'M14 3H6v18h12V7zM14 3v4h4',
    goTo: 'M5 12h14M13 6l6 6-6 6',
    discover: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
};

/** A dot of a kind's colour. */
function swatch(color) {
    return htmlElement('span', {
        class: 'swatch',
        style: { backgroundColor: color },
        'aria-hidden': 'true',
    });
}

/** `1 Node`, `2 Nodes`. */
function counted(count, one, many) {
    return `${count} ${count === 1 ? one : many}`;
}

/**
 * The kind toggles: each kind that has Nodes in the graph, with its count, and each hidden kind,
 * so that it can be shown again. The focus stays on the toggle it was on. With none, `reading` says
 * that the files are still being read.
 */
export function renderKinds(container, { kinds, hidden, counts, reading, onToggle }) {
    const focused = container.contains(document.activeElement)
        ? document.activeElement.dataset.kind
        : undefined;
    const listed = kinds.filter(({ kind }) => (counts.get(kind) ?? 0) > 0 || hidden.includes(kind));
    const toggles = listed.map(({ kind, title, color }) => {
        const shown = !hidden.includes(kind);
        const count = counts.get(kind) ?? 0;
        return htmlElement(
            'button',
            {
                type: 'button',
                class: 'row kind',
                'data-kind': kind,
                'aria-pressed': String(shown),
                title: shown ? `Hide ${title}` : `Show ${title}`,
                onclick: () => onToggle(kind),
            },
            swatch(color),
            htmlElement('span', { class: 'name', style: { color } }, title),
            shown ? htmlElement('span', { class: 'count mono' }, String(count)) : undefined,
            icon(shown ? icons.shown : icons.hidden, 15)
        );
    });
    container.replaceChildren(
        ...(toggles.length > 0
            ? toggles
            : [
                  htmlElement(
                      'p',
                      { class: 'quiet' },
                      reading ? 'Reading the files of the workspace…' : 'No Nodes in this scope'
                  ),
              ])
    );
    if (focused) {
        container.querySelector(`[data-kind="${CSS.escape(focused)}"]`)?.focus();
    }
}

/**
 * Sets the switches of the View section to the settings. Those that draw Families can change nothing
 * while the Families are not grouped.
 */
export function renderView(container, view) {
    container.querySelectorAll('[data-setting]').forEach((input) => {
        input.checked = view[input.dataset.setting] === true;
        input.disabled = input.dataset.needs !== undefined && !view[input.dataset.needs];
    });
}

/** The counts of Nodes and connections. */
export function renderCounts(element, cy) {
    element.textContent = `${counted(cy.nodes().length, 'Node', 'Nodes')} · ${counted(
        cy.edges().length,
        'connection',
        'connections'
    )}`;
}

/** Where a Node is defined, as the right panel writes it. */
function placeOf(data) {
    if (data.bucket === 'undefined') {
        return 'Not defined in any file';
    }
    const place = data.file ? `${data.file}:${data.line}` : '';
    return data.bucket === 'linked' ? `${place} · outside the scope` : place;
}

/** The Nodes of a collection, each once, by name. */
function byName(nodes) {
    return nodes
        .unique()
        .sort((a, b) => a.data('label').localeCompare(b.data('label')))
        .toArray();
}

/**
 * The right panel: with nothing selected, a line saying to select a Node; else the Node's kind,
 * name and file, Go to Definition, Discover, and its Template, Uses and Used by lists, each entry
 * of which selects its Node.
 */
export function renderDetails(container, node, { kindOf, onSelect, onGoTo, onDiscover }) {
    if (!node) {
        container.replaceChildren(
            htmlElement('h2', { class: 'heading' }, 'No Node selected'),
            htmlElement(
                'p',
                { class: 'quiet', style: { padding: '0' } },
                'Select a Node to see its template, what it uses and what uses it. Search, then press Enter, to select one by keyboard.'
            ),
            htmlElement('p', { class: 'hint' }, MOUSE_HINT)
        );
        return;
    }
    const data = node.data();
    const kind = kindOf(data.registry);
    const nodeButton = (other) => {
        const otherKind = kindOf(other.data('registry'));
        return htmlElement(
            'button',
            {
                type: 'button',
                class: 'row',
                onclick: () => onSelect(other),
            },
            swatch(otherKind.color),
            htmlElement('span', { class: 'name' }, other.data('label')),
            htmlElement('span', { class: 'kind-name' }, otherKind.title)
        );
    };
    const group = (title, nodes) =>
        htmlElement(
            'section',
            { class: 'group' },
            htmlElement(
                'h2',
                { class: 'heading' },
                `${title} `,
                htmlElement('span', { class: 'mono' }, String(nodes.length))
            ),
            nodes.length > 0
                ? nodes.map(nodeButton)
                : htmlElement('p', { class: 'quiet', style: { margin: '0' } }, 'None')
        );
    const outgoing = node.outgoers('edge');
    container.replaceChildren(
        htmlElement(
            'div',
            { class: 'identity' },
            htmlElement(
                'span',
                { class: 'badge', style: { color: kind.color } },
                swatch(kind.color),
                kind.title
            ),
            htmlElement('h1', { class: 'display', tabindex: '-1' }, data.label),
            htmlElement('div', { class: 'file mono' }, icon(icons.file, 13), placeOf(data))
        ),
        htmlElement(
            'div',
            { class: 'actions' },
            htmlElement(
                'button',
                {
                    type: 'button',
                    class: 'primary',
                    disabled: data.bucket === 'undefined',
                    onclick: () => onGoTo(node),
                },
                'Go to Definition',
                icon(icons.goTo, 15)
            ),
            htmlElement(
                'button',
                {
                    type: 'button',
                    class: 'secondary',
                    'aria-label': 'Discover its connections',
                    title: 'Discover its connections',
                    disabled: data.unknown !== true,
                    onclick: () => onDiscover(node),
                },
                icon(icons.discover, 17)
            )
        ),
        htmlElement('div', { class: 'separator', 'aria-hidden': 'true' }),
        group('Template', byName(outgoing.filter('[type = "inheritance"]').targets())),
        group('Uses', byName(outgoing.filter('[type = "association"]').targets())),
        group('Used by', byName(node.incomers('edge').sources())),
        htmlElement('p', { class: 'hint' }, MOUSE_HINT)
    );
}

/** Moves the focus to the right panel, so that Tab next reaches Go to Definition. */
export function focusDetails(container) {
    container.querySelector('h1')?.focus();
}
