// What the VS Code Marketplace says, signed out, of a version of the extension.
//
//     tsx ./scripts/marketplace.ts has <version>
//
// prints `yes` when the Marketplace has the version, validated or not, or `no`, and each answer on
// stderr. It fails when it cannot read one.
//
//     tsx ./scripts/marketplace.ts wait <version>
//
// waits until the version is live, for up to 90 minutes: then it fails, and says what to do
// (docs/releasing.md).
import { setTimeout } from 'timers/promises';

import packageJson from '../package.json';
import { messageOf } from './messageOf';

/**
 * `live`: VS Code offers it. `not validated`: the Marketplace has it, but still scans it or has
 * refused it, which the answer does not tell apart. `missing`: the Marketplace does not list it.
 */
export type VersionState = 'live' | 'not validated' | 'missing';

const QUERY_URL = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';

/** The query of vsce's `out/publicgalleryapi.js`, for every version of the extension. */
const QUERY = {
    filters: [
        {
            // 7: by the extension's whole name.
            criteria: [{ filterType: 7, value: `${packageJson.publisher}.${packageJson.name}` }],
            pageNumber: 1,
            pageSize: 1,
        },
    ],
    // IncludeVersions. ExcludeNonValidated (32) would hide the versions still being scanned, and
    // IncludeLatestVersionOnly (512) a Release below a Nightly: it is the highest version.
    flags: 1,
};

interface ListedVersion {
    version: string;
    flags: string;
}

function isListedVersion(value: unknown): value is ListedVersion {
    const { version, flags } = (value ?? {}) as Partial<ListedVersion>;
    return typeof version === 'string' && typeof flags === 'string';
}

/** The versions of the extension. It throws when the answer lists none: it has had some for years. */
async function listedVersions(fetchAnswer: typeof fetch): Promise<ListedVersion[]> {
    const response = await fetchAnswer(QUERY_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json;api-version=3.0-preview.1',
        },
        body: JSON.stringify(QUERY),
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
        throw new Error(`the server answered ${response.status} ${response.statusText}`);
    }
    const answer = JSON.parse(await response.text());
    const versions: unknown = answer?.results?.[0]?.extensions?.[0]?.versions;
    if (!Array.isArray(versions) || versions.length === 0 || !versions.every(isListedVersion)) {
        throw new Error('the answer does not list the versions of the extension');
    }
    return versions;
}

/**
 * What the Marketplace says of this version. It throws when it cannot read the answer. Some of its
 * servers answer with what was true hours ago, so `missing` proves little when asked once.
 */
export async function versionState(
    version: string,
    fetchAnswer: typeof fetch = fetch
): Promise<VersionState> {
    let versions: ListedVersion[];
    try {
        versions = await listedVersions(fetchAnswer);
    } catch (error) {
        throw new Error(`Cannot read the Marketplace: ${messageOf(error)}`);
    }
    const listed = versions.find((entry) => entry.version === version);
    if (!listed) {
        return 'missing';
    }
    return listed.flags.split(/,\s*/).includes('validated') ? 'live' : 'not validated';
}

async function pauseFor(milliseconds: number): Promise<void> {
    await setTimeout(milliseconds);
}

const TIMES_ASKED = 5;
const SECONDS_BETWEEN = 5;

/**
 * Whether the Marketplace has this version, validated or not: vsce publishes neither again. Only
 * several answers in a row without it say no, as one can be old. It throws when it cannot read one.
 */
export async function marketplaceHas(
    version: string,
    {
        ask = () => versionState(version),
        pause = pauseFor,
        print = (line: string): void => console.error(line),
    } = {}
): Promise<boolean> {
    for (let asked = 1; ; asked++) {
        const state = await ask();
        print(`${version}: ${state}`);
        if (state !== 'missing') {
            return true;
        }
        if (asked === TIMES_ASKED) {
            return false;
        }
        await pause(SECONDS_BETWEEN * 1000);
    }
}

const MINUTE = 60_000;
const WAIT_MINUTES = 90;
const MANAGE_URL = 'https://marketplace.visualstudio.com/manage';

/** Why the wait ended without the version, and what to do. */
function whatToDo(seen: VersionState | undefined, unread: string): string {
    if (seen === 'not validated') {
        return `The Marketplace has it, but has not validated it: ${MANAGE_URL} says why. If it is only slow, "Re-run failed jobs" waits again. If the version was refused, publish another one: a Nightly gets a new number with the next commit on main, a Release from \`pnpm run release\`.`;
    }
    if (seen === 'missing') {
        return `The Marketplace never listed it. If ${MANAGE_URL} does not show it either, the upload was lost: run the publish job again, with the button beside that job, not "Re-run failed jobs", which only waits again.`;
    }
    return `No answer could be read. The last one: ${unread}. "Re-run failed jobs" waits again.`;
}

/** Returns when this version is live. It throws when it is not after 90 minutes. */
export async function waitUntilLive(
    version: string,
    {
        ask = () => versionState(version),
        now = Date.now,
        pause = pauseFor,
        print = (line: string): void => console.log(line),
    } = {}
): Promise<void> {
    const end = now() + WAIT_MINUTES * MINUTE;
    // The most that an answer said, as an old one can follow a new one.
    let seen: VersionState | undefined;
    let unread = '';
    for (;;) {
        const time = new Date(now()).toISOString();
        try {
            const state = await ask();
            print(`${time} ${version}: ${state}`);
            if (state === 'live') {
                return;
            }
            if (seen !== 'not validated') {
                seen = state;
            }
        } catch (error) {
            unread = messageOf(error);
            print(`${time} ${unread}`);
        }
        if (now() >= end) {
            throw new Error(
                `${version} is not live after ${WAIT_MINUTES} minutes. ${whatToDo(seen, unread)} See docs/releasing.md.`
            );
        }
        await pause(MINUTE);
    }
}

const COMMANDS: Record<string, (version: string) => Promise<void>> = {
    has: async (version) => console.log((await marketplaceHas(version)) ? 'yes' : 'no'),
    wait: (version) => waitUntilLive(version),
};

if (require.main === module) {
    const [name, version, ...rest] = process.argv.slice(2);
    const command = Object.hasOwn(COMMANDS, name ?? '') ? COMMANDS[name] : undefined;
    if (command && version && rest.length === 0) {
        command(version).catch((error: unknown) => {
            console.error(messageOf(error));
            process.exitCode = 1;
        });
    } else {
        console.error(
            'Usage: tsx ./scripts/marketplace.ts has <version>\n' +
                '       tsx ./scripts/marketplace.ts wait <version>'
        );
        process.exitCode = 2;
    }
}
