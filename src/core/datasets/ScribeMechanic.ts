import {
    type CompletionItem,
    CompletionItemKind,
    InsertTextFormat,
} from 'vscode-languageserver-types';
import {
    type AbstractScribeEnum,
    LambdaScribeEnum,
    type ScribeEnumHandlerImpl,
} from '@core/datasets/ScribeEnum';
import { type NodesInUse, noNodesInUse } from '@core/mythicnodes/nodesInUse';

import { getListedValues, getListedValuesKey, isBoolean } from './attributeValues';
import { formatEnums } from './enumSources';
import { getLogger } from '../log';
import { getSettings } from '../settings';
import { Mechanic } from './types/Mechanic';
import { Attribute } from './types/Attribute';
import type { EnumDatasetValue } from './types/Enum';
import type { ObjectTypeId, ObjectTypes } from './objectTypes';
import { retriggerCompletionsCommand } from '../completionCommands';

class MechanicContainer {
    values: MythicMechanic[] = [];
    nameMap: Map<string, MythicMechanic> = new Map();
    classMap: Map<string, MythicMechanic> = new Map();
    /** The Mechanic that each name offers, by the name in lower case, with the name as written. */
    offered: Map<string, { mechanic: MythicMechanic; name: string }> = new Map();
    /**
     * The completions of the offered names, made at the first request once the Mechanics are
     * added: whether a Mechanic gets braces depends on the Attributes it inherits, which a
     * registry loaded after it may hold.
     */
    completions: CompletionItem[] | undefined = undefined;

    clear() {
        this.values = [];
        this.nameMap.clear();
        this.classMap.clear();
        this.offered.clear();
        this.completions = undefined;
    }
}

/** The Object type that the Lambda Mechanics are of. */
const LAMBDA_OBJECT_TYPE = 'mechanic';

/** The Mechanic that a registry built from the definition of a Lambda Mechanic. */
interface LambdaBuilt {
    mechanic: MythicMechanic;
    /** The definitions of the Lambda Mechanics that it extends, as it was built: nearest first. */
    extended: readonly Mechanic[];
}

/**
 * The Mechanics of one Object type, by their names and their classes: those of the Datasets. The
 * Lambda Mechanics are of the Nodes in use, which a lookup that knows them is given
 * ({@link mechanicNamed}): the registry keeps only the Mechanics it built from their definitions.
 */
export class ScribeMechanicRegistry {
    /** Whether the metaskills' Lambda Mechanics are of the registry's Object type. */
    private readonly ofLambdaMechanics: boolean;

    private mechanics: MechanicContainer = new MechanicContainer();
    /** The Mechanics of Custom datasets: a name of theirs is shared with none. */
    private customMechanics: Set<MythicMechanic> = new Set();
    /**
     * The Mechanic that the registry built from the definition of each Lambda Mechanic: a new
     * registry builds its own, with the Enums of its set of Datasets.
     */
    private lambdaBuilt: WeakMap<Mechanic, LambdaBuilt> = new WeakMap();
    /** The mechanics that an Enum gives names to. */
    private enumNamed: Mechanic[] = [];
    /** What they are by each of those names, in lower case. */
    private byEnumName: Map<string, MythicMechanic> = new Map();
    /**
     * The Mechanics of disabled plugins, left out: their names are kept for the Check
     * `disabled-plugin-name` alone, and give no completion, hover or attribute.
     */
    private disabled: Mechanic[] = [];

    /** `registries`: those of its set of Datasets, which it is one of. */
    constructor(
        readonly objectType: ObjectTypeId,
        readonly registries: Registries
    ) {
        this.ofLambdaMechanics = objectType === LAMBDA_OBJECT_TYPE;
    }

    /**
     * The values of the Enum that gives a mechanic its names: one of the Datasets, which names no
     * Node.
     */
    private namesOf(mechanic: Mechanic): Map<string, EnumDatasetValue> {
        return (
            this.registries.enums.getEnum(mechanic.names ?? '')?.getDataset(noNodesInUse) ??
            new Map()
        );
    }

    /** The completions of the names of the Datasets' Mechanics, those that Enums give included. */
    get mechanicCompletions() {
        this.mechanics.completions ??= [...this.mechanics.offered.values()].map(
            ({ mechanic, name }) => mechanicCompletion(mechanic, name)
        );
        const completions = [...this.mechanics.completions];
        addMechanicCompletions(this.getMechanicsNamedByEnums(), completions);
        return completions;
    }

    /** The completions of every name: the Datasets', then those of the Lambda Mechanics in use. */
    completionsWith(nodes: NodesInUse): CompletionItem[] {
        const completions = this.mechanicCompletions;
        addMechanicCompletions(this.lambdaMechanics(nodes), completions);
        return completions;
    }

    get mechanicClasses(): string[] {
        return Array.from(this.mechanics.classMap.keys());
    }

    /**
     * Adds the Mechanics of a built-in Dataset, those of disabled Plugins left out but for their
     * names ({@link disabledPluginsOf}). A name that a built-in Mechanic of another plugin has
     * becomes a Shared name; any other name or class that the registry has already is theirs from
     * now on. It throws, and adds none, when one of them cannot be read.
     */
    addMechanic(...mechanic: Mechanic[]): void {
        this.add(mechanic, false);
    }

    /**
     * Adds the Mechanics of a Custom dataset, as {@link addMechanic} does, but a name that they
     * take is theirs alone, even a Shared name. One that extends a Mechanic of an Object type that
     * no Dataset has, as `nosuch:Foo`, extends nothing, and the log names it: which Object types
     * there are depends on the other Custom datasets, so its Dataset is still one to use.
     */
    addCustomMechanic(...mechanic: Mechanic[]): void {
        for (const { class: name, plugin, extends: parent } of mechanic) {
            if (parent && !this.registries.extendsKnownRegistry(parent)) {
                getLogger().warn(
                    `${name} of ${plugin} extends ${parent}, but no Object type is called ${extendsTarget(parent).objectType}: it inherits no attributes`,
                    { silent: true }
                );
            }
        }
        this.add(
            mechanic.map((each) => this.registries.withKnownParent(each)),
            true
        );
    }

    private add(mechanic: Mechanic[], custom: boolean): void {
        // Read here, so that a Mechanic without names or class throws before any is added, or
        // kept as one of a disabled plugin.
        const read = mechanic.map((m) => ({
            names: m.name.map((name) => ({ name, lowerName: name.toLowerCase() })),
            className: m.class.toLowerCase(),
            m,
        }));
        const enabled = read.filter(({ m }) => getSettings().isPluginEnabled(m.plugin));
        const added = enabled.map((each) => ({
            ...each,
            mythicMechanic: new MythicMechanic(each.m, this),
        }));
        this.disabled.push(...read.filter((each) => !enabled.includes(each)).map(({ m }) => m));
        for (const { mythicMechanic, names, className, m } of added) {
            this.mechanics.values.push(mythicMechanic);
            if (custom) {
                this.customMechanics.add(mythicMechanic);
            }
            if (m.names) {
                this.enumNamed.push(m);
            }
            for (const { name, lowerName } of names) {
                const meaning = custom
                    ? mythicMechanic
                    : this.sharedWith(this.mechanics.nameMap.get(lowerName), mythicMechanic, name);
                this.mechanics.nameMap.set(lowerName, meaning);
                this.offer(meaning, lowerName);
            }
            this.mechanics.classMap.set(className, mythicMechanic);
        }
        const uniquePlugins = Array.from(new Set(mechanic.map((m) => m.plugin))).sort((a, b) =>
            a.localeCompare(b)
        );
        getLogger().debug(
            `Added ${mechanic.length} of the Object type ${this.objectType}. The registering Plugins are: ${uniquePlugins.join(', ')}`
        );
    }

    /**
     * What a name means once a built-in Mechanic takes it from what it meant: the Mechanic, shared
     * with the built-in Mechanics of other plugins that had it. One of the same plugin, or of a
     * Custom dataset, gives the name up.
     */
    private sharedWith(
        held: MythicMechanic | undefined,
        mechanic: MythicMechanic,
        name: string
    ): MythicMechanic {
        if (!held || this.customMechanics.has(held)) {
            return mechanic;
        }
        const others = held.mechanics().filter(({ plugin }) => plugin !== mechanic.plugin);
        if (others.length === 0) {
            return mechanic;
        }
        const heldName = held.name.find((other) => other.toLowerCase() === name.toLowerCase());
        return new SharedMechanic(heldName ?? name, [...others, mechanic], this);
    }

    /** Offers the Mechanic by the name, in place of what was offered by it. */
    private offer(mechanic: MythicMechanic, lowerName: string): void {
        const name = mechanic.name.find((own) => own.toLowerCase() === lowerName)!;
        this.mechanics.offered.set(lowerName, { mechanic, name });
        this.mechanics.completions = undefined;
    }

    /** The Datasets' Mechanics. */
    getMechanics(): MythicMechanic[] {
        return [...this.mechanics.values];
    }

    /** Every Mechanic: the Datasets', then the Lambda Mechanics in use, if they are of the registry. */
    mechanicsWith(nodes: NodesInUse): MythicMechanic[] {
        return [...this.mechanics.values, ...this.lambdaMechanics(nodes)];
    }

    /** Every name that the registry knows with the Nodes in use, those that Enums give included. */
    namesWith(nodes: NodesInUse): string[] {
        return [...this.mechanicsWith(nodes), ...this.getMechanicsNamedByEnums()].flatMap(
            ({ name }) => name
        );
    }

    /** The Datasets' Mechanic of a name, in any case, those that Enums give included. */
    getMechanicByName(name: string): MythicMechanic | undefined {
        const lowerName = name.toLowerCase();
        return this.mechanics.nameMap.get(lowerName) ?? this.getMechanicByEnumName(lowerName);
    }

    /**
     * The Mechanic of a name, in any case, with the Nodes in use: that of a Dataset's Mechanic
     * first, then that of a Lambda Mechanic, then a name that an Enum gives.
     */
    mechanicNamed(name: string, nodes: NodesInUse): MythicMechanic | undefined {
        const lowerName = name.toLowerCase();
        return (
            this.mechanics.nameMap.get(lowerName) ??
            this.lambdaMechanicNamed(lowerName, nodes) ??
            this.getMechanicByEnumName(lowerName)
        );
    }

    /** The Enum is read each time, so that the names follow its values, whenever they come. */
    private getMechanicByEnumName(lowerName: string): MythicMechanic | undefined {
        for (const mechanic of this.enumNamed) {
            for (const [value, { description }] of this.namesOf(mechanic)) {
                if (value.toLowerCase() !== lowerName) {
                    continue;
                }
                let named = this.byEnumName.get(lowerName);
                if (!named) {
                    const texts = [description, mechanic.description].filter(Boolean);
                    named = new MythicMechanic(
                        { ...mechanic, name: [lowerName], description: texts.join('\n\n') },
                        this
                    );
                    this.byEnumName.set(lowerName, named);
                }
                return named;
            }
        }
        return undefined;
    }

    private getMechanicsNamedByEnums(): MythicMechanic[] {
        return this.enumNamed
            .flatMap((mechanic) => [...this.namesOf(mechanic).keys()])
            .map((name) => name.toLowerCase())
            .filter((name) => !this.mechanics.nameMap.has(name))
            .map((name) => this.getMechanicByEnumName(name)!);
    }

    /**
     * The disabled plugins that have a Mechanic of the name, in any case, sorted: none when no
     * disabled plugin has it. Those that an Enum names are read each time, as in
     * {@link getMechanicByName}.
     */
    disabledPluginsOf(name: string): string[] {
        const lowerName = name.toLowerCase();
        const has = (mechanic: Mechanic) =>
            mechanic.name.some((own) => own.toLowerCase() === lowerName) ||
            [...this.namesOf(mechanic).keys()].some((value) => value.toLowerCase() === lowerName);
        const plugins = new Set(this.disabled.filter(has).map(({ plugin }) => plugin));
        return [...plugins].sort((a, b) => a.localeCompare(b));
    }

    /** The Datasets' Mechanic of a class, in any case. */
    getMechanicByClass(name: string): MythicMechanic | undefined {
        return this.mechanics.classMap.get(name.toLowerCase());
    }

    /**
     * The Mechanic of a class, in any case, with the Nodes in use: a Dataset's Mechanic first, then
     * a Lambda Mechanic.
     */
    mechanicOfClass(name: string, nodes: NodesInUse): MythicMechanic | undefined {
        const own = this.getMechanicByClass(name);
        if (own) {
            return own;
        }
        const definition = this.lambdaOfClass(name, nodes);
        return definition && this.lambdaBuiltFrom(definition, nodes);
    }

    /** The Lambda Mechanics in use, if they are of the registry. */
    private lambdaMechanics(nodes: NodesInUse): MythicMechanic[] {
        if (!this.ofLambdaMechanics) {
            return [];
        }
        return nodes.lambdaMechanics().map((definition) => this.lambdaBuiltFrom(definition, nodes));
    }

    private lambdaMechanicNamed(lowerName: string, nodes: NodesInUse): MythicMechanic | undefined {
        const definition = this.ofLambdaMechanics && nodes.lambdaMechanic(lowerName);
        return definition ? this.lambdaBuiltFrom(definition, nodes) : undefined;
    }

    /** The definition of the Lambda Mechanic of a class, in any case, if they are of the registry. */
    private lambdaOfClass(name: string, nodes: NodesInUse): Mechanic | undefined {
        const lowerName = name.toLowerCase();
        return this.ofLambdaMechanics
            ? nodes
                  .lambdaMechanics()
                  .find((definition) => definition.class.toLowerCase() === lowerName)
            : undefined;
    }

    /**
     * The registry's own Mechanic of a definition, built the first time it is asked, and again
     * once a Lambda Mechanic that it extends, at any depth, has another definition in the Nodes in
     * use: it takes their attributes as it is built. One whose `@extend` names a registry that
     * does not exist extends nothing.
     */
    private lambdaBuiltFrom(definition: Mechanic, nodes: NodesInUse): MythicMechanic {
        const extended = this.lambdasExtendedBy(definition, nodes);
        const built = this.lambdaBuilt.get(definition);
        if (
            built?.extended.length === extended.length &&
            built.extended.every((each, i) => each === extended[i])
        ) {
            return built.mechanic;
        }
        const mechanic = new MythicMechanic(
            this.registries.withKnownParent(definition),
            this,
            nodes
        );
        this.lambdaBuilt.set(definition, { mechanic, extended });
        return mechanic;
    }

    /**
     * The definitions of the Lambda Mechanics that a definition extends, nearest first: up to a
     * Dataset's Mechanic, a Mechanic that none has, or one met already.
     */
    private lambdasExtendedBy(definition: Mechanic, nodes: NodesInUse): Mechanic[] {
        const extended: Mechanic[] = [];
        for (
            let next = this.lambdaExtendedBy(definition, nodes);
            next && next !== definition && !extended.includes(next);
            next = this.lambdaExtendedBy(next, nodes)
        ) {
            extended.push(next);
        }
        return extended;
    }

    /**
     * The definition of the Lambda Mechanic that a definition of the registry extends, as
     * {@link MythicMechanic} finds its parent: none when it extends a Dataset's Mechanic.
     */
    private lambdaExtendedBy(definition: Mechanic, nodes: NodesInUse): Mechanic | undefined {
        const { extends: parent } = this.registries.withKnownParent(definition);
        if (!parent) {
            return undefined;
        }
        const { objectType, className } = extendsTarget(parent);
        const registry = objectType === undefined ? this : this.registries.of(objectType);
        return registry && !registry.getMechanicByClass(className)
            ? registry.lambdaOfClass(className, nodes)
            : undefined;
    }
}

export class MythicMechanic {
    readonly registry: ScribeMechanicRegistry;

    readonly plugin: string;
    readonly class: string;
    readonly extends?: string;
    readonly implements?: string[];
    readonly name: string[];
    readonly description: string | null;
    readonly link: string;
    readonly author?: string;

    protected myAttributes: MythicAttribute[] = [];
    protected attributes: MythicAttribute[] = [];
    protected attributesNameMap: Map<string, MythicAttribute> = new Map();

    private hasAlreadyInheritedAttributes: boolean = false;

    public enumAddedAttributesCache: string[] = [];

    /**
     * @param nodes The Nodes in use, for a Mechanic built from a Lambda Mechanic: what it extends
     * can be another one. A Dataset's Mechanic extends one of the Datasets alone.
     */
    constructor(
        mechanic: Mechanic,
        registry: ScribeMechanicRegistry,
        private readonly nodes?: NodesInUse
    ) {
        this.registry = registry;
        this.plugin = mechanic.plugin;
        this.class = mechanic.class;
        this.extends = mechanic.extends;
        this.implements = mechanic.implements;
        this.name = mechanic.name;
        this.description = mechanic.description;
        this.link = mechanic.link;
        this.author = mechanic.author;
        mechanic.attributes.forEach((a) => this.addAttribute(a));
        this.myAttributes = this.attributes;
    }

    /** The Mechanics that a line naming this one could mean: itself, or those of a Shared name. */
    public mechanics(): readonly MythicMechanic[] {
        return [this];
    }

    public getMyAttributes(): MythicAttribute[] {
        return this.myAttributes;
    }

    public getAttributes(): MythicAttribute[] {
        if (!this.hasAlreadyInheritedAttributes) {
            this.inheritAttributes();
        }
        return this.attributes;
    }

    public addAttribute(attribute: Attribute) {
        const newAttribute = new MythicAttribute(attribute, this);
        this.attributes.push(newAttribute);
        this.addAttributeToNameMap(newAttribute);
    }

    public getAttributeByName(name: string): MythicAttribute | undefined {
        if (!this.hasAlreadyInheritedAttributes) {
            this.inheritAttributes();
        }
        return this.attributesNameMap.get(name.trim().toLowerCase());
    }

    /**
     * Each attribute that has the name, in any case, as `p` is one of the `power` and of the
     * `particle` of an effect. One that replaces an inherited one of its first name is one with it.
     */
    public attributesNamed(name: string): MythicAttribute[] {
        const lowerName = name.toLowerCase();
        return firstOfEachName(
            this.getAttributes().filter((attribute) =>
                attribute.name.some((own) => own.toLowerCase() === lowerName)
            )
        );
    }

    public inheritAttributes() {
        if (this.hasAlreadyInheritedAttributes) {
            return;
        }
        const parent = this.parent();
        if (parent && !this.extendsItself()) {
            const inherited = parent.getAttributes().filter((attr) => attr.inheritable !== false);
            this.attributes = this.attributes.concat(inherited);
        }
        this.finalizeAttributes();
    }

    /**
     * The Mechanic that it extends: none also when no Mechanic in use is of that class. It throws for
     * a registry that does not exist, which only a built-in Mechanic can name by now.
     */
    private parent(): MythicMechanic | undefined {
        if (!this.extends) {
            return undefined;
        }
        const { nodes } = this;
        const ofClass = (registry: ScribeMechanicRegistry, name: string) =>
            nodes ? registry.mechanicOfClass(name, nodes) : registry.getMechanicByClass(name);
        const { objectType, className } = extendsTarget(this.extends);
        if (objectType === undefined) {
            return ofClass(this.registry, className);
        }
        const registry = this.registry.registries.of(objectType);
        if (!registry) {
            throw unknownRegistryError(this.class, this.extends);
        }
        return ofClass(registry, className);
    }

    /**
     * Whether what it extends leads back to its own class, as an override of a built-in Mechanic
     * that extends what it replaces does: the log says so. Each Mechanic of such a loop inherits
     * nothing, so that it does not matter which of them is asked first.
     */
    private extendsItself(): boolean {
        const path: MythicMechanic[] = [this];
        const isSame = (a: MythicMechanic, b: MythicMechanic) =>
            a.registry === b.registry && a.class.toLowerCase() === b.class.toLowerCase();
        for (let next = this.parent(); next; next = next.parent()) {
            const mechanic = next;
            if (isSame(this, mechanic)) {
                const loop = [...path, mechanic].map((each) => each.class).join(' -> ');
                getLogger().warn(
                    `${this.class} of ${this.plugin} extends itself (${loop}): it inherits no attributes`,
                    { silent: true }
                );
                return true;
            }
            if (path.some((other) => isSame(other, mechanic))) {
                return false;
            }
            path.push(mechanic);
        }
        return false;
    }

    private finalizeAttributes() {
        this.attributes.forEach((attr) => {
            this.addAttributeToNameMap(attr);
        });
        this.hasAlreadyInheritedAttributes = true;
    }

    private addAttributeToNameMap(attribute: MythicAttribute) {
        attribute.name.forEach((name) => {
            if (this.attributesNameMap.has(name.toLowerCase())) {
                return;
            }
            this.attributesNameMap.set(name.toLowerCase(), attribute);
        });
    }
}

/**
 * What a Shared name means: the built-in Mechanics of the plugins that share it, in the order
 * they were added. It has the attributes of all of them, the first of each name.
 */
class SharedMechanic extends MythicMechanic {
    private readonly shared: readonly MythicMechanic[];

    constructor(name: string, shared: MythicMechanic[], registry: ScribeMechanicRegistry) {
        const extended = new Set(shared.map((mechanic) => mechanic.extends));
        super(
            {
                plugin: joinedPlugins(shared),
                class: shared.map((mechanic) => mechanic.class).join(', '),
                extends: extended.size === 1 ? shared[0].extends : undefined,
                name: [name],
                description: shared
                    .map(({ plugin, description }) => `${plugin}: ${description}`)
                    .join('\n\n'),
                link: shared[0].link,
                attributes: [],
            },
            registry
        );
        this.shared = shared;
    }

    override mechanics(): readonly MythicMechanic[] {
        return this.shared;
    }

    override getMyAttributes(): MythicAttribute[] {
        return firstOfEachName(this.shared.flatMap((mechanic) => mechanic.getMyAttributes()));
    }

    override getAttributes(): MythicAttribute[] {
        return firstOfEachName(this.shared.flatMap((mechanic) => mechanic.getAttributes()));
    }

    override getAttributeByName(name: string): MythicAttribute | undefined {
        return this.shared
            .map((mechanic) => mechanic.getAttributeByName(name))
            .find((attribute) => attribute !== undefined);
    }

    override inheritAttributes() {
        this.shared.forEach((mechanic) => mechanic.inheritAttributes());
    }
}

/** The plugins of the Mechanics, in alphabetical order: `A and B`, `A, B and C`. */
function joinedPlugins(mechanics: readonly MythicMechanic[]): string {
    const plugins = [...new Set(mechanics.map(({ plugin }) => plugin))].sort((a, b) =>
        a.localeCompare(b)
    );
    const last = plugins.pop()!;
    return plugins.length > 0 ? `${plugins.join(', ')} and ${last}` : last;
}

/** The attributes, without those whose first name an earlier one has. */
function firstOfEachName(attributes: MythicAttribute[]): MythicAttribute[] {
    const seen = new Set<string>();
    return attributes.filter(({ name }) => {
        const key = name[0]?.toLowerCase();
        if (key === undefined) {
            return true;
        }
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

export class MythicAttribute {
    readonly mechanic: MythicMechanic;
    readonly name: string[];
    /** The type to show: the Java class, or else the type. */
    readonly displayType?: string;
    /** The name of its Enum, in lower case, as the Dataset gives it, whether it is loaded or not. */
    readonly enumName?: string;
    readonly enum?: AbstractScribeEnum;
    readonly description: string | null;
    readonly link: string;
    readonly default_value: string | null;
    readonly inheritable: boolean;
    /** The Object type that each entry of its list is of, if it holds lines. */
    readonly lines?: ObjectTypeId;
    /** Whether its value is a Text. */
    readonly text: boolean;
    /** Where a player reads its Text, if it is one of a known place. */
    readonly textKind?: Attribute['textKind'];

    constructor(attribute: Attribute, mechanic: MythicMechanic) {
        this.mechanic = mechanic;
        this.name = attribute.name;
        this.displayType = attribute.codeType ?? attribute.type;
        this.description = attribute.description;
        this.default_value = attribute.default_value;

        this.link = attribute.link ? attribute.link : mechanic.link;
        this.inheritable = attribute.inheritable ?? true;
        this.text = attribute.text === true;
        this.textKind = attribute.textKind;

        const { registries } = mechanic.registry;
        if (attribute.lines) {
            const of = `The attribute ${attribute.name[0]} of ${mechanic.class}`;
            this.lines = registries.objectTypes.ofLines(attribute.lines, of);
            return;
        }

        const enumName = (attribute.enum ?? attribute.of)?.toLowerCase();
        this.enumName = enumName;
        this.enum = registries.enumOf(attribute, enumName);
        this.addEnumAttributesToMechanic(this.enum, mechanic);
    }

    private addEnumAttributesToMechanic(
        scribeEnum: AbstractScribeEnum | undefined,
        mechanic: MythicMechanic
    ) {
        if (!scribeEnum) {
            return;
        }
        const attributes = scribeEnum.getAttributes();
        if (attributes.length === 0) {
            return;
        }
        if (mechanic.enumAddedAttributesCache.includes(scribeEnum.identifier)) {
            getLogger().debug(
                `Enum ${scribeEnum.identifier} has already added attributes to the mechanic ${mechanic.class}`
            );
            return;
        }
        mechanic.enumAddedAttributesCache.push(scribeEnum.identifier);
        scribeEnum.getAttributes().forEach((attr) => mechanic.addAttribute(attr));
    }
}

/**
 * The registries of a set of Datasets, one for each of its Object types, with the Enums and the
 * Object types that their Mechanics read: a new set has new ones, which have built no Mechanic of a
 * Lambda Mechanic yet.
 */
export class Registries {
    private readonly byType: ReadonlyMap<ObjectTypeId, ScribeMechanicRegistry>;
    /**
     * The Enum of each list of values that an Attribute writes itself, by its name, made the first
     * time a Mechanic is built with it: those of the Mechanics built from a Lambda Mechanic, or
     * named by an Enum, come after the set is in use, whose Enums they leave as they are.
     */
    private readonly listed = new Map<string, LambdaScribeEnum>();

    constructor(
        readonly objectTypes: ObjectTypes,
        readonly enums: ScribeEnumHandlerImpl
    ) {
        this.byType = new Map(
            objectTypes.ids().map((id) => [id, new ScribeMechanicRegistry(id, this)] as const)
        );
    }

    /** The registry of an Object type: none for a name that is no Object type of the set. */
    of(objectType: string): ScribeMechanicRegistry | undefined {
        return this.byType.get(objectType);
    }

    /**
     * The Enum of an Attribute: the one of the set that it names (`enumName`), or else one of the
     * values that it lists itself, the same for each that lists them, or else `boolean` for a
     * boolean. None for any other.
     */
    enumOf(attribute: Attribute, enumName: string | undefined): AbstractScribeEnum | undefined {
        if (enumName) {
            return this.enums.getEnum(enumName);
        }
        if (attribute.values) {
            return this.listedValuesEnum(attribute);
        }
        return isBoolean(attribute) ? this.enums.getEnum(formatEnums.Boolean) : undefined;
    }

    private listedValuesEnum(attribute: Attribute): LambdaScribeEnum {
        const key = getListedValuesKey(attribute).toLowerCase();
        let found = this.listed.get(key);
        if (!found) {
            found = new LambdaScribeEnum(key, getListedValues(attribute));
            this.listed.set(key, found);
        }
        return found;
    }

    /**
     * Has each Mechanic of the Datasets take the Attributes that it inherits, once every registry
     * holds its Mechanics.
     */
    inheritAttributes(): void {
        for (const registry of this.byType.values()) {
            registry.getMechanics().forEach((mechanic) => mechanic.inheritAttributes());
        }
        getLogger().debug('Finalized all Mechanic Attributes');
    }

    /**
     * Whether the parent that an `extends` names is of a registry that exists: one with a registry,
     * as `targeter:Foo`, or one without, as `Foo`, which is of the Mechanic's own.
     */
    extendsKnownRegistry(parent: string): boolean {
        const { objectType } = extendsTarget(parent);
        return objectType === undefined || this.of(objectType) !== undefined;
    }

    /** The definition, but extending nothing when it extends one of an Object type that none has. */
    withKnownParent(definition: Mechanic): Mechanic {
        const { extends: parent } = definition;
        return parent === undefined || this.extendsKnownRegistry(parent)
            ? definition
            : { ...definition, extends: undefined };
    }
}

function unknownRegistryError(name: string, parent: string): Error {
    return new Error(
        `${name} extends ${parent}, but no registry is called ${extendsTarget(parent).objectType}`
    );
}

/**
 * What the `extends` of a Mechanic names, as `targeter:Foo` or `Foo`: a class, as written, and the
 * Object type of its registry, in lower case, when a `:` names one.
 */
interface ExtendsTarget {
    objectType?: string;
    className: string;
}

/** What an `extends` names: read here alone, for the registries and for the Nodes in use. */
export function extendsTarget(parent: string): ExtendsTarget {
    const colon = parent.indexOf(':');
    return colon === -1
        ? { className: parent }
        : { objectType: parent.substring(0, colon).toLowerCase(), className: parent.split(':')[1] };
}

function addMechanicCompletions(mechanicList: MythicMechanic[], completionItems: CompletionItem[]) {
    mechanicList.forEach((mechanic: MythicMechanic) => {
        mechanic.name.forEach((name: string) => {
            completionItems.push(mechanicCompletion(mechanic, name));
        });
    });
}

/**
 * The completion of a Mechanic by one of its names. A Shared name says the plugins that share it.
 * A Mechanic with no Attributes, its own and those it inherits alike, puts in its name alone; any
 * other puts in braces and asks for completions in them. Ask it once every registry is loaded:
 * it resolves what the Mechanic inherits.
 */
function mechanicCompletion(mechanic: MythicMechanic, name: string): CompletionItem {
    const shared = mechanic.mechanics();
    const completionItem: CompletionItem = {
        label: name,
        kind: CompletionItemKind.Function,
        detail: `${mechanic.description}`,
        insertTextFormat: InsertTextFormat.Snippet,
    };
    if (shared.length > 1) {
        completionItem.labelDetails = { description: `shared by ${joinedPlugins(shared)}` };
    }
    if (mechanic.getAttributes().length === 0) {
        completionItem.insertText = name;
    } else {
        completionItem.insertText = name + '{$0}';
        completionItem.command = retriggerCompletionsCommand;
    }
    return completionItem;
}
