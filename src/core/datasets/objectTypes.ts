/**
 * The Object types of the Datasets in use: which there are, what they are called, the signs that
 * start one on a Mechanic line, and which can follow which. The code keeps no list of them. See
 * "Object type" in `GLOSSARY.md`.
 */
import { getLogger } from '../log';
import type { ObjectType, ObjectTypeDataset } from './types/generated';

/** The id of an Object type, as the Datasets name it: lower-case letters and digits. */
export type ObjectTypeId = string;
const ID = /^[a-z0-9]+$/;

/** What starts an object of a type on a line, such as `@`. */
export interface Sign {
    sign: string;
    type: ObjectTypeId;
    /** What it means, as `The trigger meets it`: empty where the title of the type says all. */
    meaning: string;
}

/** The characters that a sign can be made of: none is in a name, or starts a number or a chance. */
export const SIGN_CHARACTERS = ['!', '$', '*', '+', '?', '@', '^', '~'] as const;

function isSign(text: string): boolean {
    return (
        text !== '' &&
        [...text].every((char) => (SIGN_CHARACTERS as readonly string[]).includes(char))
    );
}

/** An Object type, as the built-in Datasets and the Custom ones say it together. */
interface ObjectTypeInUse {
    title: string | undefined;
    /** The types that can follow one in its entry. */
    followedBy: Set<ObjectTypeId>;
    /** No Dataset says what can follow one: any sign counts in its entry. */
    followedByAny: boolean;
    once: boolean;
    inValues: boolean;
}

/** The Object types that one Custom dataset has, and what says in the log what it leaves out. */
export interface CustomObjectTypes {
    objectTypes: ObjectTypeDataset;
    /** `place`: the names below `objectTypes`, such as `.reward.signs.$`. */
    leaveOut(place: string, why: string): void;
}

/** The Object types of a set of Datasets, with each sign of theirs, the longest first. */
class ObjectTypes {
    readonly types = new Map<ObjectTypeId, ObjectTypeInUse>();
    signs: Sign[] = [];
    /** The signs that count in an entry of each type asked about: see {@link signsInEntry}. */
    readonly inEntry = new Map<ObjectTypeId | undefined, readonly Sign[]>();
    inValues: readonly Sign[] = [];

    constructor(builtIn: ObjectTypeDataset, custom: CustomObjectTypes[]) {
        const all = [
            {
                objectTypes: builtIn,
                leaveOut: (place: string, why: string) =>
                    getLogger().warn(`The built-in objectTypes${place} is left out: ${why}`),
            },
            ...custom,
        ];
        // Every type first, so that one can be followed by a type of a later Custom dataset.
        for (const from of all) {
            for (const [id, objectType] of Object.entries(from.objectTypes)) {
                if (ID.test(id)) {
                    this.addType(id, objectType, !Object.hasOwn(builtIn, id));
                } else {
                    from.leaveOut(
                        `.${id}`,
                        'the name of an Object type is of lower-case letters and digits'
                    );
                }
            }
        }
        for (const from of all) {
            this.addSignsAndFollowers(from);
        }
        this.signs.sort((a, b) => b.sign.length - a.sign.length);
        this.inValues = this.signs.filter(({ type }) => this.types.get(type)!.inValues);
    }

    /**
     * Adds what a Dataset says of a type, but its signs and what follows it. Of a built-in type only
     * the built-in Datasets say it, as a Custom dataset takes nothing from one.
     */
    private addType(id: ObjectTypeId, said: ObjectType, isCustom: boolean): void {
        const known = this.types.get(id);
        if (!known) {
            this.types.set(id, {
                title: said.title,
                followedBy: new Set(),
                followedByAny: said.followedBy === undefined,
                once: said.once ?? false,
                inValues: said.inValues ?? false,
            });
        } else if (isCustom) {
            known.title ??= said.title;
            known.followedByAny &&= said.followedBy === undefined;
            known.once ||= said.once ?? false;
            known.inValues ||= said.inValues ?? false;
        }
    }

    private addSignsAndFollowers({ objectTypes, leaveOut }: CustomObjectTypes): void {
        for (const [id, { signs = {}, followedBy = [] }] of Object.entries(objectTypes)) {
            const type = this.types.get(id);
            if (!type) {
                continue;
            }
            for (const [sign, meaning] of Object.entries(signs)) {
                const taken = this.signs.find((other) => other.sign === sign);
                if (!isSign(sign)) {
                    leaveOut(
                        `.${id}.signs.${sign}`,
                        `a sign is made of ${SIGN_CHARACTERS.join(' ')}`
                    );
                } else if (!taken) {
                    this.signs.push({ sign, type: id, meaning });
                } else if (taken.type !== id) {
                    leaveOut(`.${id}.signs.${sign}`, `it is a sign of ${taken.type}`);
                }
            }
            for (const follower of followedBy) {
                if (this.types.has(follower)) {
                    type.followedBy.add(follower);
                } else {
                    leaveOut(`.${id}.followedBy`, `no Object type is called ${follower}`);
                }
            }
        }
    }
}

let inUse = new ObjectTypes({}, []);

/**
 * Puts the Object types of a new set of Datasets in use, in place of the old ones. A Custom
 * dataset can add a type, and signs and followers to any type. Left out, and named in the log: a
 * sign that another type has already, or that is made of other characters than a sign can be, and a
 * follower that is no type.
 */
export function setObjectTypes(builtIn: ObjectTypeDataset, custom: CustomObjectTypes[] = []): void {
    inUse = new ObjectTypes(builtIn, custom);
}

/** The ids of the Object types, the built-in ones first. */
export function objectTypeIds(): ObjectTypeId[] {
    return [...inUse.types.keys()];
}

/**
 * The Object type of the lines of a list, whose Dataset says `lines`: none when no Dataset has such
 * a type, and the log names the list by `of`.
 */
export function objectTypeOfLines(lines: string, of: string): ObjectTypeId | undefined {
    if (inUse.types.has(lines)) {
        return lines;
    }
    getLogger().warn(`${of} has lines of ${lines}, which is no Object type: they are no objects`, {
        silent: true,
    });
    return undefined;
}

/** The words for an object of the type, such as `AI goal`: its id when no Dataset has them. */
export function titleOf(type: ObjectTypeId): string {
    return inUse.types.get(type)?.title ?? type;
}

/** The words for it as a heading, such as `Consume Effect`. */
export function headingOf(type: ObjectTypeId): string {
    return titleOf(type).replace(/(?<=^| )[a-z]/g, (letter) => letter.toUpperCase());
}

/** The words for one, with its article, such as `an AI goal`. */
export function oneOf(type: ObjectTypeId): string {
    const title = titleOf(type);
    return `${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title}`;
}

/** Whether an entry has at most one of the type. */
export function isOnce(type: ObjectTypeId): boolean {
    return inUse.types.get(type)?.once ?? false;
}

/** The signs that can follow the first word of an entry of the type, as its `followedBy` says. */
export function signsThatFollow(type: ObjectTypeId): Sign[] {
    const followedBy = inUse.types.get(type)?.followedBy;
    return followedBy ? inUse.signs.filter((sign) => followedBy.has(sign.type)) : [];
}

/**
 * The signs that count in an entry of a list of the type, the longest first: those of the types
 * that can follow it. Every sign counts where the Datasets do not say what follows: in an entry of
 * a type without `followedBy`, and in a list whose type is not known.
 */
export function signsInEntry(type: ObjectTypeId | undefined): readonly Sign[] {
    let signs = inUse.inEntry.get(type);
    if (!signs) {
        const known = type === undefined ? undefined : inUse.types.get(type);
        signs = !known || known.followedByAny ? inUse.signs : signsThatFollow(type!);
        inUse.inEntry.set(type, signs);
    }
    return signs;
}

/** The signs that count in the value of an attribute, the longest first. */
export function signsInValues(): readonly Sign[] {
    return inUse.inValues;
}

/** The sign that a word starts with, the longest of these. */
export function signOf(word: string, signs: readonly Sign[]): Sign | undefined {
    return signs.find(({ sign }) => word.startsWith(sign));
}
