# The Nodes in use are passed; the Datasets in use are one holder

The core reaches two kinds of state as it reads a config file: the **Nodes** that the files define (with their **Lambda Mechanics**) and the **Datasets** in use. Every reader that needs Nodes takes them as an argument, typed `NodesInUse`, which the one `NodeStore` implements; no module global holds the store. The Datasets in use sit in one module-level holder, which a load builds new and swaps whole; readers take what they need from it. The settings, the logger and the colour inserter stay ports that `activate` fills in (`setSettings`, `setLogger`, `setColorInserter`), each with a VS Code adapter and a test one. We split it this way because the two kinds of state change differently. The Nodes change at every edit, and a read must see the document's own new Lambda Mechanics before the store holds them: through a global, that took a swap of the store's state around each read, which held only while the global pointed at that very store, and four fixes in a row landed there. The Datasets change only when a load runs, are swapped whole, and are read in about 20 files, with no second adapter: passing them would thread one more argument through every reader for nothing that varies.

Decided on 2026-12-19. Spec: `.scratch/deepening-2026-12-19/spec.md`. It keeps `.scratch/shared-core/spec.md`'s "single objects stay": one store and one set of Datasets per process.

## Considered Options

- **One holder for the Nodes too**, as the store was reached before: rejected. A read inside the store needs a view that differs from the store (the document's Lambda Mechanics in place of its old ones), and a holder lets a test read whichever store an earlier suite left there.
- **The Datasets passed too**, or one context object (Datasets, Nodes, settings, logger) passed to every reader: rejected. It costs an argument on every function that reads a Dataset, and nothing varies across that seam: tests put a set of their own in use with one call.
- **The Datasets as separate module globals**, one per part, as before: rejected. Their order of build lived in a comment, one global copied another, and tests rebuilt the order themselves.

## Consequences

- A future front end that checks several packs with different Datasets still reloads between them, as before.
- Readers name `NodesInUse`, never `NodeStore`, so a test can give a read any Nodes it wants.
- The Datasets in use are known only once a set is put in use (ADR 0005): a test calls the one helper that puts its own set, or the shipped one, in use.
