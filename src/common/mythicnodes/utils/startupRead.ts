/**
 * Whether the files of the workspace are still to be read for the first time: the scan at start-up
 * comes after the Datasets, and the command that opens the Node graph can come before both, as it
 * starts the extension.
 */
let isOver = false;
const listeners = new Set<() => void>();

/** Whether the scan at start-up is still to end. */
export function isReadingFiles(): boolean {
    return !isOver;
}

/** Calls `listener` once the scan at start-up is over. It gives what stops it. */
export function onDidReadFiles(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The scan at start-up is over, also when it failed. */
export function filesRead(): void {
    isOver = true;
    listeners.forEach((listener) => listener());
}
