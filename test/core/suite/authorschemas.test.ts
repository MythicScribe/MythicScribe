import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import bundleSchema from '../../../json-schemas/custom-datasets-bundle.schema.json';
import packageJson from '../../../package.json';
import { startedCustomDataset } from '../../../src/core/datasets/customDatasets';
import { BUNDLE_ENDING, CUSTOM_DATASET_ENDING } from '../../../src/core/packageData';
import {
    bundleErrors,
    customDatasetErrors,
    schemaSampleErrors,
} from '../../../scripts/suite/checkJsons';
import { checkoutRoot } from '../shippedDatasets';

/** A Mechanic of a Custom dataset, with the empty values of what it does not say. */
function mechanic(name: string) {
    return { class: name, name: [name], description: '', link: '', attributes: [] };
}

/** The files that VS Code checks against this schema, as `jsonValidation` in package.json says. */
function fileMatchOf(schema: string): string | undefined {
    return packageJson.contributes.jsonValidation.find(({ url }) => url === schema)?.fileMatch;
}

// `custom-datasets-v4.schema.json`: the editor's warnings for those who write a Custom dataset.
suite('The schema of a Custom dataset', () => {
    function customDataset(datasets: Record<string, unknown>, more: object = {}) {
        return {
            $schema: './custom-datasets-v4.schema.json',
            shape: 4,
            ...more,
            datasets: {
                objects: { mechanic: { MyPlugin: [mechanic('MyMechanic')] } },
                ...datasets,
            },
        };
    }

    test('is for the files that "Add Custom Dataset" saves, by their ending', () => {
        assert.strictEqual(
            fileMatchOf('./json-schemas/custom-datasets-v4.schema.json'),
            `*${CUSTOM_DATASET_ENDING}`
        );
    });

    test('passes one with `$schema` and no `build`', () => {
        assert.deepStrictEqual(customDatasetErrors(customDataset({})), []);
    });

    test('fails one with `build`, which means nothing in a Custom dataset', () => {
        assert.deepStrictEqual(customDatasetErrors(customDataset({}, { build: 0 })), [
            '/ must NOT have additional properties: build',
        ]);
    });

    test('fails one of shape 3, which the loader leaves out', () => {
        assert.deepStrictEqual(customDatasetErrors(customDataset({}, { shape: 3 })), [
            '/shape must be equal to constant',
        ]);
    });

    for (const section of ['plugins', 'minecraftVersions']) {
        test(`fails one with \`${section}\`, which the loader leaves out`, () => {
            const errors = customDatasetErrors(customDataset({ [section]: ['MyPlugin'] }));
            assert.deepStrictEqual(errors, [`/datasets/${section} boolean schema is false`]);
        });
    }

    test('passes every other section of the Dataset shape', () => {
        const sections = {
            objectTypes: { reward: { title: 'reward', signs: { $: '' } } },
            schemas: { mywidget: { Size: { type: 'integer', description: '' } } },
            fileTypes: { mywidget: { title: 'Widget', plugin: 'MyPlugin' } },
            enums: { mymode: { values: { FIRST: { versions: ['26.4'] } } } },
            placeholders: { MyPlugin: { a: { aliases: [], description: '', returnType: '' } } },
            metaKeywords: [],
            wikiSources: [{ name: 'Stellius', wikis: { MyPlugin: ['https://a.b/myplugin/'] } }],
        };
        assert.deepStrictEqual(customDatasetErrors(customDataset(sections)), []);
    });

    test('passes an Object type without a title, as one that only adds a sign to a built-in type', () => {
        assert.deepStrictEqual(
            customDatasetErrors(customDataset({ objectTypes: { aigoal: { signs: { $: '' } } } })),
            []
        );
    });

    test('fails a Mechanic without `link`, as the Dataset shape does', () => {
        const { link: _link, ...withoutLink } = mechanic('MyMechanic');
        const errors = customDatasetErrors(
            customDataset({ objects: { mechanic: { MyPlugin: [withoutLink] } } })
        );
        assert.deepStrictEqual(errors, [
            "/datasets/objects/mechanic/MyPlugin/0 must have required property 'link'",
        ]);
    });

    test('passes the Custom dataset that "Add Custom Dataset" starts, its empty fields written out', () => {
        const started = startedCustomDataset();
        assert.deepStrictEqual(customDatasetErrors(started), []);
        assert.deepStrictEqual(started.datasets, {
            objects: {
                mechanic: {
                    MyPlugin: [
                        {
                            class: 'MyMechanic',
                            name: ['mymechanic'],
                            description: null,
                            link: '',
                            attributes: [],
                        },
                    ],
                },
            },
        });
    });

    test('fails a section that the Dataset shape does not know, such as a path of shape 3', () => {
        const errors = customDatasetErrors(customDataset({ 'mechanics/MyPlugin.json': [] }));
        assert.deepStrictEqual(errors, [
            '/datasets must NOT have additional properties: mechanics/MyPlugin.json',
        ]);
    });
});

// `custom-datasets-bundle.schema.json`: a Bundle, as "Create Bundle Dataset" writes it.
suite('The schema of a Bundle', () => {
    test('passes entries as the command writes them: a relative path, a link, a file of the old format', () => {
        const bundle = [
            { source: 'File', pathOrUrl: './mine.mythicdatasets.json' },
            { source: 'Link', pathOrUrl: 'https://example.com/theirs.json' },
            { elementType: 'Mechanic', source: 'File', pathOrUrl: '../old/mechanics.json' },
            { elementType: 'Bundle', pathOrUrl: './more.mythicbundle.json' },
        ];
        assert.deepStrictEqual(bundleErrors(bundle), []);
    });

    test('fails an entry with `path`, the old name of `pathOrUrl`', () => {
        assert.deepStrictEqual(bundleErrors([{ source: 'File', path: 'mine.json' }]), [
            "/0 must have required property 'pathOrUrl'",
            '/0 must NOT have additional properties: path',
        ]);
    });

    test('fails an `elementType` that the loader does not know', () => {
        const errors = bundleErrors([{ elementType: 'Mechanics', pathOrUrl: 'old.json' }]);
        assert.deepStrictEqual(errors, [
            '/0/elementType must be equal to one of the allowed values',
        ]);
    });

    test('fails an object, which is not a list', () => {
        assert.deepStrictEqual(bundleErrors({ pathOrUrl: 'mine.json' }), ['/ must be array']);
    });

    test('is for the files that "Create Bundle Dataset" saves, by their ending', () => {
        assert.strictEqual(
            fileMatchOf('./json-schemas/custom-datasets-bundle.schema.json'),
            `*${BUNDLE_ENDING}`
        );
    });

    test("names the `elementType` and `source` of the setting's entries", () => {
        const setting =
            packageJson.contributes.configuration.properties['MythicScribe.customDatasets'];
        const { properties } = bundleSchema.items;
        assert.deepStrictEqual(
            properties.elementType.enum,
            setting.items.properties.elementType.enum
        );
        assert.deepStrictEqual(properties.source.enum, setting.items.properties.source.enum);
    });
});

// As SchemaStore's positive and negative tests: `pnpm run scripts` checks the samples in
// test/fixtures/datasets/, by the ending of their names.
suite('The samples of the schemas for authors', () => {
    test('each good sample fits its schema, and each bad one does not', () => {
        assert.deepStrictEqual(schemaSampleErrors(), []);
    });

    test('two of them are the examples of the page wiki/Custom-Datasets.md', () => {
        const read = (file: string) => fs.readFileSync(path.join(checkoutRoot(), file), 'utf8');
        const section = read('wiki/Custom-Datasets.md');
        const examples = [...section.matchAll(/^```json\r?\n(.*?)^```/gms)];
        const samples = ['readme-example', 'readme-object-types'];
        assert.strictEqual(examples.length, samples.length);
        samples.forEach((name, index) => {
            const { $schema: _schema, ...sample } = JSON.parse(
                read(`test/fixtures/datasets/good/${name}.mythicdatasets.json`)
            ) as Record<string, unknown>;
            assert.deepStrictEqual(sample, JSON.parse(examples[index][1]), name);
        });
    });

    test('names a good sample that does not fit, and a bad one that does', () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'author-schemas-'));
        try {
            fs.mkdirSync(path.join(folder, 'good'));
            fs.mkdirSync(path.join(folder, 'bad'));
            fs.writeFileSync(path.join(folder, 'good', 'list.mythicdatasets.json'), '[]');
            fs.writeFileSync(path.join(folder, 'bad', 'empty.mythicbundle.json'), '[]');
            const errors = schemaSampleErrors(folder);
            assert.strictEqual(errors.length, 2);
            assert.match(errors[0], /bad[\\/]empty\.mythicbundle\.json fits/);
            assert.match(
                errors[1],
                /good[\\/]list\.mythicdatasets\.json does not fit.*\n\/ must be object/
            );
        } finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});
