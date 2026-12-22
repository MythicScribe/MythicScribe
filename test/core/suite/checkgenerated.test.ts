import * as assert from 'assert';

import { comparePackageJson } from '../../../scripts/checkGenerated';

/** The parts of `package.json` that the generator writes from the Published datasets. */
const committed = {
    name: 'mythicscribe',
    contributes: {
        configuration: {
            properties: {
                'MythicScribe.minecraftVersion': {
                    description: 'The Minecraft version',
                    default: 'latest',
                    enum: ['latest', '3', '2', '1'],
                },
                'MythicScribe.enabledPlugins': { default: { MythicMobs: true } },
                'MythicScribe.fileRegex': { default: { Mob: 'mobs' } },
            },
        },
    },
};
type PackageJson = typeof committed;
type Settings = PackageJson['contributes']['configuration']['properties'];

const textOf = (packageJson: object) => JSON.stringify(packageJson, null, 2);

/** What the comparison says of the commit and of a `package.json` whose settings `change` changed. */
function compareAfter(change: (settings: Settings) => void) {
    const written = structuredClone(committed);
    change(written.contributes.configuration.properties);
    return comparePackageJson(textOf(committed), textOf(written));
}

/** The same, with this list in the menu of `MythicScribe.minecraftVersion`. */
const compareWithMenu = (...menu: string[]) =>
    compareAfter((settings) => {
        settings['MythicScribe.minecraftVersion'].enum = menu;
    });

// CI and the release compare what `pnpm run scripts` writes with the commit (CONTRIBUTING.md).
suite('The comparison of package.json with the commit', () => {
    test('the same text is the same', () => {
        assert.strictEqual(comparePackageJson(textOf(committed), textOf(committed)), 'same');
    });

    test('a Minecraft version added, one removed and two swapped differ in the menu alone', () => {
        assert.strictEqual(compareWithMenu('latest', '4', '3', '2', '1'), 'menu');
        assert.strictEqual(compareWithMenu('latest', '3', '1'), 'menu');
        assert.strictEqual(compareWithMenu('latest', '2', '3', '1'), 'menu');
    });

    test('a changed default or description of MythicScribe.minecraftVersion differs in more, with a new version too', () => {
        for (const menu of [
            ['latest', '3', '2', '1'],
            ['latest', '4', '3', '2', '1'],
        ]) {
            for (const key of ['default', 'description'] as const) {
                const result = compareAfter((settings) => {
                    settings['MythicScribe.minecraftVersion'].enum = menu;
                    settings['MythicScribe.minecraftVersion'][key] = '3';
                });
                assert.strictEqual(result, 'more', `${key}, with the menu ${menu.join()}`);
            }
        }
    });

    test('a Plugin added to the default of enabledPlugins differs in more', () => {
        const result = compareAfter((settings) => {
            Object.assign(settings['MythicScribe.enabledPlugins'].default, {
                MythicCrucible: true,
            });
        });
        assert.strictEqual(result, 'more');
    });

    test('a changed fileRegex default differs in more', () => {
        const result = compareAfter((settings) => {
            settings['MythicScribe.fileRegex'].default.Mob = 'bosses';
        });
        assert.strictEqual(result, 'more');
    });

    test('a menu that is gone differs in more', () => {
        const result = compareAfter((settings) => {
            Reflect.deleteProperty(settings['MythicScribe.minecraftVersion'], 'enum');
        });
        assert.strictEqual(result, 'more');
    });

    test('text that the generator would write in another way differs in more', () => {
        const text = textOf(committed);
        assert.strictEqual(comparePackageJson(`${text}\n`, text), 'more');
    });
});
