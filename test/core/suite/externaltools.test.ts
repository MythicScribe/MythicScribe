import * as assert from 'assert';

import { getExternalTools, setExternalTools } from '../../../src/core/datasets/externalTools';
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
});
