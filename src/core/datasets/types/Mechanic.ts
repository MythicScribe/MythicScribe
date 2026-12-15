// The types are generated from `json-schemas/datasets-v4.shape.json`, the Dataset shape: see
// `generated.ts`.
import type { Mechanic as MechanicOfDataset } from './generated';

/** A Mechanic with its Plugin, which a Dataset says in the key above it. */
export type Mechanic = MechanicOfDataset & { plugin: string };
