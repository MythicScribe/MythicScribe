import * as assert from 'assert';

import * as vscode from 'vscode';

import { hoverProvider } from '../../../src/common/cursorLocationActions/providers/hoverprovider';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { setExternalTools } from '../../../src/core/datasets/externalTools';
import { ScribeMechanicHandler } from '../../../src/core/datasets/ScribeMechanic';
import { type ExternalTool } from '../../../src/core/datasets/types/generated';
import { setSettings } from '../../../src/core/settings';
import { splitCursor } from '../../core/cursorMarker';
import {
    shippedDatasets,
    useShippedFileTypes,
    useShippedObjectTypes,
} from '../../core/shippedDatasets';
import { hoverProviderOf, mobSkillKeys, newFile, withKey } from '../editorProviders';

/** A tool of these tests, whose one Tool hook previews a Text from its hover. */
const tool: ExternalTool = {
    name: 'Zzz Preview',
    author: 'Zzz',
    url: 'https://zzz.example/',
    description: '',
    hooks: [
        {
            name: 'preview',
            form: 'hover',
            title: 'Open in Zzz Preview',
            shown: true,
            match: { text: true },
            query: { input: { value: true } },
        },
    ],
};

/** The URL that the Tool hook opens with `Hi`. */
const URL_OF_HI =
    'https://zzz.example/?input=Hi&utm_source=mythicscribe&utm_medium=referral&utm_campaign=tools&utm_content=hover';

/** The hover at the `|` in the text of a mob file, and the document. */
async function hoverAt(textWithCursor: string) {
    const { text, offset } = splitCursor(textWithCursor);
    const document = await newFile(text);
    // By row and column, not by offset: the document may end its rows with `\r\n`.
    const before = text.substring(0, offset).split('\n');
    const hover = await hoverProviderOf(hoverProvider).provideHover(
        document,
        new vscode.Position(before.length - 1, before[before.length - 1].length),
        new vscode.CancellationTokenSource().token
    );
    return { hover, document };
}

/** The Markdown of each content of a hover. */
function markdownOf(hover: vscode.Hover | null | undefined): vscode.MarkdownString[] {
    assert.ok(hover, 'no hover');
    return hover.contents.map((content) => {
        assert.ok(content instanceof vscode.MarkdownString, 'a content is no MarkdownString');
        return content;
    });
}

const settings = () => vscode.workspace.getConfiguration('MythicScribe');

suite('Tool hooks in a hover', () => {
    withKey(mobSkillKeys, 'Skills');
    suiteSetup(() => {
        useShippedFileTypes();
        useShippedObjectTypes();
        setSettings(extensionSettings);
        ScribeMechanicHandler.registry.mechanic.addMechanic({
            plugin: 'MythicMobs',
            class: 'ZzzSay',
            name: ['zzzsay'],
            description: 'Says a text',
            link: '',
            attributes: [
                { name: ['message', 'm'], text: true, description: 'The text', default_value: '' },
                { name: ['times'], description: 'How often', default_value: '1' },
            ],
        });
        setExternalTools([tool]);
    });
    suiteTeardown(async () => {
        setExternalTools(shippedDatasets().externalTools);
        ScribeMechanicHandler.replaceRegistries();
        await settings().update('toolHooks', undefined, vscode.ConfigurationTarget.Global);
    });

    test('a Text value has a hover with the link of the Tool hook, over the value', async () => {
        const { hover, document } = await hoverAt('Zed:\n  Skills:\n  - zzzsay{m=H|i} @self');

        const [markdown, ...more] = markdownOf(hover);
        assert.deepStrictEqual(more, []);
        assert.strictEqual(markdown.value, `[Open in Zzz Preview](${URL_OF_HI})`);
        assert.ok(!markdown.isTrusted);
        assert.strictEqual(document.getText(hover!.range), 'Hi');
    });

    test('a value that no Tool hook matches has no hover', async () => {
        const { hover } = await hoverAt('Zed:\n  Skills:\n  - zzzsay{m=Hi;times=|2} @self');

        assert.strictEqual(hover, undefined);
    });

    test("the hover of a Text attribute's name is the attribute's, with no link", async () => {
        const { hover } = await hoverAt('Zed:\n  Skills:\n  - zzzsay{|m=Hi} @self');

        const text = markdownOf(hover)
            .map(({ value }) => value)
            .join('\n');
        assert.match(text, /The text/);
        assert.ok(!text.includes('zzz.example'), text);
    });

    test('MythicScribe.toolHooks turns the Tool hook off and on again, from the next hover', async () => {
        await settings().update(
            'toolHooks',
            { 'Zzz Preview.preview': false },
            vscode.ConfigurationTarget.Global
        );
        assert.strictEqual((await hoverAt('Zed:\n  Skills:\n  - zzzsay{m=H|i}')).hover, undefined);

        await settings().update(
            'toolHooks',
            { 'Zzz Preview.preview': true },
            vscode.ConfigurationTarget.Global
        );
        assert.strictEqual(
            markdownOf((await hoverAt('Zed:\n  Skills:\n  - zzzsay{m=H|i}')).hover).length,
            1
        );
    });
});
