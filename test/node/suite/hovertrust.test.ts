import * as assert from 'assert';

import * as vscode from 'vscode';
import { URI } from 'vscode-uri';

import {
    getHoverForFileElement,
    hoverProvider,
} from '../../../src/common/cursorLocationActions/providers/hoverprovider';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { nodeStore } from '../../../src/common/providers/nodeStoreProvider';
import { ObjectTypes } from '../../../src/core/datasets/objectTypes';
import { convertSchema } from '../../../src/core/datasets/schemaConversion';
import { setSettings } from '../../../src/core/settings';
import {
    hoverProviderOf,
    newFile,
    useEditorDatasets,
    useShippedDatasets,
} from '../editorProviders';
import { getNodeFileType } from '../../../src/core/datasets/datasetsInUse';

/** A metaskill file of these tests, whose Lambda Mechanic the hover reads in the extension's store. */
const lambdaUri = URI.file('/srv/MythicMobs/Skills/hovertrust.yml').toString();

// A plugin of these tests only, so that new data cannot change what they check.
const PLUGIN = 'HoverTrust';
const COMMAND = 'workbench.action.quickOpen';
/** A link that runs an editor command when clicked, if its Markdown lets it. */
const LINK = `[x](command:${COMMAND})`;

/** Whether a click on the link of the Markdown runs its command. */
function runsTheCommand(markdown: vscode.MarkdownString): boolean {
    const trust = markdown.isTrusted;
    return trust === true || (typeof trust === 'object' && trust.enabledCommands.includes(COMMAND));
}

/** The Markdown of a hover, of which there is one. */
function markdownOf(hover: vscode.Hover | null | undefined): vscode.MarkdownString {
    assert.ok(hover, 'no hover');
    assert.strictEqual(hover.contents.length, 1);
    const [content] = hover.contents;
    assert.ok(content instanceof vscode.MarkdownString, 'the hover is no MarkdownString');
    return content;
}

/** The Markdown of the hover at the `|` in the text of a mob file. */
async function hoverAt(textWithCursor: string): Promise<vscode.MarkdownString> {
    const offset = textWithCursor.indexOf('|');
    const document = await newFile(
        textWithCursor.slice(0, offset) + textWithCursor.slice(offset + 1)
    );
    return markdownOf(
        await hoverProviderOf(hoverProvider).provideHover(
            document,
            document.positionAt(offset),
            new vscode.CancellationTokenSource().token
        )
    );
}

// Dataset text is not only ours: a Custom dataset, or a metaskill's `@mechanic` comment, may hold
// a `command:` link. No hover writes one of its own, so none trusts its Markdown.
suite('Hovers do not trust the Datasets', () => {
    suiteSetup(() => {
        setSettings(extensionSettings);
        useEditorDatasets({
            objects: {
                mechanic: {
                    [PLUGIN]: [
                        {
                            class: `${PLUGIN}Mechanic`,
                            name: ['trustme'],
                            description: `Opens ${LINK}`,
                            link: '',
                            attributes: [
                                {
                                    name: ['power'],
                                    description: `Opens ${LINK}`,
                                    default_value: '',
                                },
                            ],
                        },
                    ],
                },
            },
        });
    });
    suiteTeardown(() => useShippedDatasets());

    teardown(() => nodeStore.forgetDocument(lambdaUri));

    test("a mechanic's hover does not run the command of a link in its description", async () => {
        const markdown = await hoverAt('Zed:\n  Skills:\n  - trust|me{power=1}');
        assert.ok(markdown.value.includes(LINK), markdown.value);
        assert.ok(!runsTheCommand(markdown));
    });

    test("the mechanic's hover still shows HTML", async () => {
        const markdown = await hoverAt('Zed:\n  Skills:\n  - trust|me{power=1}');
        assert.strictEqual(markdown.supportHtml, true);
    });

    test("an attribute's hover does not run the command of a link in its description", async () => {
        const markdown = await hoverAt('Zed:\n  Skills:\n  - trustme{pow|er=1}');
        assert.match(markdown.value, /Attribute/);
        assert.ok(markdown.value.includes(LINK), markdown.value);
        assert.ok(!runsTheCommand(markdown));
    });

    test("an Option's hover does not run the command of a link in its description", () => {
        const schema = convertSchema(
            PLUGIN,
            { Interval: { type: 'integer', description: `Opens ${LINK}` } },
            { getSchema: () => ({}), getEnum: () => undefined, objectTypes: new ObjectTypes({}) }
        );
        const markdown = markdownOf(getHoverForFileElement('Interval', schema.Interval));
        assert.ok(markdown.value.includes(LINK), markdown.value);
        assert.ok(!runsTheCommand(markdown));
    });

    test("a Lambda Mechanic's hover does not run the command of a link in its @mechanic comment", async () => {
        // The hover reads the Lambda Mechanics in the extension's store.
        nodeStore.replaceDocument(
            lambdaUri,
            getNodeFileType(lambdaUri)!,
            [
                '# @mechanic',
                `# Opens ${LINK}`,
                `# @param {number} power Opens ${LINK}`,
                'TrustStrike:',
                '  Skills:',
                '  - damage{amount=<skill.power>}',
                '',
            ].join('\n')
        );

        const markdown = await hoverAt('Zed:\n  Skills:\n  - skill:Trust|Strike{power=1}');
        assert.ok(markdown.value.includes(LINK), markdown.value);
        assert.ok(!runsTheCommand(markdown));
    });
});
