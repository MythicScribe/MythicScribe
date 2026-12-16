/**
 * The Findings of a folder of config files, in plain Node: the scan that the extension runs on a
 * workspace, through `WorkspaceSync`, over the disk of this machine, with no open documents.
 */
import * as fs from 'fs/promises';
import * as path from 'path';

import { glob } from 'glob';
import { URI } from 'vscode-uri';

import { setNodesInFiles } from '../../src/core/datasets/composedEnums';
import { builtInBuild, readAndUseDatasets } from '../../src/core/datasets/datasetLoader';
import { setLambdaMechanics } from '../../src/core/datasets/ScribeMechanic';
import { PUBLISHED_DATASETS_FILE } from '../../src/core/datasets/publishedDatasets';
import { mobVariables } from '../../src/core/datasets/schemaDatasets';
import { NodeStore } from '../../src/core/mythicnodes/nodeStore';
import { type WorkspacePort, WorkspaceSync } from '../../src/core/mythicnodes/workspaceSync';
import type { Check } from '../../src/core/packageData';
import { getMobVariables } from '../../src/core/schemas/actions/getMobVariables';
import { type CoreSettings } from '../../src/core/settings';
import { defaultSettings, fsPath, nodeDatasetHost, unlessNotThere } from './nodeHost';

/** A Finding in a file of the folder. Lines and columns count from 1. */
export interface FileFinding {
    /** The file, relative to the folder, with `/` between its parts. */
    file: string;
    line: number;
    column: number;
    endLine: number;
    check: Check;
    message: string;
}

/** A text as a regex that matches only it. */
function escapeRegex(text: string): string {
    return text.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&');
}

/**
 * The settings of a check of the folder at `root`: the default ones, with every Check at
 * `"warning"`, as the check is run on purpose, and the folder counted as a MythicMobs folder,
 * wherever it is. A `MythicMobs` folder further down still counts, as the last match in a path
 * wins.
 */
export function settingsFor(root: string): CoreSettings {
    const defaults = defaultSettings();
    const folder = `${escapeRegex(URI.file(path.resolve(root)).fsPath)}[\\\\/]`;
    const mythicMobs = defaults.fileRegex('MythicMobs');
    return defaultSettings({
        checkLevel: () => 'warning',
        fileRegex: (name) =>
            name === 'MythicMobs'
                ? [folder, mythicMobs].filter((pattern) => pattern).join('|')
                : defaults.fileRegex(name),
    });
}

/**
 * Reads the Datasets and puts them in use, as the extension does at activation: the Bundled copy
 * in `bundledFolder`, the Downloaded copy in `storage`. In Test mode, only the Bundled copy is used.
 * It throws when no Published datasets could be read: the extension then goes on with empty ones,
 * which know no file, and a check with them would pass every folder.
 */
export async function loadDatasets(
    storage: string,
    bundledFolder: string,
    testMode: boolean
): Promise<void> {
    await readAndUseDatasets(nodeDatasetHost({ bundledFolder, storage, testMode }));
    if (builtInBuild() === undefined) {
        throw new Error(`The Published datasets, ${PUBLISHED_DATASETS_FILE}, could not be read`);
    }
}

/** Gives the bytes of the file at a path on this machine. */
export type ReadFile = (file: string) => Promise<Uint8Array>;

/**
 * The folder at `root` as a workspace with no open documents. It notes each file that it gives the
 * bytes of in `read`, and each that it could not in `unread`.
 */
function folderPort(
    root: string,
    readFile: ReadFile,
    { read, unread }: { read: Set<string>; unread: Set<string> }
): WorkspacePort {
    return {
        async findFiles(include, exclude, folder) {
            const cwd = folder ? fsPath(folder) : root;
            const files = await glob(include, { cwd, ignore: exclude, nodir: true });
            return files.sort().map((file) => URI.file(path.join(cwd, file)).toString());
        },
        isInWorkspace(uri) {
            const rel = path.relative(root, fsPath(uri));
            return !(path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep));
        },
        async readFile(uri) {
            try {
                const bytes = await readFile(fsPath(uri));
                read.add(uri);
                return bytes;
            } catch (error) {
                unread.add(uri);
                throw error;
            }
        },
        async typeAt(uri) {
            const stat = await fs.stat(fsPath(uri)).catch(unlessNotThere);
            if (!stat) {
                return undefined;
            }
            return stat.isDirectory() ? 'folder' : 'file';
        },
        openDocuments: () => [],
    };
}

/**
 * Scans the folder at `root` as the extension scans a workspace, with the settings and the
 * Datasets in use, and gives the files of Nodes that it read and their Findings: by file, then by
 * line, then by `<check>: <message>`; and the files of Nodes that it could not read, which the scan
 * leaves out, as the extension does. The store of the scan is the one that the mob variables, the
 * Lambda Mechanics and the Enums made of Nodes read from then on.
 */
export async function findingsOfFolder(
    root: string,
    readFile: ReadFile = (file) => fs.readFile(file)
): Promise<{ files: string[]; findings: FileFinding[]; unread: string[] }> {
    const folder = path.resolve(root);
    const store = new NodeStore({
        pathsIgnoreCase: process.platform === 'win32' || process.platform === 'darwin',
    });
    mobVariables.value = (context) => getMobVariables(context, store);
    setLambdaMechanics(store);
    setNodesInFiles(store);

    const read = new Set<string>();
    const unread = new Set<string>();
    const sync = new WorkspaceSync(folderPort(folder, readFile, { read, unread }), store);
    try {
        await sync.scan();
    } finally {
        sync.dispose();
    }

    const inFolder = (uris: Set<string>) =>
        [...uris]
            .map((uri) => ({
                uri,
                file: path.relative(folder, URI.parse(uri).fsPath).split(path.sep).join('/'),
            }))
            .sort((a, b) => (a.file < b.file ? -1 : Number(a.file > b.file)));
    const files = inFolder(read);
    const findings = files.flatMap(({ uri, file }) =>
        store
            .findingsOf(uri)
            .map(({ check, range, message }): FileFinding => ({
                file,
                line: range.start.line + 1,
                column: range.start.character + 1,
                endLine: range.end.line + 1,
                check,
                message,
            }))
            .sort(
                (a, b) =>
                    a.line - b.line ||
                    `${a.check}: ${a.message}`.localeCompare(`${b.check}: ${b.message}`)
            )
    );
    return {
        files: files.map(({ file }) => file),
        findings,
        unread: inFolder(unread).map(({ file }) => file),
    };
}

/** How a Finding is printed: a line of text, or a GitHub Actions warning command. */
export type FindingFormat = 'text' | 'github';

/** A message of a GitHub workflow command, escaped as GitHub reads it. */
function escapeData(text: string): string {
    return text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

/** A property value of a GitHub workflow command, escaped as GitHub reads it. */
function escapeProperty(text: string): string {
    return escapeData(text).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/**
 * A Finding of the folder at `root` as one line. `text`: `file:line:column: message [check]`, with
 * the file in the folder. `github`: a warning command of GitHub Actions, with the file under the
 * folder as given, which shows it on that line of the file.
 */
export function formatFinding(finding: FileFinding, format: FindingFormat, root: string): string {
    const { file, line, column, endLine, check, message } = finding;
    if (format === 'text') {
        return `${file}:${line}:${column}: ${message} [${check}]`;
    }
    const properties = {
        file: path.posix.join(root.replace(/\\/g, '/'), file),
        line,
        endLine,
        col: column,
        title: check,
    };
    const list = Object.entries(properties)
        .map(([name, value]) => `${name}=${escapeProperty(String(value))}`)
        .join(',');
    return `::warning ${list}::${escapeData(message)}`;
}
