import {
    type LegacyEnum,
    type LegacyMechanic,
    readLegacyEnum,
    readLegacyMechanics,
    withLinesOfWords,
} from './legacyDatasets';
import { type FileType } from '../fileTypes';
import {
    type ComposedEnumPart,
    type Enum,
    type EnumDatasetValue,
    type EnumValues,
} from './types/Enum';
import { type Attribute } from './types/Attribute';
import {
    type ExternalTool,
    type ObjectType,
    type Icon,
    type SpecialCharacterDataset,
    type WikiSource,
} from './types/generated';
import { Mechanic } from './types/Mechanic';
import { type SchemaDataset } from './types/Schema';
import { type MetaKeyword, type Placeholder, type PlaceholderDataset } from './types/Placeholder';
import { isObject, mapValues } from './publishedDatasets';
import { isSpecialCharacterTag } from './specialCharacters';

const VERSION = 2;

/** A Mechanic as users can write it. */
type WrittenMechanic = Omit<Mechanic, 'attributes'> & Partial<Pick<Mechanic, 'attributes'>>;

/**
 * The Mechanics of a file of the old format, with a `version` or without. It throws when it
 * cannot read them.
 */
export function parseCustomMechanics(content: unknown): Mechanic[] {
    const mechanics = parse(content, (data, isLegacy) => {
        if (!isLegacy) {
            return readWrittenMechanics(data);
        }
        if (!Array.isArray(data)) {
            throw new Error('It is not a list of mechanics');
        }
        return readMechanics(readLegacyMechanics(data as LegacyMechanic[]));
    });
    return mechanics.map(withLinesOfWords);
}

/**
 * The Mechanics of a Dataset of the Dataset shape, which are of the Plugin that it is under. It
 * throws when it cannot read them.
 */
export function readMechanicDataset(data: unknown, plugin: string): Mechanic[] {
    return readWrittenMechanics(data).map((mechanic) => ({ ...mechanic, plugin }));
}

/** The Mechanics of a list whose Attributes say their types themselves. */
function readWrittenMechanics(data: unknown): Mechanic[] {
    if (!Array.isArray(data)) {
        throw new Error('It is not a list of mechanics');
    }
    for (const mechanic of data) {
        if (!isObject(mechanic)) {
            throw new Error(`The mechanic ${JSON.stringify(mechanic)} is not an object`);
        }
    }
    return readMechanics(
        (data as WrittenMechanic[]).map((mechanic) => ({
            ...mechanic,
            attributes: mechanic.attributes ?? [],
        }))
    );
}

/**
 * The Mechanics, once each has what the registries read of it: names, a class, and the fields
 * they have of the right kind. It throws for the first one that does not.
 */
function readMechanics(mechanics: Mechanic[]): Mechanic[] {
    return mechanics.map((mechanic) => {
        const about = `The mechanic ${JSON.stringify(mechanic.class ?? mechanic.name)}`;
        checkFields(mechanic, about, {
            name: [isListOfText, 'a list of names', true],
            class: [isText, 'text', true],
            plugin: [isText, 'text'],
            extends: [isText, 'text'],
            implements: [isListOfText, 'a list of names'],
            names: [isText, 'text'],
            attributes: [Array.isArray, 'a list of attributes', true],
        });
        const attributes = mechanic.attributes.map((attribute) => readAttribute(attribute, about));
        return { ...mechanic, attributes };
    });
}

/**
 * An Attribute. It throws when it lacks what a Mechanic reads of it: its names, and the names of
 * its Enum and of the Object type of its lines.
 */
function readAttribute(attribute: unknown, of: string): Attribute {
    if (!isObject(attribute)) {
        throw new Error(`${of} has an attribute that is not an object`);
    }
    checkFields(attribute, `An attribute of ${of.replace(/^The /, 'the ')}`, {
        name: [isListOfText, 'a list of names', true],
        enum: [isText, 'text'],
        of: [isText, 'text'],
        lines: [isText, 'text'],
        values: [isListOfValues, 'a list of values'],
        text: [isTrueOrFalse, 'true or false'],
        textKind: [isText, 'text'],
    });
    return attribute as unknown as Attribute;
}

/** What a field must be: a check, what it is in words, and whether it must be there. */
type FieldRule = [is: (value: unknown) => boolean, what: string, required?: boolean];

/**
 * Throws, naming `about`, when a field is missing that must be there, or when one that is there
 * is not what its rule says. A field that is `null` counts as there.
 */
function checkFields(object: object, about: string, rules: Record<string, FieldRule>): void {
    for (const [field, [is, what, required]] of Object.entries(rules)) {
        const value = (object as Record<string, unknown>)[field];
        if (value === undefined ? required : !is(value)) {
            throw new Error(`${about} has no ${field} that is ${what}`);
        }
    }
}

/** The values of an Enum of the old format, with a `version` or without. It throws when it cannot. */
export function parseCustomEnum(content: unknown): EnumValues {
    return parse(content, (data, isLegacy) => {
        if (typeof data !== 'object' || data === null) {
            throw new Error('It is not a set of values');
        }
        const values: Record<string, unknown> = isLegacy
            ? readLegacyEnum(data as LegacyEnum)
            : { ...data };
        return mapValues(values, (value, key) =>
            withLinesOfWords(readEnumValue(value, `The value ${key}`))
        );
    });
}

/**
 * The parts and the values of an Enum of the Dataset shape. It throws when it is no Enum, or for
 * the first part or value that lacks what the Enums read of it.
 */
export function readEnumDataset(data: unknown): Enum {
    if (!isObject(data)) {
        throw new Error('It is not an Enum');
    }
    checkFields(data, 'The Enum', { icon: ICON_RULE });
    const { parts, values, icon } = data;
    return {
        ...(parts === undefined ? {} : { parts: readParts(parts) }),
        ...(values === undefined ? {} : { values: readEnumValues(values) }),
        ...(icon === undefined ? {} : { icon: icon as Icon }),
    };
}

/** The values that an Enum lists, each alone or as the list of its variants. */
function readEnumValues(values: unknown): Enum['values'] {
    if (!isObject(values)) {
        throw new Error('Its values are not a set of values');
    }
    return mapValues(values, (value, key) =>
        Array.isArray(value)
            ? value.map((variant: unknown, index) =>
                  readEnumValue(variant, `Variant ${index + 1} of the value ${key}`)
              )
            : readEnumValue(value, `The value ${key}`)
    ) as Enum['values'];
}

/**
 * A value of an Enum, once it has what the Enums read of it: it is an object, its names and its
 * Minecraft versions are lists of text, its Attributes those of a Mechanic. It throws when it does
 * not.
 */
function readEnumValue(value: unknown, about: string): EnumDatasetValue {
    if (!isObject(value)) {
        throw new Error(`${about} is not an object`);
    }
    checkFields(value, about, {
        name: [isListOfText, 'a list of names'],
        versions: [isListOfText, 'a list of Minecraft versions'],
        attributes: [Array.isArray, 'a list of attributes'],
    });
    const written = value.attributes as unknown[] | undefined;
    const attributes = written?.map((attribute) => readAttribute(attribute, about));
    return attributes ? { ...value, attributes } : value;
}

function parse<T>(content: unknown, read: (data: unknown, isLegacy: boolean) => T): T {
    if (!isVersioned(content)) {
        return read(content, true);
    }
    if (content.version !== VERSION) {
        throw new Error(`Version ${JSON.stringify(content.version)} is not known`);
    }
    return read(content.data, false);
}

/** An old Enum can have values called `version` and `data`, but those are objects. */
function isVersioned(content: unknown): content is { version: unknown; data?: unknown } {
    return (
        typeof content === 'object' &&
        content !== null &&
        'version' in content &&
        (typeof content.version === 'number' || typeof content.version === 'string')
    );
}

/** The options of a Schema or a section, by their keys. It throws when one is no object. */
function readOptions(data: unknown): Record<string, Record<string, unknown>> {
    if (!isObject(data)) {
        throw new Error('It is not a set of options');
    }
    for (const [key, value] of Object.entries(data)) {
        if (!isObject(value)) {
            throw new Error(`Its ${key} is not one of options`);
        }
    }
    return data as Record<string, Record<string, unknown>>;
}

/**
 * The options of a Schema Dataset. It throws when it is no set of options, or when an Option, or
 * one of its section or its parts, lacks what the Schemas read of it.
 */
export function readSchemaDataset(data: unknown): SchemaDataset {
    return checkOptions(readOptions(data), 'The Schema');
}

/** The Options of a Schema or a section, once each has what the Schemas read of it. */
function checkOptions(options: Record<string, Record<string, unknown>>, of: string): SchemaDataset {
    for (const [key, option] of Object.entries(options)) {
        checkOption(option, `The option ${key} of ${of.replace(/^The /, 'the ')}`);
    }
    return options as unknown as SchemaDataset;
}

/**
 * Throws when an Option lacks what the Schemas read of it: its Aliases, values, triggers and
 * names, what it extends, and the Options of its section and its parts, which are read the same.
 */
function checkOption(option: unknown, about: string): void {
    if (!isObject(option)) {
        throw new Error(`${about} is not an object`);
    }
    checkFields(option, about, {
        aliases: [isListOfText, 'a list of names'],
        values: [isListOfValues, 'a list of values'],
        triggers: [isListOfText, 'a list of names'],
        enum: [isText, 'text'],
        of: [isText, 'text'],
        lines: [isText, 'text'],
        names: [isText, 'text'],
        extends: [isText, 'text'],
        keys: [isObject, 'a set of options'],
        parts: [Array.isArray, 'a list of options'],
        text: [isTrueOrFalse, 'true or false'],
        textKind: [isText, 'text'],
    });
    if (option.keys !== undefined) {
        checkOptions(readOptions(option.keys), about);
    }
    for (const [index, part] of ((option.parts as unknown[] | undefined) ?? []).entries()) {
        checkOption(part, `Part ${index + 1} of ${about.replace(/^The /, 'the ')}`);
    }
}

/**
 * A File type. It throws when it has no title, or lacks what the File types read of it: the places
 * of its files, its Schema and its sections.
 */
export function readFileTypeDataset(data: unknown): FileType {
    if (!isObject(data)) {
        throw new Error('It is not a File type');
    }
    checkFields(data, 'The File type', {
        title: [isText, 'text', true],
        folder: [isText, 'text'],
        file: [isText, 'text'],
        identifiers: [isListOfText, 'a list of names'],
        schema: [isText, 'text'],
        sections: [isObjectOfText, 'a set of Schema names'],
        namesIgnoreCase: [isTrueOrFalse, 'true or false'],
        builtInNames: [isText, 'text'],
        icon: ICON_RULE,
    });
    return data as unknown as FileType;
}

/**
 * An Object type: one that only adds to a built-in type can be without a title. It throws when it
 * has a field of another kind than the Dataset shape says.
 */
export function readObjectTypeDataset(data: unknown): ObjectType {
    if (!isObject(data)) {
        throw new Error('It is not an Object type');
    }
    checkFields(data, 'The Object type', {
        title: [isText, 'text'],
        signs: [isObjectOfText, 'a set of signs'],
        followedBy: [isListOfText, 'a list of names'],
        once: [isTrueOrFalse, 'true or false'],
        inValues: [isTrueOrFalse, 'true or false'],
    });
    return data;
}

/**
 * The parts of a Composed Enum. It throws when they are no list, or when one lacks what the
 * Composed Enums read of it: its prefix, and what its source names.
 */
function readParts(parts: unknown): ComposedEnumPart[] {
    if (!Array.isArray(parts)) {
        throw new Error('Its parts are not a list');
    }
    parts.forEach((part: unknown, index) => checkPart(part, `Part ${index + 1}`));
    return parts as ComposedEnumPart[];
}

/** What a part of each source must have, besides its prefix. */
const PART_FIELDS: Record<ComposedEnumPart['source'], Record<string, FieldRule>> = {
    nodes: { fileType: [isText, 'text', true], where: [isObject, 'a condition'] },
    enum: { enum: [isText, 'text', true] },
    objects: { objectType: [isText, 'text', true] },
    options: { schema: [isText, 'text', true] },
    values: { values: [isListOfValues, 'a list of values', true] },
};

/** Throws when a part of a Composed Enum is of no source, or lacks what its source reads. */
function checkPart(part: unknown, about: string): void {
    if (!isObject(part)) {
        throw new Error(`${about} is not an object`);
    }
    if (typeof part.source !== 'string' || !Object.hasOwn(PART_FIELDS, part.source)) {
        throw new Error(
            `${about} has no source that is one of ${Object.keys(PART_FIELDS).join(', ')}`
        );
    }
    checkFields(part, about, {
        prefix: [isText, 'text'],
        ...PART_FIELDS[part.source as ComposedEnumPart['source']],
    });
    if (isObject(part.where)) {
        checkFields(part.where, `The where of ${about.toLowerCase()}`, {
            option: [isText, 'text', true],
            value: [
                (value) => isText(value) || typeof value === 'boolean',
                'text or true or false',
                true,
            ],
        });
    }
}

/**
 * The Placeholders of a Placeholder Dataset, by their names: one without aliases has none. It
 * throws when it is no object of Placeholders, or when one has a description or a returnType
 * that is not text.
 */
export function readPlaceholderDataset(data: unknown): PlaceholderDataset {
    if (!isObject(data)) {
        throw new Error('It is not a set of placeholders');
    }
    return Object.fromEntries(
        Object.entries(data).map(([name, placeholder]) => {
            if (!isObject(placeholder)) {
                throw new Error(`The placeholder ${name} is not an object`);
            }
            checkFields(placeholder, `The placeholder ${name}`, {
                description: [isText, 'text'],
                returnType: [isText, 'text'],
            });
            const written = placeholder as Partial<Placeholder>;
            const aliases = written.aliases ?? [];
            if (!isListOfText(aliases)) {
                throw new Error(`The aliases of the placeholder ${name} are not a list of names`);
            }
            return [name, { ...written, aliases } as Placeholder];
        })
    );
}

/**
 * The Meta keywords of the Meta keyword Dataset. It throws when it is no list of them, each with
 * its `keyword`, `originType` and `returnType`, and a `returnValue` of text if it has one.
 */
export function readMetaKeywordDataset(data: unknown): MetaKeyword[] {
    if (!Array.isArray(data)) {
        throw new Error('It is not a list of meta keywords');
    }
    for (const metaKeyword of data) {
        const fields = ['keyword', 'originType', 'returnType'] as const;
        const missing = fields.filter(
            (field) => !isObject(metaKeyword) || typeof metaKeyword[field] !== 'string'
        );
        if (missing.length > 0) {
            throw new Error(
                `The meta keyword ${JSON.stringify(metaKeyword)} has no ${missing.join(', ')}`
            );
        }
        checkFields(metaKeyword as object, `The meta keyword ${JSON.stringify(metaKeyword)}`, {
            returnValue: [isText, 'text'],
        });
    }
    return data as MetaKeyword[];
}

/**
 * The Wiki sources of a Custom dataset: each with a name, and the bases of each of its Plugins'
 * wikis, at least one, each an http or https URL that ends in `/`. It throws for one that is not so.
 */
export function readWikiSourceDataset(data: unknown): WikiSource[] {
    if (!Array.isArray(data)) {
        throw new Error('It is not a list of Wiki sources');
    }
    for (const source of data) {
        const about = `The Wiki source ${JSON.stringify(source)}`;
        if (!isObject(source) || typeof source.name !== 'string' || source.name === '') {
            throw new Error(`${about} has no name`);
        }
        if (!isObject(source.wikis)) {
            throw new Error(`${about} has no object of wikis by their Plugins`);
        }
        for (const [plugin, bases] of Object.entries(source.wikis)) {
            if (!isListOfText(bases) || bases.length === 0 || !bases.every(isWikiBase)) {
                throw new Error(`${about} has no list of URLs for the wiki of ${plugin}`);
            }
        }
    }
    return data as WikiSource[];
}

/**
 * The External tools of a Custom dataset: each with a name, an author, the http or https URL of
 * its site and a description, an icon of text if it has one, and its Tool hooks in a list (see
 * `checkToolHook`). It throws for one that is not so.
 */
export function readExternalToolDataset(data: unknown): ExternalTool[] {
    if (!Array.isArray(data)) {
        throw new Error('It is not a list of External tools');
    }
    for (const tool of data) {
        const about = `The External tool ${JSON.stringify(tool)}`;
        if (!isObject(tool) || typeof tool.name !== 'string' || tool.name === '') {
            throw new Error(`${about} has no name`);
        }
        checkFields(tool, about, {
            author: [isText, 'text', true],
            url: [isWebUrl, 'an http or https URL', true],
            description: [isText, 'text', true],
            icon: [isText, 'text'],
            hooks: [isListOfObjects, 'a list of Tool hooks'],
        });
        for (const toolHook of (tool.hooks as object[] | undefined) ?? []) {
            checkToolHook(toolHook, `A Tool hook of ${about.replace(/^The /, 'the ')}`);
        }
    }
    return data as ExternalTool[];
}

/**
 * The Special characters of a Custom dataset: an object of texts, not empty, by their tags (see
 * `isSpecialCharacterTag`). It throws for one that is not so.
 */
export function readSpecialCharacterDataset(data: unknown): SpecialCharacterDataset {
    if (!isObject(data)) {
        throw new Error('It is not an object of Special characters by their tags');
    }
    for (const [tag, character] of Object.entries(data)) {
        if (!isSpecialCharacterTag(tag)) {
            throw new Error(
                `${JSON.stringify(tag)} is no tag of a Special character, such as <&co>`
            );
        }
        if (!isText(character) || character === '') {
            throw new Error(`The Special character ${tag} has no text that it stands for`);
        }
    }
    return data as SpecialCharacterDataset;
}

/**
 * Throws when a Tool hook lacks what its links and Marks read of it: a name with no dot, a form,
 * a scope for a `mark` alone (`line` or `node`), a title, whether it is shown, what it matches (an
 * Enum by its name, or `text: true`), and parameters that are each one alone of `value: true`, an
 * `attribute` by its name, a `constant` text or a text by Text kind.
 */
function checkToolHook(toolHook: object, about: string): void {
    const mark = 'form' in toolHook && toolHook.form === 'mark';
    checkFields(toolHook, about, {
        name: [(name) => isText(name) && /^[^.]+$/.test(name), 'text with no dot', true],
        form: [(form) => form === 'hover' || form === 'mark', 'hover or mark', true],
        scope: mark
            ? [(scope) => scope === 'line' || scope === 'node', 'line or node', true]
            : [() => false, 'absent, as only a mark has one'],
        title: [isText, 'text', true],
        shown: [isTrueOrFalse, 'true or false', true],
        match: [isMatch, 'an Enum or text: true', true],
        query: [isToolParameters, 'a set of parameters'],
        anchor: [isToolParameters, 'a set of parameters'],
    });
}

/** What a Tool hook matches: `{ enum: name }` or `{ text: true }`. */
function isMatch(match: unknown): boolean {
    return isObject(match) && (isText(match.enum) || match.text === true);
}

/**
 * The forms of a parameter of a Tool hook's URL, each by its keys, what each holds, and whether
 * the form needs it: `{ value: true }`, `{ attribute }` by its name, `{ constant }`, or a text by
 * Text kind, `{ byTextKind, otherwise }`: a text for each kind that its `byTextKind` names, any
 * name, as a kind that the extension does not know is kept as written, and an `otherwise` of text
 * if it has one.
 */
const toolParameterForms: Record<string, [is: (value: unknown) => boolean, required: boolean]>[] = [
    { value: [(value) => value === true, true] },
    { attribute: [isText, true] },
    { constant: [isText, true] },
    { byTextKind: [isObjectOfText, true], otherwise: [isText, false] },
];

/**
 * The parameters of a Tool hook's URL: each has the keys of one form of `toolParameterForms`
 * alone, as the URL takes a parameter's text by the first key of a form that it finds in it.
 */
function isToolParameters(parameters: unknown): boolean {
    return isObject(parameters) && Object.values(parameters).every(isToolParameter);
}

function isToolParameter(parameter: unknown): boolean {
    return (
        isObject(parameter) &&
        toolParameterForms.some(
            (form) =>
                Object.keys(parameter).every((key) => Object.hasOwn(form, key)) &&
                Object.entries(form).every(([key, [is, required]]) =>
                    parameter[key] === undefined ? !required : is(parameter[key])
                )
        )
    );
}

/** An http or https URL, with no space in it. */
function isWebUrl(value: unknown): boolean {
    return isText(value) && /^https?:\/\/\S+$/.test(value) && URL.canParse(value);
}

function isListOfObjects(value: unknown): boolean {
    return Array.isArray(value) && value.every(isObject);
}

/** A base of a wiki, as the shape of the Datasets writes it: an http(s) URL ending in `/`. */
function isWikiBase(base: string): boolean {
    return isWebUrl(base) && base.endsWith('/');
}

function isText(value: unknown): value is string {
    return typeof value === 'string';
}

/** An object with no key but these, as the shape's `additionalProperties: false` says. */
function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
    return Object.keys(value).every((key) => keys.includes(key));
}

/**
 * An `icon` as the Dataset shape writes it (`Icon`): an SVG `image` as a `data:` URI, never a URL,
 * a `#RRGGBB` `color` and `credits`, if any, and nothing else.
 */
function isIcon(value: unknown): boolean {
    return (
        isObject(value) &&
        hasOnlyKeys(value, ['image', 'color', 'credits']) &&
        isSvgUri(value.image) &&
        (value.color === undefined || isHexColor(value.color)) &&
        (value.credits === undefined || isIconCredits(value.credits))
    );
}

/** The `credits` of an `icon` (`IconCredits`): a non-empty `author` and `license`, a web `source`. */
function isIconCredits(value: unknown): boolean {
    return (
        isObject(value) &&
        hasOnlyKeys(value, ['author', 'source', 'license']) &&
        isFilledText(value.author) &&
        isWebUrl(value.source) &&
        isFilledText(value.license)
    );
}

function isFilledText(value: unknown): boolean {
    return isText(value) && value !== '';
}

/** A `data:image/svg+xml` URI: its media type ends at `;` or `,`. */
function isSvgUri(value: unknown): boolean {
    return isText(value) && /^data:image\/svg\+xml[;,]/.test(value);
}

/** `#RRGGBB`. */
function isHexColor(value: unknown): boolean {
    return isText(value) && value.startsWith('#') && /^[\da-f]{6}$/i.test(value.slice(1));
}

const ICON_RULE: FieldRule = [
    isIcon,
    'an SVG `image` as a data: URI, with a #RRGGBB `color` and `credits` (author, source, license) or none, and no other field',
];

function isTrueOrFalse(value: unknown): boolean {
    return typeof value === 'boolean';
}

function isListOfText(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(isText);
}

function isObjectOfText(value: unknown): boolean {
    return isObject(value) && Object.values(value).every(isText);
}

/** A list of values as an Attribute or an Option writes them: each a name or a range. */
function isListOfValues(value: unknown): boolean {
    return Array.isArray(value) && value.every((item) => isText(item) || isObject(item));
}
