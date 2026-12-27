import {
    getKeySchema,
    Schema,
    SchemaContext,
    SchemaElement,
    SchemaKeys,
    SchemaElementSpecialKeys,
    SchemaElementTypes,
} from '../objectInfos';
import { getLogger } from '../log';
import type { NodesInUse } from '../mythicnodes/nodesInUse';
import { getListedValues } from './attributeValues';
import type { EnumDatasetValue } from './types/Enum';
import { TypeWord } from './types/Attribute';
import type { ObjectTypes } from './objectTypes';
import { SchemaDataset, SchemaOption } from './types/Schema';

/** What a Schema needs that its file does not have. */
export interface SchemaSources {
    /** Another Schema, for what a section extends. */
    getSchema: (name: string) => Schema;
    /** The values of an Enum, with the Nodes in use, which a Composed Enum lists. */
    getEnum: (name: string, nodes: NodesInUse) => Map<string, EnumDatasetValue> | undefined;
    /** The Object types, which the lines of a list are of. */
    objectTypes: ObjectTypes;
}

/** The name of an option that stands for any name the user chooses. */
const ANY_NAME = '<name>';

const simpleTypes: Partial<Record<TypeWord, SchemaElementTypes>> = {
    boolean: SchemaElementTypes.BOOLEAN,
    string: SchemaElementTypes.STRING,
    integer: SchemaElementTypes.INTEGER,
    float: SchemaElementTypes.FLOAT,
    vector: SchemaElementTypes.VECTOR,
    rgb: SchemaElementTypes.RGB,
    map: SchemaElementTypes.KEY_LIST,
};

/**
 * Turns a Schema Dataset into the shape that completions and hovers read. `path` is where its
 * options are, as an `extends` writes it: the name of the Schema for its top-level ones.
 */
export function convertSchema(
    name: string,
    data: SchemaDataset,
    sources: SchemaSources,
    path = name
): Schema {
    const schema: Schema = {};
    for (const [key, option] of Object.entries(data)) {
        const element = convertOption(name, option, sources, `${path}.${key}`);
        if (key !== ANY_NAME) {
            schema[key] = option.aliases?.length
                ? { ...element, aliases: option.aliases }
                : element;
            continue;
        }
        const special = Object.assign(element, { display: option.display ?? 'New Key' });
        if (option.names) {
            const names = option.names;
            schema[SchemaElementSpecialKeys.ARRAYKEY] = Object.assign(special, {
                possibleKeyValues: (nodes: NodesInUse) =>
                    sources.getEnum(names, nodes) ?? new Map(),
            });
        } else {
            schema[SchemaElementSpecialKeys.WILDKEY] =
                special as Schema[SchemaElementSpecialKeys.WILDKEY];
        }
    }
    return withAliases(schema);
}

/**
 * The options of a section with their Aliases: each one a key with the element of its
 * option. A key that the section has of its own wins over an Alias, and the option no
 * longer lists that Alias.
 */
function withAliases(schema: Schema): Schema {
    for (const [key, element] of Object.entries(schema)) {
        if (!element.aliases) {
            continue;
        }
        const { aliases, ...option } = element;
        const free = aliases.filter((alias) => !Object.hasOwn(schema, alias));
        for (const alias of free) {
            schema[alias] = { ...option, aliasOf: key } as SchemaElement;
        }
        schema[key] = (free.length > 0 ? { ...option, aliases: free } : option) as SchemaElement;
    }
    return schema;
}

/** The options of a section, without their Aliases. */
function withoutAliases(schema: Schema): Schema {
    return Object.fromEntries(
        Object.entries(schema).filter(([, element]) => !element.aliasOf)
    ) as Schema;
}

function convertOption(
    schema: string,
    option: SchemaOption,
    sources: SchemaSources,
    path: string
): SchemaElement {
    const values = getListedValues({ type: option.type, values: option.values });
    const base = {
        description: option.description,
        link: option.link,
        plugin: option.plugin,
        display: option.display,
        ...(option.default !== undefined ? { default: option.default } : {}),
        ...(option.triggers ? { triggers: option.triggers } : {}),
        ...(option.template ? { template: true } : {}),
        ...(option.unique ? { unique: true } : {}),
        ...(option.text ? { text: true } : {}),
        ...(option.textKind ? { textKind: option.textKind } : {}),
        ...(values.length > 0 ? { values } : {}),
    };
    return { ...base, ...typeOf(schema, option, sources, path) } as SchemaElement;
}

function typeOf(
    schema: string,
    option: SchemaOption,
    sources: SchemaSources,
    path: string
): object {
    switch (option.type) {
        case 'enum':
            return option.enum
                ? { type: SchemaElementTypes.ENUM, dataset: option.enum }
                : // Its values are listed, so it needs no Enum.
                  { type: SchemaElementTypes.STRING };
        case 'section':
            return {
                type: SchemaElementTypes.KEY,
                keys: keysOf(schema, option, sources, path),
                ...(option.maxDepth ? { maxDepth: true } : {}),
            };
        case 'sections':
            return { type: SchemaElementTypes.LIST, keys: keysOf(schema, option, sources, path) };
        case 'list':
            return {
                type: SchemaElementTypes.LIST,
                ...elementsOf(schema, option, sources),
                ...(option.keys ? { keys: keysOf(schema, option, sources, path) } : {}),
                ...partsOf(schema, option, sources, path),
            };
        case 'csv':
            return { type: SchemaElementTypes.CSV, ...elementsOf(schema, option, sources) };
        case 'tuple':
            return option.parts
                ? { type: SchemaElementTypes.ENTRY_LIST, ...partsOf(schema, option, sources, path) }
                : { type: SchemaElementTypes.STRING };
        default:
            return { type: simpleTypes[option.type] ?? SchemaElementTypes.STRING };
    }
}

/** What each element of a list is. */
function elementsOf(schema: string, { of, lines }: SchemaOption, sources: SchemaSources) {
    if (lines !== undefined) {
        const objectType = sources.objectTypes.ofLines(lines, `A list of the Schema ${schema}`);
        return objectType ? { lines: objectType } : {};
    }
    if (!of) {
        return {};
    }
    if (of === 'boolean') {
        return { values: ['true', 'false'] };
    }
    return of in simpleTypes ? {} : { dataset: of };
}

function partsOf(
    schema: string,
    option: SchemaOption,
    sources: SchemaSources,
    path: string
): { entries?: SchemaElement[] } {
    return option.parts
        ? { entries: option.parts.map((part) => convertOption(schema, part, sources, path)) }
        : {};
}

function keysOf(
    schema: string,
    option: SchemaOption,
    sources: SchemaSources,
    path: string
): SchemaKeys {
    const own = convertSchema(schema, option.keys ?? {}, sources, path);
    const reference = option.extends;
    if (reference === undefined) {
        return own;
    }
    // The Aliases are those of the options that the section ends up with: the own ones
    // win over those of the section it extends, Aliases included.
    const keys = (context?: SchemaContext): Schema =>
        withAliases({
            ...withoutAliases(
                reference === 'mobvariables'
                    ? mobVariables(context)
                    : extendedBy({ keys, path }, () => findExtended(schema, reference, sources))
            ),
            ...withoutAliases(own),
        });
    return keys;
}

/** A section that extends another, by its keys, and where it is. */
interface ExtendingSection {
    keys: SchemaKeys;
    path: string;
}

/** The sections whose extended options are being found, the innermost last. */
const sectionsBeingExtended: ExtendingSection[] = [];

/** The sections whose loop the log has named, for the Schemas in use. */
const loopsLogged = new WeakSet<SchemaKeys>();

/** Found when the options that a section extends lead back to the section itself. */
class SectionLoop extends Error {
    constructor(
        readonly section: SchemaKeys,
        readonly loop: string[]
    ) {
        super(`${loop[0]} extends itself`);
    }
}

/**
 * The options that a section extends, found by `find`. When they lead back to the section
 * itself, as when it extends itself or one that extends it, it inherits none, and the log says
 * so. Each section of such a loop inherits nothing, so that it does not matter which of them is
 * asked first; a section that holds itself further down, as by `self`, is no loop.
 */
function extendedBy(section: ExtendingSection, find: () => Schema): Schema {
    const at = sectionsBeingExtended.findIndex(({ keys }) => keys === section.keys);
    if (at >= 0) {
        const loop = [...sectionsBeingExtended.slice(at), section].map(({ path }) => path);
        throw new SectionLoop(section.keys, loop);
    }
    sectionsBeingExtended.push(section);
    try {
        return find();
    } catch (error) {
        if (!(error instanceof SectionLoop) || error.section !== section.keys) {
            throw error;
        }
        if (!loopsLogged.has(section.keys)) {
            loopsLogged.add(section.keys);
            getLogger().warn(
                `The section ${section.path} extends itself (${error.loop.join(' -> ')}): it inherits no options`,
                { silent: true }
            );
        }
        return {};
    } finally {
        sectionsBeingExtended.pop();
    }
}

/**
 * The variables of the mob that the context names, as options: those that it takes from its
 * templates and does not set, in the document it is asked in, with the Nodes in use. They are no
 * section that can lead back to the one that extends them, so `extendedBy` does not find them: the
 * document is read again for them, which asks for the variables of its other mobs.
 */
function mobVariables(context: SchemaContext | undefined): Schema {
    const mob = context?.node;
    if (!mob) {
        return {};
    }
    const schema: Schema = {};
    for (const variable of context.nodes.variablesOfMob(mob, context.document)) {
        schema[variable] = {
            type: SchemaElementTypes.STRING,
            description: `Variable for mob ${mob}`,
            ofUser: true,
        };
    }
    return schema;
}

/** The options of the section that another one in `schema` extends. */
function findExtended(schema: string, reference: string, sources: SchemaSources): Schema {
    if (reference === 'self') {
        return sources.getSchema(schema);
    }
    const [owner, ...path] = reference.split('.');
    let found = sources.getSchema(owner);
    for (const step of path) {
        const element: SchemaElement | undefined =
            found[step === ANY_NAME ? SchemaElementSpecialKeys.WILDKEY : step];
        if (!element || !('keys' in element) || !element.keys) {
            getLogger().debug(`Schema ${schema} extends ${reference}, which does not exist`);
            return {};
        }
        found = getKeySchema(element.keys);
    }
    return found;
}
