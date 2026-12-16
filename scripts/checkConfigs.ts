// `pnpm run check-configs <folder> [--format text|github]`: prints the Findings of a folder of
// config files, with the Bundled copy of the Datasets and the default settings, every Check at
// "warning". It exits 1 when there is any, 2 when it cannot run: when the Datasets, a file of
// Nodes of the folder or a folder in it cannot be read, the check is not whole.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { PUBLISHED_DATASETS_FILE } from '../src/core/datasets/publishedDatasets';
import { setSettings } from '../src/core/settings';
import {
    findingsOfFolder,
    type FindingFormat,
    formatFinding,
    loadDatasets,
    settingsFor,
} from './core/checkFolder';

const usage = 'Usage: pnpm run check-configs <folder> [--format text|github]';

/** The root of this checkout, which holds the Bundled copy. */
const checkout = path.join(__dirname, '..');

/** The folder and the format that the arguments give, or `undefined` for bad arguments. */
function parseArguments(args: string[]): { folder: string; format: FindingFormat } | undefined {
    const folders: string[] = [];
    let format: FindingFormat = 'text';
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--') {
            // What `pnpm run check-configs -- <folder>` passes on.
            continue;
        }
        if (arg === '--format') {
            const value = args[++index];
            if (value !== 'text' && value !== 'github') {
                return undefined;
            }
            format = value;
        } else if (arg.startsWith('-')) {
            return undefined;
        } else {
            folders.push(arg);
        }
    }
    if (
        folders.length !== 1 ||
        !fs.statSync(folders[0], { throwIfNoEntry: false })?.isDirectory()
    ) {
        return undefined;
    }
    return { folder: folders[0], format };
}

async function main(args: string[]): Promise<number> {
    const parsed = parseArguments(args);
    if (!parsed) {
        console.error(usage);
        return 2;
    }
    if (!fs.existsSync(path.join(checkout, PUBLISHED_DATASETS_FILE))) {
        console.error(`There is no ${PUBLISHED_DATASETS_FILE}: run \`pnpm run data\` first`);
        return 2;
    }
    const { folder, format } = parsed;
    const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'mythicscribe-'));
    try {
        setSettings(settingsFor(folder));
        await loadDatasets(storage, checkout, true);
        const { files, findings, unread } = await findingsOfFolder(folder);
        for (const finding of findings) {
            console.log(formatFinding(finding, format, folder));
        }
        console.error(`${findings.length} findings in ${files.length} files`);
        if (unread.length > 0) {
            console.error(`Could not read ${unread.length} files or folders: ${unread.join(', ')}`);
            return 2;
        }
        return findings.length > 0 ? 1 : 0;
    } finally {
        fs.rmSync(storage, { recursive: true, force: true });
    }
}

/** Runs the command, and exits with its code: 2 when it fails. */
async function run(): Promise<void> {
    try {
        process.exitCode = await main(process.argv.slice(2));
    } catch (error) {
        console.error(error);
        process.exitCode = 2;
    }
}

void run();
