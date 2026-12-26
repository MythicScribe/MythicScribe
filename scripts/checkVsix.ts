// `pnpm run check-vsix <file>`: whether this .vsix has the files of `VSIX_FILES` and no other, and
// whether its menu of `MythicScribe.minecraftVersion` is `latest`, then the Minecraft versions of
// the Published datasets in the same .vsix, in their order. vsce packs every file that .vscodeignore
// does not name, and the committed package.json can list other versions (scripts/checkGenerated.ts),
// so nothing else notices a stray file, or packaging that does not write the menu. It reads the
// .vsix with `unzip`, which Git Bash has on Windows.
import { execFileSync } from 'child_process';
import { isDeepStrictEqual } from 'util';

import {
    parsePublishedDatasets,
    PUBLISHED_DATASETS_FILE,
} from '../src/core/datasets/publishedDatasets';
import { messageOf } from './messageOf';

/** Every file of a .vsix, by its path there. vsce writes the first two, and renames two others. */
export const VSIX_FILES = [
    '[Content_Types].xml',
    'extension.vsixmanifest',
    // README.md and CHANGELOG.md in the checkout.
    'extension/readme.md',
    'extension/changelog.md',
    'extension/LICENSE.txt',
    'extension/package.json',
    'extension/language-configuration.json',
    `extension/${PUBLISHED_DATASETS_FILE}`,
    'extension/assets/icon128x128.png',
    'extension/assets/fonts/Fraunces-500-italic.woff2',
    'extension/assets/fonts/Fraunces-600.woff2',
    // The license of the fonts, which must go with them.
    'extension/assets/fonts/OFL.txt',
    'extension/dist/node/MythicScribe.js',
    'extension/dist/web/MythicScribe.js',
    'extension/dist/webviews/nodegraph.css',
    'extension/dist/webviews/nodegraph.js',
    'extension/json-schemas/custom-datasets-bundle.schema.json',
    'extension/json-schemas/custom-datasets-v4.schema.json',
    // custom-datasets-v4.schema.json takes its rules from it.
    'extension/json-schemas/datasets-v4.shape.json',
    'extension/syntaxes/mythicscript.tmLanguage.json',
];

/** What is wrong with the files of a .vsix, a line for each, or none when they are `VSIX_FILES`. */
export function wrongFiles(files: string[]): string[] {
    const stray = files.filter((file) => !VSIX_FILES.includes(file));
    const missing = VSIX_FILES.filter((file) => !files.includes(file));
    return [
        ...stray.map((file) => `Not expected: ${file}`),
        ...missing.map((file) => `Missing:      ${file}`),
    ];
}

/** The path of each file in this .vsix. */
function filesIn(vsix: string): string[] {
    return execFileSync('unzip', ['-Z1', vsix], { encoding: 'utf8' })
        .split(/\r?\n/)
        .filter((line) => line !== '');
}

/** The text of a file of the extension in this .vsix. */
function textIn(vsix: string, file: string): string {
    return execFileSync('unzip', ['-p', vsix, `extension/${file}`], {
        encoding: 'utf8',
        // The Published datasets are several megabytes.
        maxBuffer: Infinity,
    });
}

/** Checks the files of this .vsix, and says what it found. It throws when they are others. */
function checkFiles(vsix: string): void {
    const wrong = wrongFiles(filesIn(vsix));
    if (wrong.length > 0) {
        throw new Error(
            `${vsix} does not have the files of VSIX_FILES in scripts/checkVsix.ts:\n` +
                `${wrong.join('\n')}\n` +
                'Name a file that the extension does not need in .vscodeignore. When the files of ' +
                'the extension did change, change VSIX_FILES.'
        );
    }
    console.log(`${vsix} has the ${VSIX_FILES.length} files it should have, and no other`);
}

/** Checks the menu of this .vsix, and says what it found. It throws when the menu is another. */
function checkMenu(vsix: string): void {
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

if (require.main === module) {
    // `pnpm run check-vsix -- <file>` passes the `--` on.
    const args = process.argv.slice(2).filter((arg) => arg !== '--');
    if (args.length === 1) {
        try {
            checkFiles(args[0]);
            checkMenu(args[0]);
        } catch (error) {
            console.error(messageOf(error));
            process.exitCode = 1;
        }
    } else {
        console.error('Usage: pnpm run check-vsix <file>');
        process.exitCode = 2;
    }
}
