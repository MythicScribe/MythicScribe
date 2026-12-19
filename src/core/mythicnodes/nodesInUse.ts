/**
 * What a reader is given of the Nodes that the files define: the document store, or the view of it
 * that a read of one document sees (ADR 0007). Its own module, which imports nothing that reads, so
 * that the readers can name it without a cycle through the store.
 */
import type { Mechanic } from '@core/datasets/types/Mechanic';

/** The Nodes in use, read only: `NodeStore` implements it. Readers name it, never the store. */
export interface NodesInUse {
    /** The definition of the Lambda Mechanic of a name, such as `skill:Foo`, in any case. */
    lambdaMechanic(name: string): Mechanic | undefined;
    /** The definition of each Lambda Mechanic. */
    lambdaMechanics(): Mechanic[];
}
