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
