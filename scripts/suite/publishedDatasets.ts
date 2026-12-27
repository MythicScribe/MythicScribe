import * as fs from 'fs';
import * as path from 'path';
import { setTimeout } from 'timers/promises';

import { hostFailed } from '../../src/core/datasets/fetchWithFallback';
import {
    type BuiltInDatasets,
    parsePublishedDatasets,
    PUBLISHED_DATASETS_FILE,
    PUBLISHED_DATASETS_URL,
} from '../../src/core/datasets/publishedDatasets';
import { messageOf } from '../messageOf';

/** The Bundled copy: the file at the root of the checkout, which the `.vsix` packs. */
const bundledCopy = path.join(__dirname, '../..', PUBLISHED_DATASETS_FILE);

/** What `read` makes of the text of the Bundled copy, or an error that says how to get it. */
function fromBundledCopy<T>(read: (text: string) => T): T {
    try {
        return read(fs.readFileSync(bundledCopy, 'utf8'));
    } catch (error) {
        throw new Error(
            `Cannot read ${bundledCopy}: ${messageOf(error)}. Run \`pnpm run data\` to download it.`
        );
    }
}

/** The Datasets of the Bundled copy, for the script that writes `package.json`. */
export function readBundledCopy(): BuiltInDatasets {
    return fromBundledCopy((text) => parsePublishedDatasets(text).datasets);
}

/** The whole Bundled copy, as its JSON says, for the check of its Dataset shape. */
export function readBundledCopyFile(): unknown {
    return fromBundledCopy((text): unknown => JSON.parse(text));
}

async function pauseFor(milliseconds: number): Promise<void> {
    await setTimeout(milliseconds);
}

/** The pause before each new try: there is one try more than pauses. */
const SECONDS_BETWEEN_TRIES = [5, 15];

/**
 * The text that raw answers with. When the host fails (`hostFailed`, or no whole answer), it says
 * why and asks again after a pause. It throws at any other answer, and when the last try fails.
 */
async function downloadedText(
    fetchAnswer: typeof fetch,
    pause: (milliseconds: number) => Promise<void>,
    print: (line: string) => void
): Promise<string> {
    for (let failed = 0; ; failed++) {
        let why: string;
        let mayRecover = true;
        try {
            const response = await fetchAnswer(PUBLISHED_DATASETS_URL);
            if (response.ok) {
                return await response.text();
            }
            why = `the server answered ${response.status} ${response.statusText}`;
            mayRecover = hostFailed(response);
        } catch (error) {
            why = messageOf(error);
        }
        const seconds = SECONDS_BETWEEN_TRIES.at(failed);
        if (!mayRecover || seconds === undefined) {
            throw new Error(`Cannot download ${PUBLISHED_DATASETS_URL}: ${why}`);
        }
        print(`The download failed: ${why}. Asking again in ${seconds} seconds`);
        await pause(seconds * 1000);
    }
}

/**
 * Downloads the newest Published datasets in place of the Bundled copy, asking again when the host
 * fails. It fails, saying why, when the last try fails too, at any other answer, or when
 * `parsePublishedDatasets` refuses the download: the earlier file then stays.
 */
export async function downloadPublishedDatasets({
    fetchAnswer = fetch,
    pause = pauseFor,
    print = (line: string): void => console.log(line),
    file = bundledCopy,
} = {}): Promise<void> {
    print(`Downloading ${PUBLISHED_DATASETS_URL}`);
    const text = await downloadedText(fetchAnswer, pause, print);
    let build: number;
    try {
        build = parsePublishedDatasets(text).build;
    } catch (error) {
        throw new Error(
            `The download of ${PUBLISHED_DATASETS_URL} is unusable: ${messageOf(error)}`
        );
    }
    // Written whole under another name first, so that a failed write leaves the earlier file.
    const part = `${file}.part`;
    fs.writeFileSync(part, text);
    fs.renameSync(part, file);
    print(`Wrote build ${build} of the Published datasets to ${file}`);
}

/** Downloads the Published datasets when the checkout has none. */
export async function ensurePublishedDatasets(): Promise<void> {
    if (fs.existsSync(bundledCopy)) {
        console.log(`Using ${bundledCopy}: run \`pnpm run data\` for the newest one`);
        return;
    }
    await downloadPublishedDatasets();
}
