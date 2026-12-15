// The types are generated from `json-schemas/datasets-v4.shape.json`, the Dataset shape: see
// `generated.ts`.
import type { EnumDatasetValue } from './generated';

export type { ComposedEnumPart, Enum, EnumDatasetValue, NodesPart, NodesWhere } from './generated';

/** The values of an Enum in one Minecraft version, by their keys. */
export type EnumValues = Record<string, EnumDatasetValue>;
