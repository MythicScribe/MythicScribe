import { type DatasetHost } from '../../src/core/datasets/datasetHost';
import { nodeDatasetHost as nodeHost } from '../../scripts/core/nodeHost';
import { checkoutRoot } from './shippedDatasets';

/**
 * A Dataset host in Test mode, as the VS Code test run's: the Bundled copy of this checkout, and
 * the Downloaded copy in `storage`, a folder on disk.
 */
export function nodeDatasetHost(storage: string): DatasetHost {
    return nodeHost({ bundledFolder: checkoutRoot(), storage, testMode: true });
}
