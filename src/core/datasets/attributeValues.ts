import { getLogger } from '../log';
import { Attribute, Range } from './types/Attribute';

/** A range with more values than this is not written out. */
const MAX_VALUES = 20000;

/** Whether an Attribute is a boolean: its type says so, whatever its Java class. */
export function isBoolean(attribute: Attribute): boolean {
    return attribute.type === 'boolean';
}

/** The values that an Attribute or an option lists itself, with each range written out. */
export function getListedValues(attribute: Pick<Attribute, 'type' | 'values'>): string[] {
    const isVector = attribute.type === 'vector';
    return (attribute.values ?? []).flatMap((value) =>
        typeof value === 'string' ? [value] : writeRangeOut(value, isVector)
    );
}

/** Names the list of values. It has a comma, so it is never the name of an Enum. */
export function getListedValuesKey(attribute: Attribute): string {
    const values = attribute.values ?? [];
    if (values.some((value) => typeof value !== 'string' || value.includes(','))) {
        return `${attribute.type},${JSON.stringify(values)}`;
    }
    return (values.length > 1 ? values : [...values, ...values]).join(',');
}

function writeRangeOut(range: Range, isVector: boolean): string[] {
    // The small number makes up for the rounding of decimal steps.
    const count = Math.floor((range.to - range.from) / range.step + 1e-9) + 1;
    const total = isVector ? count ** 3 : count;
    if (!(range.step > 0 && count > 0 && total <= MAX_VALUES)) {
        getLogger().warn(`Ignored a range of values: ${JSON.stringify(range)}`);
        return [];
    }
    const numbers = Array.from({ length: count }, (_, index) => {
        // Rounding can leave a very small number where 0 should be.
        const sum = range.from + index * range.step;
        const number = Math.abs(sum) < range.step * 1e-6 ? 0 : sum;
        return range.decimals === undefined
            ? String(Number(number.toPrecision(12)))
            : number.toFixed(range.decimals);
    });
    if (!isVector) {
        return numbers;
    }
    return numbers.flatMap((x) => numbers.flatMap((y) => numbers.map((z) => `${x},${y},${z}`)));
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
export function withLinesOfWord<T extends Pick<Attribute, 'type' | 'enum' | 'of' | 'lines'>>(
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
