/**
 * How MythicMobs finds a key by the name that it asks for: the key spelled so, else the first one
 * of the section that differs only in case.
 */

/** What a key of a section is to a plugin that asks for a name. */
interface KeyOfName {
    /** The name, as the plugin spells it. */
    name: string;
    /** The key of the section that is read for the name: the key itself, or another spelling. */
    read: string;
}

/** Names that a plugin asks for. */
export class KeyNames {
    private readonly names: Set<string>;
    /** Of names that differ only in case, the first. */
    private readonly byLowerCase = new Map<string, string>();

    constructor(names: Iterable<string>) {
        this.names = new Set(names);
        for (const name of this.names) {
            const lower = name.toLowerCase();
            if (!this.byLowerCase.has(lower)) {
                this.byLowerCase.set(lower, name);
            }
        }
    }

    /**
     * The name that a key is, in any case: the one spelled so, else one that differs only in case.
     * `spellings` gives the keys of its section that differ from it only in case, itself included,
     * in their order. With none given, it is the only one.
     */
    find(key: string, spellings: () => readonly string[] = () => [key]): KeyOfName | undefined {
        if (this.names.has(key)) {
            return { name: key, read: key };
        }
        const name = this.byLowerCase.get(key.toLowerCase());
        if (name === undefined) {
            return undefined;
        }
        const written = spellings();
        return { name, read: written.includes(name) ? name : written[0] };
    }
}
