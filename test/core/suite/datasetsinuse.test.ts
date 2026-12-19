import * as assert from 'assert';

import { URI } from 'vscode-uri';

import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';
import type { Datasets } from '../../../src/core/datasets/types/generated';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { useDatasets } from '../useDatasets';

const description = '';

/** A file of the folder, below `MythicMobs/`. */
function fileIn(folder: string): string {
    return URI.file(`/srv/MythicMobs/${folder}/a.yml`).toString();
}

/** A set of one Schema, one File type of Nodes with that Schema, and one condition action. */
function setNamed(name: string): Datasets {
    return {
        schemas: { [name]: { [`${name}Key`]: { type: 'string', description } } },
        fileTypes: {
            [`${name}s`]: {
                title: name,
                plugin: 'MythicMobs',
                folder: `${name}s`,
                schema: name,
                nodes: true,
            },
        },
        enums: { conditionaction: { values: { [`${name}action`]: { description } } } },
    };
}

// The Datasets in use are one set, put in use whole: nothing of the set before stays.
suite('The Datasets in use', () => {
    suiteSetup(() => setSettings(defaultSettings()));
    suiteTeardown(() => useDatasets());

    test("a set put in use after another gives its Schemas, File types and condition actions, and none of the other's", () => {
        useDatasets(setNamed('alpha'));
        assert.strictEqual(datasetsInUse().fileTypes.getFileType(fileIn('alphas'))?.key, 'alphas');

        useDatasets(setNamed('beta'));

        assert.deepStrictEqual(Object.keys(datasetsInUse().schemas.get('beta')), ['betaKey']);
        assert.deepStrictEqual(Object.keys(datasetsInUse().schemas.get('alpha')), []);

        const type = datasetsInUse().fileTypes.getFileType(fileIn('betas'));
        assert.strictEqual(type?.key, 'betas');
        assert.strictEqual(type.schema, datasetsInUse().schemas.get('beta'));
        assert.strictEqual(datasetsInUse().fileTypes.getFileType(fileIn('alphas')), undefined);
        assert.ok(datasetsInUse().fileTypes.isNodeKind('betas'));
        assert.ok(!datasetsInUse().fileTypes.isNodeKind('alphas'));
        assert.deepStrictEqual(datasetsInUse().fileTypes.nodeKinds(), ['betas']);

        assert.deepStrictEqual(datasetsInUse().conditionActions.names(), ['betaaction']);
        assert.ok(datasetsInUse().conditionActions.has('betaaction'));
        assert.ok(!datasetsInUse().conditionActions.has('alphaaction'));
    });

    test('a Schema that the set lacks is empty, and asking for it keeps none', () => {
        useDatasets(setNamed('beta'));

        datasetsInUse().schemas.get('nosuch').Added = datasetsInUse().schemas.get('beta').betaKey;

        assert.deepStrictEqual(datasetsInUse().schemas.get('nosuch'), {});
    });
});
