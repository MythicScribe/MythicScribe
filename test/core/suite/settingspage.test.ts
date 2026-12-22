import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import packageJson from '../../../package.json';
import { checkoutRoot } from '../shippedDatasets';

// The page names each setting and links to VS Code's settings UI, which shows its description.
suite('The page wiki/Settings.md', () => {
    test('names each setting of package.json by its full key', () => {
        const page = fs.readFileSync(path.join(checkoutRoot(), 'wiki/Settings.md'), 'utf8');
        const keys = Object.keys(packageJson.contributes.configuration.properties);
        assert.deepStrictEqual(
            keys.filter((key) => !page.includes(`\`${key}\``)),
            []
        );
    });
});

suite('The settings of package.json', () => {
    test('each have a default of their own type', () => {
        const typeOf = (value: unknown) => (Array.isArray(value) ? 'array' : typeof value);
        const settings = Object.entries(packageJson.contributes.configuration.properties);
        assert.deepStrictEqual(
            settings
                .filter(([, setting]) => typeOf(setting.default) !== setting.type)
                .map(([key]) => key),
            []
        );
    });
});
