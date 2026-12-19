import { type DatasetOfCustom, datasetsOfCustomFile } from '../../src/core/datasets/customDatasets';
import {
    builtInFileOf,
    type DatasetFiles,
    type LoadReport,
    reportOf,
} from '../../src/core/datasets/datasetFiles';
import { putInUse } from '../../src/core/datasets/datasetsInUse';
import {
    type BuiltInDatasets,
    builtInDatasets,
    type Datasets,
} from '../../src/core/datasets/publishedDatasets';
import type { EnumValues } from '../../src/core/datasets/types/Enum';
import type { Mechanic } from '../../src/core/datasets/types/Mechanic';
import { readShippedFile, shippedComposedEnums } from './shippedDatasets';
import { customDatasetFile, withDatasets } from './testDatasets';

/** What a set of Datasets is made of, besides a test's own Datasets. */
export interface DatasetsToUse {
    /**
     * The sections of the shipped Datasets that the set starts from, or `all` of them: none when
     * not given, so that it holds the test's own Datasets alone.
     */
    shipped?: readonly (keyof BuiltInDatasets)[] | 'all';
    /**
     * Custom datasets, each the Datasets of a file of the Dataset shape, read as the loader reads
     * one, after the built-in Datasets, in their order. The log names the first `custom-1.json`.
     */
    custom?: Datasets[];
    /** Custom datasets that the loader has read, of any shape, after those of `custom`. */
    read?: DatasetOfCustom[];
}

/**
 * The one way the tests put a set of Datasets in use, as the loader puts one (`putInUse`): the
 * sections of the shipped Datasets that `shipped` names, read once per process, with these Datasets
 * in place of those of their kind and name, then the Custom datasets. With nothing given, an empty
 * set. It replaces the whole set in use: nothing of the one before stays. It gives the report of
 * the load, as the loader does (`reportOf`).
 */
export function useDatasets(
    datasets: Datasets = {},
    { shipped = [], custom = [], read = [] }: DatasetsToUse = {}
): LoadReport {
    const file = shipped.length > 0 ? readShippedFile() : undefined;
    const from =
        shipped === 'all'
            ? file!.datasets
            : builtInDatasets(
                  Object.fromEntries(shipped.map((section) => [section, file!.datasets[section]]))
              );
    const files: DatasetFiles = {
        builtIn: builtInFileOf(withDatasets(from, datasets), file?.build),
        custom: [
            ...custom.flatMap((each, index) =>
                datasetsOfCustomFile(`custom-${index + 1}.json`, customDatasetFile(each))
            ),
            ...read,
        ],
    };
    putInUse(files);
    return reportOf(files);
}

/**
 * Puts in use these Datasets with the shipped File types, Object types and Composed Enums: a name
 * is a kind of Node, an Object type, and an Enum draws from Nodes, only while the Datasets in use
 * say so. An Enum of these Datasets takes the place of the shipped one of its name.
 */
export function useNodeDatasets(datasets: Datasets = {}): void {
    useDatasets(
        { ...datasets, enums: { ...shippedComposedEnums(), ...datasets.enums } },
        { shipped: ['fileTypes', 'objectTypes'] }
    );
}

/** An Enum that lists these values, and draws from nothing else. */
export function listing(...values: string[]): { values: EnumValues } {
    return { values: Object.fromEntries(values.map((value) => [value, {}])) };
}

/** Mechanics by their Plugin, as a section `objects` holds those of an Object type, in their order. */
export function byPlugin(mechanics: Mechanic[]): Record<string, Mechanic[]> {
    const plugins: Record<string, Mechanic[]> = {};
    for (const mechanic of mechanics) {
        (plugins[mechanic.plugin] ??= []).push(mechanic);
    }
    return plugins;
}
