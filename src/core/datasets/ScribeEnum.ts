import { getLogger, logRejection } from '../log';
import { type NodesInUse, noNodesInUse } from '../mythicnodes/nodesInUse';
import type { Schema } from '../objectInfos';
import { formatEnums } from './enumSources';
import { Attribute } from './types/Attribute';
import { EnumDatasetValue, EnumValues } from './types/Enum';
import type { Icon } from './types/generated';

/**
 * Writes a colour where the cursor is and opens the colour picker. The core has no editor: the
 * extension gives it at activation, and until it does a colour Enum writes nothing.
 */
type ColorInserter = (color: string) => Promise<void>;

let insertColor: ColorInserter = () => Promise.resolve();

/** Makes the colour Enums write their colour with `inserter`: the extension calls it at activation. */
export function setColorInserter(inserter: ColorInserter): void {
    insertColor = inserter;
}

/** The Attributes that these values add to a Mechanic: the last of those with the same names. */
export function attributesOfValues(values: Iterable<EnumDatasetValue>): Attribute[] {
    const byNames = new Map<string, Attribute>();
    for (const { attributes } of values) {
        for (const attribute of attributes ?? []) {
            byNames.set(attribute.name.join(','), attribute);
        }
    }
    return [...byNames.values()];
}

export abstract class AbstractScribeEnum {
    readonly identifier: string;
    protected dataset: Map<string, EnumDatasetValue> = new Map<string, EnumDatasetValue>();
    protected commalist: string = '';
    protected addedAttributes: Attribute[] = [];

    constructor(identifier: string) {
        this.identifier = identifier;
    }

    updateCommaList(): void {
        this.commalist = Array.from(this.dataset.keys()).join(',');
    }
    getCommaList(): string {
        return this.commalist;
    }
    /**
     * Its values now, with the Nodes in use, which a Composed Enum gathers some of them from.
     * Asking an Enum that opens the colour picker for them opens it, unless `opensColourPicker` is
     * false: then it gives none.
     */
    getDataset(_nodes: NodesInUse, _opensColourPicker = true): Map<string, EnumDatasetValue> {
        return this.dataset;
    }
    /**
     * Whether it holds the value now, with the Nodes in use: an Enum whose values change, such as a
     * Composed one, too.
     */
    has(key: string, nodes: NodesInUse, caseInsensitive = false): boolean {
        const dataset = this.getDataset(nodes);
        return (
            dataset.has(key) ||
            (caseInsensitive &&
                Array.from(dataset.keys()).some((k) => k.toLowerCase() === key.toLowerCase()))
        );
    }
    getAttributes(): Attribute[] {
        return this.addedAttributes;
    }
    setDataset(data: EnumValues): void {
        this.dataset = new Map(Object.entries(data));
        for (const value of [...this.dataset.values()]) {
            value.name?.forEach((name) => this.dataset.set(name, value));
        }
        this.finalizeDataset();
    }
    /**
     * Adds the values that another Enum of its name has, under all their names: each replaces the
     * one that this has at that name, be it the key of a value or another name of one.
     */
    expandDataset(data: Map<string, EnumDatasetValue>): void {
        getLogger().debug(`Expanding Enum ${this.identifier} with ${data.size} entries`);
        data.forEach((value, key) => {
            this.dataset.set(key, value);
        });
        this.finalizeDataset();
    }
    private finalizeDataset(): void {
        this.updateCommaList();
        this.addedAttributes = attributesOfValues(this.dataset.values());
        if (this.addedAttributes.length > 0) {
            getLogger().debug(
                `Enum ${this.identifier} added ${this.addedAttributes.length} attributes`
            );
        }
        getLogger().debug(
            `Mapped Enum ${this.identifier.toLowerCase()}`,
            'with',
            this.dataset.size.toString(),
            'entries'
        );
    }
}

/** An Enum of a Dataset: its values are there when it is made. */
class DatasetScribeEnum extends AbstractScribeEnum {
    constructor(identifier: string, values: EnumValues) {
        super(identifier);
        this.setDataset(values);
    }
}

/**
 * An Enum of values listed where it is made: those that an Attribute lists itself, named by them
 * (`getListedValuesKey` in `attributeValues.ts`) in lower case, or the code's `boolean`.
 */
export class LambdaScribeEnum extends AbstractScribeEnum {
    constructor(key: string, values: string[]) {
        super(key);
        this.dataset = new Map(values.map((value) => [value, { description: '' }]));
        this.updateCommaList();
    }
}

/** An Enum that the code builds to a format, such as `color`: asking for its values runs it. */
export class FormatEnum extends AbstractScribeEnum {
    private callback: () => Map<string, EnumDatasetValue> | void;
    constructor({
        identifier,
        callback,
    }: {
        identifier: string;
        callback: () => Map<string, EnumDatasetValue> | void;
    }) {
        super(identifier);
        this.callback = callback;
    }
    override getDataset(
        _nodes: NodesInUse,
        opensColourPicker = true
    ): Map<string, EnumDatasetValue> {
        if (!opensColourPicker) {
            return new Map();
        }
        const ret = this.callback();
        if (ret) {
            return ret;
        }
        return new Map();
    }
}

/**
 * What the Composed Enums of a set of Datasets read of its other parts (`composedEnums.ts`): the set
 * gives it as it is built, as its Schemas, registries and File types come after its Enums.
 */
export interface ComposedEnumSources {
    /** The Schema of a name: an empty one when the set has none, or not yet. */
    schema(name: string): Schema;
    /**
     * The Mechanics of an Object type, the Lambda Mechanics in use included: none when no registry
     * is of it.
     */
    mechanicsOf(
        objectType: string,
        nodes: NodesInUse
    ): readonly { name: string[]; description: string | null }[];
    /** Whether a name is a kind of Node. */
    isNodeKind(name: string): boolean;
}

/** Of a set with no other part. */
const noSources: ComposedEnumSources = {
    schema: () => ({}),
    mechanicsOf: () => [],
    isNodeKind: () => false,
};

/** The Enums of a set of Datasets, by their names in lower case. */
export class ScribeEnumHandlerImpl {
    enums = new Map<string, AbstractScribeEnum>();
    /** The `icon` of each Enum that has one, by its name in lower case. */
    private readonly icons = new Map<string, Icon>();
    /** {@link iconsByName}, until an `icon` is set. */
    private sortedIcons: readonly [string, Icon][] | undefined;

    constructor(readonly sources: ComposedEnumSources = noSources) {}

    getEnum(identifier: string): AbstractScribeEnum | undefined {
        return this.enums.get(identifier.toLowerCase());
    }

    getEnumList(): string[] {
        return Array.from(this.enums.keys());
    }

    /** Gives an Enum its `icon`, in place of one that a Dataset before gave it. */
    setIcon(identifier: string, icon: Icon): void {
        this.icons.set(identifier.toLowerCase(), icon);
        this.sortedIcons = undefined;
    }

    /**
     * Each Enum that has an `icon`, with it, by its name in lower case, in the order of the names:
     * sorted once, as the graph asks it of each Node.
     */
    iconsByName(): readonly [string, Icon][] {
        this.sortedIcons ??= [...this.icons].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return this.sortedIcons;
    }

    /**
     * Adds the Enum of a Dataset. When an Enum of that name is there, the values are added to
     * it, and a value it has is replaced. It throws, and changes nothing, when the values cannot
     * be read.
     */
    addEnum(identifier: string, values: EnumValues): void {
        const enumObject = new DatasetScribeEnum(identifier, values);
        const existing = this.enums.get(identifier.toLowerCase());
        if (existing) {
            getLogger().debug(`Enum ${identifier} already exists, adding new values to it instead`);
            // An Enum of a Dataset holds no Node.
            existing.expandDataset(enumObject.getDataset(noNodesInUse));
            return;
        }
        this.enums.set(identifier.toLowerCase(), enumObject);
        getLogger().debug(`Registered Enum ${identifier}`);
    }

    private addLambdaEnum(key: string, values: string[]) {
        const maybeEnum = this.enums.get(key.toLowerCase());
        if (maybeEnum) {
            getLogger().debug(`Lambda Enum ${key} already exists`);
            return maybeEnum;
        }
        const enumObject = new LambdaScribeEnum(key.toLowerCase(), values);
        this.enums.set(key.toLowerCase(), enumObject);
        getLogger().debug(`Registered Lambda Enum ${key}`);
        return enumObject;
    }

    addFormatEnum(key: string, func: () => void) {
        const maybeEnum = this.enums.get(key.toLowerCase());
        if (maybeEnum) {
            getLogger().debug(`Format Enum ${key} already exists`);
            return maybeEnum;
        }
        const enumObject = new FormatEnum({ identifier: key.toLowerCase(), callback: func });
        this.enums.set(key.toLowerCase(), enumObject);
        getLogger().debug(`Registered Format Enum ${key}`);
        return enumObject;
    }

    initializeFormatEnums(): void {
        this.addLambdaEnum(formatEnums.Boolean, ['true', 'false']);
        // Asking for their values opens the colour picker; they have none to give.
        this.addFormatEnum(formatEnums.Color, () => {
            logRejection(insertColor('#000000'), 'Error while inserting a colour');
        });
        this.addFormatEnum(formatEnums.RGBColor, () => {
            logRejection(insertColor('255,255,255'), 'Error while inserting a colour');
        });
    }
}
