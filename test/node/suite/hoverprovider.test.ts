import * as assert from 'assert';

import * as vscode from 'vscode';

import { hoverProvider } from '../../../src/common/cursorLocationActions/providers/hoverprovider';
import { extensionSettings } from '../../../src/common/providers/configProvider';
import { type ExternalTool } from '../../../src/core/datasets/types/generated';
import { setSettings } from '../../../src/core/settings';
import { splitCursor } from '../../core/cursorMarker';
import {
    hoverProviderOf,
    newFile,
    useEditorDatasets,
    useShippedDatasets,
} from '../editorProviders';

// A plugin of these tests only, so that new data cannot change what they check.
const PLUGIN = 'HoverProvider';
const COMMAND = 'workbench.action.quickOpen';
/** A link that runs an editor command when clicked, if its Markdown lets it. */
const LINK = `[x](command:${COMMAND})`;

/** A tool of these tests, whose one Tool hook previews a Text from its hover. */
const tool: ExternalTool = {
    name: 'Zzz Wiring',
    author: 'Zzz',
    url: 'https://zzz.example/',
    description: '',
    hooks: [
        {
            name: 'preview',
            form: 'hover',
            title: 'Open in Zzz Wiring',
            shown: true,
            match: { text: true },
            query: { input: { value: true } },
        },
    ],
};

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
    assert.ok(hover, 'no hover');
    return { hover, document };
}

/** The Markdown of each content of a hover. */
function markdownOf(hover: vscode.Hover): vscode.MarkdownString[] {
    return hover.contents.map((content) => {
        assert.ok(content instanceof vscode.MarkdownString, 'a content is no MarkdownString');
        return content;
    });
}

/** Whether a click on the link of the Markdown runs its command. */
function runsTheCommand(markdown: vscode.MarkdownString): boolean {
    const trust = markdown.isTrusted;
    return trust === true || (typeof trust === 'object' && trust.enabledCommands.includes(COMMAND));
}

// What the hover says is `hoverAt`'s (test/core/suite/hover.test.ts): the provider only converts it.
suite('The hover provider', () => {
    suiteSetup(() => {
        setSettings(extensionSettings);
        useEditorDatasets({
            objects: {
                mechanic: {
                    [PLUGIN]: [
                        {
                            class: `${PLUGIN}Mechanic`,
                            name: ['wiresay'],
                            description: `Opens ${LINK}`,
                            link: '',
                            attributes: [
                                {
                                    name: ['message', 'm'],
                                    text: true,
                                    description: '',
                                    default_value: '',
                                },
                            ],
                        },
                    ],
                },
            },
            externalTools: [tool],
        });
    });
    suiteTeardown(() => useShippedDatasets());

    test('hands VS Code the Markdown of hoverAt, with HTML when told, over its range, trusting none', async () => {
        const mechanic = await hoverAt('Zed:\n  Skills:\n  - wire|say{m=Hi}');
        const [description, ...more] = markdownOf(mechanic.hover);
        assert.deepStrictEqual(more, []);
        assert.ok(description.value.includes(LINK), description.value);
        assert.strictEqual(description.supportHtml, true);
        assert.ok(!runsTheCommand(description));

        const value = await hoverAt('Zed:\n  Skills:\n  - wiresay{m=H|i}');
        const [link] = markdownOf(value.hover);
        assert.match(link.value, /^\[Open in Zzz Wiring\]\(https:\/\/zzz\.example\/\?input=Hi&/);
        assert.ok(!link.supportHtml);
        assert.ok(!runsTheCommand(link));
        assert.strictEqual(value.document.getText(value.hover.range), 'Hi');
    });
});
