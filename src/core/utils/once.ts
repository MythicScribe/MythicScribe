/** A read that runs the first time it is asked for, and gives the same thing after. */
export function once<T>(read: () => T): () => T {
    let result: { value: T } | undefined;
    return () => (result ??= { value: read() }).value;
}
