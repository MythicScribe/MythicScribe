import * as assert from 'assert';

import {
    getExternalTools,
    setExternalTools,
    externalToolIconFile,
} from '../../../src/core/datasets/externalTools';
import { parsePublishedDatasets } from '../../../src/core/datasets/publishedDatasets';
import { type ExternalTool } from '../../../src/core/datasets/types/generated';
import { shippedDatasets } from '../shippedDatasets';
import { publishedText } from '../testDatasets';

// The External tools of a Custom dataset, read from its file, are in customdatasetshape.test.ts.
suite('External tools', () => {
    suiteTeardown(() => setExternalTools(shippedDatasets().externalTools));

    const tool = (name: string): ExternalTool => ({
        name,
        author: 'Zzz',
        url: 'https://tool.example/',
        description: `What ${name} does`,
    });

    test('a Published datasets file with no externalTools has no External tool', () => {
        setExternalTools([tool('zzzbefore')]);

        setExternalTools(parsePublishedDatasets(publishedText({})).datasets.externalTools);

        assert.deepStrictEqual(getExternalTools(), []);
    });

    test('the built-in External tools are in use in their order, each with its Tool hooks', () => {
        const hooked: ExternalTool = {
            ...tool('zzzhooked'),
            hooks: [
                {
                    name: 'preview',
                    form: 'hover',
                    title: 'Open in zzzhooked',
                    shown: true,
                    match: { text: true },
                    query: { input: { value: true } },
                },
            ],
        };
        const published = parsePublishedDatasets(
            publishedText({ externalTools: [tool('zzzfirst'), hooked] })
        );

        setExternalTools(published.datasets.externalTools);

        assert.deepStrictEqual(getExternalTools(), [tool('zzzfirst'), hooked]);
    });

    suite('the icon of an External tool', () => {
        /** The 8 bytes that every PNG starts with, and one more, in base64. */
        const PNG = 'data:image/png;base64,iVBORw0KGgoA';
        const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

        test('a PNG in base64 is the file of its bytes, named for the icon', () => {
            const file = externalToolIconFile(PNG);

            assert.match(file?.name ?? '', /^\w+\.png$/);
            assert.deepStrictEqual([...(file?.bytes ?? [])], [137, 80, 78, 71, 13, 10, 26, 10, 0]);
        });

        test('an SVG, in base64 or escaped as a URL, is the file of its text', () => {
            const decoded = (icon: string) =>
                new TextDecoder().decode(externalToolIconFile(icon)?.bytes);

            assert.strictEqual(decoded(`data:image/svg+xml;base64,${btoa(SVG)}`), SVG);
            assert.strictEqual(decoded(`data:image/svg+xml,${encodeURIComponent(SVG)}`), SVG);
            assert.strictEqual(decoded(`data:image/svg+xml;utf8,${SVG}`), SVG);
            assert.match(
                externalToolIconFile(`data:image/svg+xml,${SVG}`)?.name ?? '',
                /^\w+\.svg$/
            );
        });

        test('one icon is always one file, and two icons two', () => {
            assert.strictEqual(externalToolIconFile(PNG)?.name, externalToolIconFile(PNG)?.name);
            assert.notStrictEqual(
                externalToolIconFile(PNG)?.name,
                externalToolIconFile(`${PNG}A`)?.name
            );
        });

        test('an icon that does not decode to a PNG or an SVG has no file', () => {
            for (const icon of [
                'https://tool.example/icon.png',
                'data:image/png;base64,!!!',
                'data:image/png;base64,aGVsbG8=',
                'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
                'data:image/svg+xml,%E0%A4%A',
                'data:image/svg+xml,<html></html>',
                'data:image/png,iVBORw0KGgoA',
            ]) {
                assert.strictEqual(externalToolIconFile(icon), undefined, icon);
            }
        });
    });
});
