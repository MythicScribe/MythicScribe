// `pnpm run check-vsix <file>`: whether the menu of `MythicScribe.minecraftVersion` in this .vsix
// is `latest`, then the Minecraft versions of the Published datasets in the same .vsix, in their
// order. The committed package.json can list others (scripts/checkGenerated.ts), so nothing else
// notices when packaging does not write the menu. It reads the .vsix with `unzip`, which Git Bash
// has on Windows.
import { execFileSync } from 'child_process';
import { isDeepStrictEqual } from 'util';

import {
    parsePublishedDatasets,
    PUBLISHED_DATASETS_FILE,
} from '../src/core/datasets/publishedDatasets';
import { messageOf } from './messageOf';

/** The text of a file of the extension in this .vsix. */
function textIn(vsix: string, file: string): string {
    return execFileSync('unzip', ['-p', vsix, `extension/${file}`], {
        encoding: 'utf8',
        // The Published datasets are several megabytes.
        maxBuffer: Infinity,
    });
}

/** Checks this .vsix, and says what it found. It throws when the menu is another. */
function check(vsix: string): void {
    const { contributes } = JSON.parse(textIn(vsix, 'package.json'));
    const menu: unknown =
        contributes.configuration.properties['MythicScribe.minecraftVersion'].enum;
    const { datasets } = parsePublishedDatasets(textIn(vsix, PUBLISHED_DATASETS_FILE));
    const expected = ['latest', ...datasets.minecraftVersions];
    if (!isDeepStrictEqual(menu, expected)) {
        throw new Error(
            `The menu of MythicScribe.minecraftVersion in ${vsix} is not the one of its ` +
                `${PUBLISHED_DATASETS_FILE}: packaging did not write it.\n` +
                `It lists:       ${JSON.stringify(menu)}\n` +
                `It should list: ${JSON.stringify(expected)}`
        );
    }
    console.log(
        `${vsix} lists latest and the ${datasets.minecraftVersions.length} Minecraft versions of its ${PUBLISHED_DATASETS_FILE}`
    );
}

// `pnpm run check-vsix -- <file>` passes the `--` on.
const files = process.argv.slice(2).filter((arg) => arg !== '--');
if (files.length === 1) {
    try {
        check(files[0]);
    } catch (error) {
        console.error(messageOf(error));
        process.exitCode = 1;
    }
} else {
    console.error('Usage: pnpm run check-vsix <file>');
    process.exitCode = 2;
}
