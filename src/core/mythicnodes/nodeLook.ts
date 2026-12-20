/**
 * How the Node graph draws a Node: its picture and its colour, read from the Datasets in use (a
 * File type's `icon`, an Enum's `icon`), and made readable in each of the graph's two looks. The
 * code keeps how an absent field is drawn: a neutral grey, and the first letter of the File type's
 * title in place of a picture. See ADR 0005.
 */

import { composedEnumHolds, nodeSourcesOf } from '../datasets/composedEnums';
import type { ScribeEnumHandlerImpl } from '../datasets/ScribeEnum';
import type { Icon } from '../datasets/types/generated';
import type { FileTypes, NodeKind } from '../fileType';
import type { NodeInUse, NodesInUse } from './nodesInUse';

/** The two looks of the Node graph: Scribe's ink on a dark theme, Parchment on a light one. */
export type GraphLook = 'ink' | 'parchment';

/**
 * The backgrounds of each look that a kind's colour is drawn on: its canvas and its panels. They
 * are the `--canvas` and `--panel-solid` of `src/webviews/nodegraph.css`, which a test holds equal.
 */
export const graphLooks: Record<GraphLook, readonly string[]> = {
    ink: ['#0c1320', '#101928'],
    parchment: ['#f2e6c8', '#fbf4e2'],
};

/** The contrast that a kind's colour has against each background of a look: that of small text. */
const READABLE = 4.5;

type Rgb = [number, number, number];

/** The red, green and blue of a `#RRGGBB` colour, from 0 to 1. */
function rgbOf(color: string): Rgb {
    return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255) as Rgb;
}

/** A colour as `#rrggbb`. */
function hexOf(rgb: Rgb): string {
    return `#${rgb
        .map((part) =>
            Math.round(Math.min(1, Math.max(0, part)) * 255)
                .toString(16)
                .padStart(2, '0')
        )
        .join('')}`;
}

/** The relative luminance of a colour, as WCAG 2 defines it. */
function luminanceOf(color: string): number {
    const [r, g, b] = rgbOf(color).map((part) =>
        part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of two `#RRGGBB` colours, from 1 to 21, as WCAG 2 defines it. */
export function contrastRatio(one: string, other: string): number {
    const [light, dark] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
}

/** A colour's hue, saturation and lightness, each from 0 to 1. */
function hslOf(color: string): Rgb {
    const [r, g, b] = rgbOf(color);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lightness = (max + min) / 2;
    const span = max - min;
    if (span === 0) {
        return [0, 0, lightness];
    }
    const saturation = span / (1 - Math.abs(2 * lightness - 1));
    const sector =
        max === r
            ? (g - b) / span + (g < b ? 6 : 0)
            : max === g
              ? (b - r) / span + 2
              : (r - g) / span + 4;
    return [sector / 6, saturation, lightness];
}

/** The colour of a hue, saturation and lightness. */
function fromHsl([hue, saturation, lightness]: Rgb): string {
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const part = (n: number) => {
        const k = (n + hue * 12) % 12;
        return lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return hexOf([part(0), part(8), part(4)]);
}

/** Whether a colour has the contrast of small text against each background. */
function isReadable(color: string, backgrounds: readonly string[]): boolean {
    return backgrounds.every((background) => contrastRatio(color, background) >= READABLE);
}

/**
 * A `#RRGGBB` colour made readable on the backgrounds of a look: unchanged when it is already,
 * else made lighter or darker, with its hue and saturation, by the least that gives it a contrast of
 * 4.5:1 against each.
 */
export function readableColor(color: string, backgrounds: readonly string[]): string {
    if (isReadable(color, backgrounds)) {
        return color;
    }
    const [hue, saturation, lightness] = hslOf(color);
    for (let step = 1; step <= 100; step++) {
        for (const shifted of [lightness + step / 100, lightness - step / 100]) {
            if (shifted < 0 || shifted > 1) {
                continue;
            }
            const made = fromHsl([hue, saturation, shifted]);
            if (isReadable(made, backgrounds)) {
                return made;
            }
        }
    }
    // No lightness gives it: the backgrounds are neither all light nor all dark.
    return color;
}

/** A `fill` or `stroke`, as an attribute or a CSS property, with its value. */
const PAINT =
    /(?<![\w-])(fill|stroke)(\s*=\s*)(["'])(.*?)\3|(?<![\w-])(fill|stroke)(\s*:\s*)([^;"'}<>]+)/g;

/** The text of a `data:image/svg+xml` URI, written plainly or in base64: none for another. */
function svgText(uri: string): string | undefined {
    const match = /^data:image\/svg\+xml(;[^,]*)?,(.*)$/s.exec(uri);
    if (!match) {
        return undefined;
    }
    try {
        return match[1]?.includes('base64')
            ? new TextDecoder().decode(
                  Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0))
              )
            : decodeURIComponent(match[2]);
    } catch {
        return undefined;
    }
}

/** An SVG's text as a `data:image/svg+xml` URI, which Cytoscape's `background-image` takes. */
function svgUri(svg: string): string {
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The value of an attribute among the attributes of an element, without its quotes. */
function attributeOf(attributes: string, name: string): string | undefined {
    return new RegExp(`(?<![\\w-])${name}\\s*=\\s*(["'])(.*?)\\1`).exec(attributes)?.[2];
}

/** A width or height that gives a picture a size of its own: a number, in pixels. */
const OWN_LENGTH = /^\s*\d+(?:\.\d+)?(?:px)?\s*$/;

/**
 * The attributes of a picture's root with a size of its own: its `width` and `height`, else those
 * of its `viewBox`. A canvas draws a picture with no size at a size of the browser's choosing, which
 * changes with the zoom, where Cytoscape would scale it to 58% of the disc.
 */
function withOwnSize(attributes: string): string {
    const [width, height] = ['width', 'height'].map((name) => attributeOf(attributes, name));
    if (
        width !== undefined &&
        height !== undefined &&
        [width, height].every((length) => OWN_LENGTH.test(length))
    ) {
        return attributes;
    }
    const box = attributeOf(attributes, 'viewBox')
        ?.trim()
        .split(/[\s,]+/)
        .map(Number);
    if (box?.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) {
        return attributes;
    }
    const others = attributes.replace(/\s(?:width|height)\s*=\s*(["']).*?\1/g, '');
    return ` width="${box[2]}" height="${box[3]}"${others}`;
}

/**
 * A picture of the Datasets (an SVG as a `data:image/svg+xml` URI) drawn in one colour, whatever
 * colours it has of its own: each `fill` and `stroke` other than `none` is set to the colour, and
 * its root has the colour as its `fill` and `color`, and a size of its own (`withOwnSize`).
 * Undefined for a URI that is not an SVG's.
 */
export function colouredPicture(image: string, color: string): string | undefined {
    const svg = svgText(image);
    if (svg === undefined) {
        return undefined;
    }
    const painted = svg.replace(
        PAINT,
        (whole, name, equals, quote, value, cssName, colon, cssValue) => {
            if (name !== undefined) {
                return value.trim() === 'none' ? whole : `${name}${equals}${quote}${color}${quote}`;
            }
            return cssValue.trim() === 'none' ? whole : `${cssName}${colon}${color}`;
        }
    );
    return svgUri(
        painted.replace(/<svg\b([^>]*)>/, (_root, attributes: string) => {
            const missing = ['fill', 'color'].filter(
                (name) => !new RegExp(`(?<![\\w-])${name}\\s*=`).test(attributes)
            );
            return `<svg${missing.map((name) => ` ${name}="${color}"`).join('')}${withOwnSize(attributes)}>`;
        })
    );
}

/** A text with `&`, `<`, `>` and `"` written as XML entities. */
function escapedXml(text: string): string {
    return text.replace(
        /[&<>"]/g,
        (char) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[char]};`
    );
}

/** The picture of a kind with no `icon`: the first letter of its title, in the colour. */
export function initialPicture(title: string, color: string): string {
    const letter = [...title.trim()][0]?.toLocaleUpperCase() ?? '?';
    return svgUri(
        '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">' +
            '<text x="256" y="256" text-anchor="middle" dominant-baseline="central" ' +
            `font-family="sans-serif" font-size="340" font-weight="600" fill="${color}">` +
            `${escapedXml(letter)}</text></svg>`
    );
}

/** The colour of a kind whose File type has no `icon.color`. */
const NEUTRAL_GREY = '#9a9a9a';

/** How a Node is drawn in one look: its picture, and the colour of its ring and of its kind's text. */
interface DrawnLook {
    /** An SVG as a `data:image/svg+xml` URI, in `color`. */
    image: string;
    /** `#rrggbb`, with 4.5:1 against the look's canvas and panels. */
    color: string;
}

/**
 * The looks of the Nodes of a set of Datasets, by their key ({@link lookKeyOf}): each kind's, under
 * the kind, and, under `<kind>/<Enum>`, that of a Node of the kind that an Enum with an `icon` holds.
 */
export type NodeLooks = Record<string, Record<GraphLook, DrawnLook>>;

/** The parts of a set of Datasets that say how a Node is drawn. */
interface LookDatasets {
    readonly fileTypes: FileTypes;
    readonly enums: ScribeEnumHandlerImpl;
}

/** A picture and its colour, drawn in each look. */
function inEachLook(
    color: string,
    picture: (color: string) => string
): Record<GraphLook, DrawnLook> {
    const drawn = (look: GraphLook): DrawnLook => {
        const readable = readableColor(color, graphLooks[look]);
        return { image: picture(readable), color: readable };
    };
    return { ink: drawn('ink'), parchment: drawn('parchment') };
}

/** The key of the look of a kind's Nodes that an Enum with an `icon` holds. */
function enumLookKey(kind: NodeKind, enumName: string): string {
    return `${kind}/${enumName}`;
}

/**
 * The key of a Node's look among the {@link NodeLooks}: `<kind>/<Enum>` for the first Enum, by its
 * name, that has an `icon` and holds the Node (`composedEnumHolds`), else its kind. Only the Enums
 * that have an `icon` are asked.
 */
export function lookKeyOf(node: NodeInUse, { enums }: LookDatasets, nodes: NodesInUse): string {
    const holding = enums
        .iconsByName()
        .find(([name]) => composedEnumHolds(enums, name, node, nodes));
    return holding ? enumLookKey(node.type, holding[0]) : node.type;
}

/**
 * The looks of each kind of Node of the Datasets, and of each Enum with an `icon` with each kind it
 * can hold. A kind's picture and colour are its File type's `icon`; with none, the first letter of
 * its title, and with no `color`, a neutral grey. An Enum's picture takes the place of the kind's,
 * and its `color`, if it has one, the place of the kind's colour.
 */
export function nodeLooks({ fileTypes, enums }: LookDatasets): NodeLooks {
    const looks: NodeLooks = {};
    const kindColor = (kind: NodeKind) => fileTypes.iconOf(kind)?.color ?? NEUTRAL_GREY;
    const pictureOf =
        (icon: Icon | undefined, otherwise: (color: string) => string) => (color: string) =>
            (icon && colouredPicture(icon.image, color)) ?? otherwise(color);
    const kindPicture = (kind: NodeKind) =>
        pictureOf(fileTypes.iconOf(kind), (color) =>
            initialPicture(fileTypes.titleOf(kind), color)
        );
    for (const kind of fileTypes.nodeKinds()) {
        looks[kind] = inEachLook(kindColor(kind), kindPicture(kind));
    }
    for (const [name, icon] of enums.iconsByName()) {
        for (const { kind } of nodeSourcesOf(enums, name)) {
            if (fileTypes.isNodeKind(kind)) {
                looks[enumLookKey(kind, name)] = inEachLook(
                    icon.color ?? kindColor(kind),
                    pictureOf(icon, kindPicture(kind))
                );
            }
        }
    }
    return looks;
}
