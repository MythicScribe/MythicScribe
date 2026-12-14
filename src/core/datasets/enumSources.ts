import type { Enum, EnumDatasetValue, EnumValues } from './types/Enum';

/**
 * The values that an Enum lists for a Minecraft version, by their keys: a value with no `versions`
 * is in every one, and one with several variants is the variant of the version. Without a version,
 * only those that every one has.
 */
export function valuesInVersion(
    values: Enum['values'],
    minecraftVersion: string | undefined
): EnumValues {
    const isIn = ({ versions }: EnumDatasetValue) =>
        !versions || (minecraftVersion !== undefined && versions.includes(minecraftVersion));
    const found: EnumValues = {};
    for (const [key, value] of Object.entries(values ?? {})) {
        const about = Array.isArray(value) ? value.find(isIn) : value;
        if (about && isIn(about)) {
            found[key] = about;
        }
    }
    return found;
}

/**
 * The Enums that the code builds, as they are format: the Datasets compose the others (see
 * `composedEnums.ts`).
 */
export enum formatEnums {
    Color = 'color',
    RGBColor = 'rgbcolor',
    Boolean = 'boolean',
}
