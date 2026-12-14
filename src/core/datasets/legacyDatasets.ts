// The only code that knows what the old shape of the Datasets, which Custom datasets can have, writes
// otherwise than the Dataset shape: the type of an Attribute by its Java class, and an Enum as text.
// The comments of Metaskills write an Enum as that text too (`readEnumText`).

import { Attribute, TypeWord } from './types/Attribute';
import { EnumDatasetValue, EnumValues } from './types/Enum';
import { Mechanic } from './types/Mechanic';

/**
 * The name of the Enum that a file of the old format holds, from its path or its link: that of the
 * file, in lower case, without `.json`.
 */
export function datasetName(path: string): string {
    return path
        .split('/')
        .pop()!
        .replace(/\.json$/, '')
        .toLowerCase();
}

interface LegacyAttribute {
    name: string[];
    /** The Java class. */
    type?: string | null;
    /** An Enum's name, or the values themselves (`A,B`). */
    enum?: string;
    list?: boolean;
    description: string | null;
    link?: string;
    default_value: string | null;
    inheritable?: boolean;
}

/**
 * The Java classes that say clearly what a value is, the same as in MythicChecker: the type of an
 * old-shape Attribute, which has only its class. The new shape writes the type itself.
 */
const classesOfTypes: Partial<Record<TypeWord, string[]>> = {
    boolean: ['Boolean', 'PlaceholderBoolean'],
    string: ['String', 'PlaceholderString', 'VariableScopedName'],
    integer: ['Integer', 'Long', 'PlaceholderInteger', 'PlaceholderLong'],
    float: ['Float', 'Double', 'PlaceholderFloat', 'PlaceholderDouble'],
    vector: ['PlaceholderVector'],
    list: ['StringList', 'LocationList'],
};
const typeOfClass = new Map(
    Object.entries(classesOfTypes).flatMap(([type, classes]) =>
        classes.map((name) => [name, type as TypeWord])
    )
);

type WithLegacyAttributes<T> = Omit<T, 'attributes'> & { attributes?: LegacyAttribute[] };

export type LegacyMechanic = WithLegacyAttributes<Mechanic>;
export type LegacyEnum = Record<string, WithLegacyAttributes<EnumDatasetValue>>;

export function readLegacyMechanics(mechanics: LegacyMechanic[]): Mechanic[] {
    return mechanics.map((mechanic) => ({
        ...mechanic,
        attributes: (mechanic.attributes ?? []).map(readLegacyAttribute),
    }));
}

export function readLegacyEnum(values: LegacyEnum): EnumValues {
    return Object.fromEntries(
        Object.entries(values).map(([key, value]) => {
            if (!value?.attributes) {
                return [key, value as EnumDatasetValue];
            }
            return [key, { ...value, attributes: value.attributes.map(readLegacyAttribute) }];
        })
    );
}

/**
 * A Mechanic, or a value of an Enum, of the old format, whose Attributes can write a word in place
 * of the Object type of their lines, as `conditions`, in a file with a `version` too.
 */
export function withLinesOfWords<T extends { attributes?: Attribute[] }>(named: T): T {
    return named.attributes
        ? { ...named, attributes: named.attributes.map(withLinesOfWord) }
        : named;
}

function readLegacyAttribute(legacy: LegacyAttribute): Attribute {
    const { type: codeType, enum: enumText, list, ...rest } = legacy;
    return {
        ...rest,
        ...readType(codeType, enumText, list),
        ...(codeType ? { codeType } : {}),
    };
}

function readType(
    codeType: string | null | undefined,
    enumText: string | undefined,
    list: boolean | undefined
): Pick<Attribute, 'type' | 'enum' | 'of' | 'lines' | 'values'> {
    const said = readEnumText(enumText ?? '');
    if (said.lines) {
        return said;
    }
    if (list) {
        return said.enum
            ? { type: 'list', of: said.enum }
            : { type: 'list', ...(said.values ? { values: said.values } : {}) };
    }
    if (said.type) {
        return said;
    }
    const type = typeOfClass.get(codeType ?? '');
    return type ? { type } : {};
}

/**
 * The Object type of the lines that a value holds, by the words that the old Datasets and the
 * comments of Metaskills write in place of an Enum's name.
 */
const LINES_BY_WORD = new Map([
    ['conditions', 'condition'],
    ['auracomponents', 'auracomponent'],
]);

/** An Attribute whose Enum is a word for lines, as the list of those lines; any other as it is. */
function withLinesOfWord<T extends Pick<Attribute, 'type' | 'enum' | 'of' | 'lines'>>(
    attribute: T
): T {
    const { enum: named, of, ...rest } = attribute;
    const lines = LINES_BY_WORD.get((named ?? of ?? '').toLowerCase());
    return lines ? ({ ...rest, type: 'list', lines } as T) : attribute;
}

/**
 * Reads an Enum written as text: its name, or the values with commas between them, or a word for
 * lines, such as `conditions`. The old Datasets and the comments of Metaskills write it so.
 */
export function readEnumText(text: string): Pick<Attribute, 'type' | 'enum' | 'lines' | 'values'> {
    if (!text) {
        return {};
    }
    if (text.includes(',')) {
        return { type: 'enum', values: [...new Set(text.split(','))] };
    }
    return withLinesOfWord({ type: 'enum', enum: text.toLowerCase() });
}
