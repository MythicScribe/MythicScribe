import { type ExternalTool } from './types/generated';

/** The External tools in use: those of the built-in Datasets, with the Custom datasets' merged in. */
let inUse: ExternalTool[] = [];

/**
 * Puts the External tools in use: the built-in ones, then those of the Custom datasets, in their
 * order (ADR 0004). A tool of the name of one before it takes its place in the list, whole, with
 * its Tool hooks.
 */
export function setExternalTools(builtIn: ExternalTool[], custom: ExternalTool[] = []): void {
    const byName = new Map<string, ExternalTool>();
    for (const tool of [...builtIn, ...custom]) {
        byName.set(tool.name, tool);
    }
    inUse = [...byName.values()];
}

/** The External tools in use, each with its Tool hooks, in the order of the list. */
export function getExternalTools(): readonly ExternalTool[] {
    return inUse;
}

/** A file to write a tool's icon to: its name, which the icon gives, and its bytes. */
export interface ExternalToolIconFile {
    name: string;
    bytes: Uint8Array;
}

/** The 8 bytes that every PNG starts with. */
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/**
 * The file of a tool's icon, a `data:` URI of a PNG or an SVG, in base64 or escaped as a URL. Its
 * name is the same for the same icon. None for an icon that does not decode to a PNG or an SVG.
 */
export function externalToolIconFile(icon: string): ExternalToolIconFile | undefined {
    const parts = /^data:image\/(png|svg\+xml)((?:;[^;,]*)*?)(;base64)?,(.*)$/is.exec(icon);
    if (!parts) {
        return undefined;
    }
    const [, type, , base64, data] = parts;
    let bytes: Uint8Array;
    try {
        bytes = base64
            ? Uint8Array.from(atob(data), (character) => character.charCodeAt(0))
            : new TextEncoder().encode(decodeURIComponent(data));
    } catch {
        return undefined;
    }
    const png = type.toLowerCase() === 'png';
    const isIcon = png
        ? PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
        : new TextDecoder().decode(bytes).includes('<svg');
    return isIcon ? { name: `${hashOf(icon)}.${png ? 'png' : 'svg'}`, bytes } : undefined;
}

/** A hash of a text, in base 36: cyrb53, of 53 bits. */
function hashOf(text: string): string {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
