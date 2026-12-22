/**
 * What a document is: a MythicMobs file or not, and its file type and Schema. Providers
 * register once and ask the File types in use on each call. See "File type" in `GLOSSARY.md`.
 */
import { URI } from 'vscode-uri';
import type { Schemas } from '@core/datasets/schemaDatasets';
import type { ObjectTypeId } from '@core/datasets/objectTypes';
import type { Icon } from '@core/datasets/types/generated';
import { type FileType, getFileRegex } from '@core/fileTypes';
import { getLogger } from '@core/log';
import type { Schema } from '@core/objectInfos';
import { getSettings } from '@core/settings';

/**
 * A kind of Node: the key of a File type whose top-level keys are Nodes (its `nodes`). Which
 * names are kinds is in the Datasets in use: check a name that comes in with `isNodeKind`.
 */
export type NodeKind = string;

export interface FileTypeInfo {
    key: string;
    schema?: Schema;
    /** The kind of its Nodes, if its top-level keys are Nodes. */
    kind?: NodeKind;
    /** The keys of its Schema that hold lines of an Object type, such as `Conditions`. */
    lineKeys(lines: ObjectTypeId): string[];
    /** The keys whose lines run on Triggers -> the types of those. */
    triggerTypes: Map<string, string[]>;
}

/**
 * The File types of a set of Datasets, in the order of their list, each with its Schema of the
 * set: those whose Plugin `MythicScribe.enabledPlugins` turns off too, as they still take the files
 * they match. A file type whose Plugin is off gives the files it matches no file type, and is no
 * kind of Node; the Datasets are loaded again when the setting changes.
 */
export class FileTypes {
    /** Each file type whose Plugin is on, in the order of the list of file types. */
    private readonly enabled: Record<string, FileTypeInfo>;
    /** The file type of each document asked about, or `null` for a MythicMobs file with none. */
    private readonly known = new Map<string, FileTypeInfo | null | undefined>();

    constructor(
        private readonly types: Record<string, FileType>,
        schemas: Schemas
    ) {
        const settings = getSettings();
        this.enabled = Object.fromEntries(
            Object.entries(types)
                .filter(([, fileType]) => settings.isPluginEnabled(fileType.plugin))
                .map(([key, fileType]) => {
                    const name = fileType.schema ?? key;
                    return [
                        key,
                        {
                            key,
                            schema: schemas.ofFileType(key, fileType),
                            kind: fileType.nodes ? key : undefined,
                            lineKeys: (lines: ObjectTypeId) => schemas.lineKeys(name, lines),
                            triggerTypes: schemas.triggerTypes(name),
                        },
                    ];
                })
        );
    }

    /** Forgets the file type of each document: the settings that decide it changed. */
    forgetKnown(): void {
        this.known.clear();
    }

    /**
     * Whether a name is a kind of Node: a File type with `nodes`, whose Plugin is on.
     */
    isNodeKind(name: string): boolean {
        return Object.hasOwn(this.enabled, name) && this.enabled[name].kind !== undefined;
    }

    /** The Enum of a kind's Built-in names: its File type's `builtInNames`, if it has one. */
    builtInNamesOf(kind: NodeKind): string | undefined {
        return this.isNodeKind(kind) ? this.types[kind].builtInNames : undefined;
    }

    /**
     * A name of a kind of Node as its Plugin looks it up: two names of the kind are the same name
     * when these are equal. It is in lower case where the File type says `namesIgnoreCase`, else as
     * written.
     */
    lookedUpName(kind: NodeKind, name: string): string {
        return this.isNodeKind(kind) && this.types[kind].namesIgnoreCase
            ? name.toLowerCase()
            : name;
    }

    /** The title of a kind of Node, as its File type writes it, or the kind if it is none. */
    titleOf(kind: NodeKind): string {
        return this.isNodeKind(kind) ? this.types[kind].title : kind;
    }

    /** How the Node graph draws a kind of Node: its File type's `icon`, if it has one. */
    iconOf(kind: NodeKind): Icon | undefined {
        return this.isNodeKind(kind) ? this.types[kind].icon : undefined;
    }

    /** The kinds of Node, in the order of the list of File types. */
    nodeKinds(): NodeKind[] {
        return Object.keys(this.types).filter((name) => this.isNodeKind(name));
    }

    /** Whether a document is a MythicMobs file, with a file type or not. */
    isMythicFile(uri: string): boolean {
        return this.lookUp(uri) !== undefined;
    }

    /** The file type of a document, if it is a MythicMobs file that has one. */
    getFileType(uri: string): FileTypeInfo | undefined {
        return this.lookUp(uri) ?? undefined;
    }

    /** The file type of a document whose Nodes are read: one whose type is a kind of Node. */
    getNodeFileType(uri: string): (FileTypeInfo & { kind: NodeKind }) | undefined {
        const fileType = this.getFileType(uri);
        return fileType?.kind ? { ...fileType, kind: fileType.kind } : undefined;
    }

    /** `null` for a MythicMobs file with no file type, `undefined` outside MythicMobs. */
    private lookUp(uri: string): FileTypeInfo | null | undefined {
        if (this.known.has(uri)) {
            return this.known.get(uri);
        }
        const settings = getSettings();
        const found = findFileType(URI.parse(uri).fsPath, {
            mythicMobs: patternOfSettings('MythicMobs'),
            alwaysEnabled: settings.alwaysEnabled(),
            // A file type that the setting lacks, as it is newer than the extension, has the data's;
            // so has one whose pattern there is no regex.
            types: Object.fromEntries(
                Object.entries(this.types).map(([key, fileType]) => [
                    key,
                    patternOfSettings(fileType.title) ?? getFileRegex(fileType),
                ])
            ),
        });
        const info = found && this.infoOf(found.type);
        this.known.set(uri, info);
        return info;
    }

    /** The file type of this key, or `null` for none: no key, or a file type whose Plugin is off. */
    private infoOf(key: string | undefined): FileTypeInfo | null {
        return key !== undefined && Object.hasOwn(this.enabled, key) ? this.enabled[key] : null;
    }
}

/** Each pattern of the settings asked about, and whether it is a regex. */
const isRegex = new Map<string, boolean>();

/**
 * The pattern that `MythicScribe.fileRegex` has for a name: none when it is no regex, which a
 * warning says once, so that one mistake there does not stop the lookup of every file.
 */
function patternOfSettings(name: string): string | undefined {
    const pattern = getSettings().fileRegex(name);
    if (pattern === undefined) {
        return undefined;
    }
    if (!isRegex.has(pattern)) {
        try {
            new RegExp(pattern);
            isRegex.set(pattern, true);
        } catch (error) {
            isRegex.set(pattern, false);
            getLogger().warn(
                `The pattern of \`${name}\` in MythicScribe.fileRegex is not used: ${String(error)}`
            );
        }
    }
    return isRegex.get(pattern) ? pattern : undefined;
}

/** The patterns that say where a MythicMobs file is, and which file type it has. */
export interface FilePatterns {
    /** The pattern of the MythicMobs folder. */
    mythicMobs?: string;
    /** Every file counts as a MythicMobs file. */
    alwaysEnabled?: boolean;
    /** Each file type -> its pattern, in the order of the list of file types. */
    types: Record<string, string | undefined>;
}

/** What a path is: `undefined` outside MythicMobs, else a MythicMobs file with at most one type. */
export type PathFileType = { type?: string } | undefined;

/**
 * The file type of a path: the one whose pattern matches earliest after the MythicMobs
 * folder, and of those that match at the same place, the one with the longest match, so that
 * `Mobs/bosses` wins over `Mobs`. Folders before it do not count. See `GLOSSARY.md`.
 */
export function findFileType(path: string, patterns: FilePatterns): PathFileType {
    const from = startOfFiles(path, patterns);
    if (from === undefined) {
        return undefined;
    }
    let found: { type: string; match: Match } | undefined;
    for (const [type, pattern] of Object.entries(patterns.types)) {
        const match = firstMatch(path, pattern, from);
        if (match && (!found || winsOver(match, found.match))) {
            found = { type, match };
        }
    }
    return { type: found?.type };
}

/** Where the files of MythicMobs start in a path: at the separator that ends its folder. */
function startOfFiles(path: string, { mythicMobs, alwaysEnabled }: FilePatterns) {
    const folders = mythicMobs ? [...path.matchAll(new RegExp(mythicMobs, 'g'))] : [];
    const folder = folders.at(-1);
    if (!folder) {
        return alwaysEnabled ? 0 : undefined;
    }
    const end = folder.index + folder[0].length;
    return /[\\/]$/.test(folder[0]) ? end - 1 : end;
}

/** Where a pattern matches in a path, and how much of it. */
interface Match {
    index: number;
    length: number;
}

/** Whether a match starts before another, or at the same place and is longer. */
function winsOver(match: Match, other: Match): boolean {
    return (
        match.index < other.index || (match.index === other.index && match.length > other.length)
    );
}

/** The first match of a pattern in a path, from an index on. */
function firstMatch(path: string, pattern: string | undefined, from: number): Match | undefined {
    if (!pattern) {
        return undefined;
    }
    const regex = new RegExp(pattern, 'g');
    regex.lastIndex = from;
    const match = regex.exec(path);
    return match ? { index: match.index, length: match[0].length } : undefined;
}
