import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import {
    addNewLinesInInlineMetaskills,
    type Comment,
    getFormatter,
    tokenizeComments,
} from '../../../src/common/formatter/formatter';
import { getLogger } from '../../../src/common/providers/loggerProvider';
import { setLogger } from '../../../src/core/log';
import { assertQuick, blankRows } from '../../core/quick';
import { formatterOf, newFile, useEditorDatasets, useShippedDatasets } from '../editorProviders';

/** The text with its comments taken out, by row, and the comments taken out. */
function tokenize(...rows: string[]): { rows: string[]; comments: Comment[] } {
    const comments: Comment[] = [];
    const text = tokenizeComments({ text: rows.join('\n'), comments });
    return { rows: text.split('\n'), comments };
}

/** The rows of the text once each mechanic and attribute of an inline metaskill has its own. */
function splitInline(...rows: string[]): string[] {
    return addNewLinesInInlineMetaskills({ text: rows.join('\n') }).split('\n');
}

suite('Formatting a document', () => {
    let log: sinon.SinonSpy;

    suiteSetup(() => useEditorDatasets());
    suiteTeardown(() => useShippedDatasets());

    setup(() => {
        log = sinon.spy(getLogger(), 'log');
        setLogger(getLogger());
    });
    teardown(() => sinon.restore());

    /** The rows of a mob file once it is formatted. Fails if the formatter shows a message. */
    async function format(...rows: string[]): Promise<string[]> {
        const document = await newFile(rows.join('\n'));
        const formatter = formatterOf(getFormatter);
        const { token } = new vscode.CancellationTokenSource();
        // The formatter answers at once, so a message between the two lines is its own, and not one
        // of the extension that starts beside the tests.
        const messages = (
            ['showInformationMessage', 'showWarningMessage', 'showErrorMessage'] as const
        ).map((method) => sinon.stub(vscode.window, method).resolves());
        const answer = formatter.provideDocumentFormattingEdits(
            document,
            { tabSize: 2, insertSpaces: true },
            token
        );
        const shown = messages.flatMap((message) => message.args);
        messages.forEach((message) => message.restore());
        assert.deepStrictEqual(shown, []);
        const edits = await answer;
        const edit = new vscode.WorkspaceEdit();
        edit.set(document.uri, edits ?? []);
        await vscode.workspace.applyEdit(edit);
        return document.getText().split(/\r?\n/);
    }

    /** Fails unless the rows come back as they were, with a warning in the log and no message. */
    async function staysAsItWas(rows: string[], warning: RegExp) {
        assert.deepStrictEqual(await format(...rows), rows);
        const warnings = log
            .getCalls()
            .filter(({ args }) => args[1] === vscode.LogLevel.Warning)
            .map(({ args }) => String(args[0]));
        assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        assert.match(warnings[0], warning);
    }

    test('a file whose layout is off is formatted, and still says the same', async () => {
        assert.deepStrictEqual(
            await format(
                'Zed:',
                '    Type: ZOMBIE # the base mob',
                '    Skills:',
                '    - skill{s=[ - delay 5; - damage{a=1} @target ]} @self',
                '    - message{m="Wave #1"} @self'
            ),
            [
                'Zed:',
                '  Type: ZOMBIE # the base mob',
                '  Skills:',
                '  - skill{',
                '      s=[',
                '        - delay 5;',
                '        - damage{a=1} @target',
                '      ]} @self',
                '  - message{m="Wave #1"} @self',
                '',
            ]
        );
    });

    test('a `#` in a text in quotes, above another entry, leaves the file as it was', async () => {
        await staysAsItWas(
            [
                'Zed:',
                '  Skills:',
                `  - 'message{m="Wave #1 starts"} @self'`,
                '  - damage{a=1} @target',
                '  Options:',
                '    MovementSpeed: 0.2',
            ],
            /^Not formatted: .+, row 4: the server could not load it any more$/
        );
    });

    test('a lone bracket in a text, above another entry, leaves the file as it was', async () => {
        await staysAsItWas(
            [
                'Zed:',
                '  Skills:',
                '  - message{m=:[} @self',
                '  - damage{a=1} @target',
                '  Health: 20',
            ],
            /^Not formatted: .+, row 3: the server could not load it any more$/
        );
    });

    test('a file that the server cannot load stays as it was', async () => {
        await staysAsItWas(
            ['Zed:', '    Display: "Zed" the mob', '    Health:    20   '],
            /^Not formatted: .+, row 2: the server cannot load it/
        );
    });

    test('a key written twice, or a list level with its key, shows no message', async () => {
        await format('Zed:', '  Health: 20', '  Health: 30');
        await format('Zed:', '  Variables:', '    Peace: [', '    "', '    - a', '    "', '    ]');
    });
});

// The steps of the formatter read plain text: no document, no editor.
suite('Formatter', () => {
    suite('Comments', () => {
        test('each comment of a file is kept, with its indent', () => {
            const comment = '#__MYTHICSCRIBE_COMMENT__';
            const inline = '__MYTHICSCRIBE_INLINECOMMENT__';
            assert.deepStrictEqual(
                tokenize(
                    '# A mob that summons minions',
                    'Zed:',
                    '  Type: ZOMBIE # the base mob',
                    '  Health: 20',
                    '',
                    '    # an indented comment',
                    '  Skills: # its skills',
                    '  - message{m="#1"} @self',
                    '  - skill{s=Fireball} @target #  spaced',
                    '#no space'
                ),
                {
                    rows: [
                        ` ${comment}`,
                        'Zed:',
                        `  Type: ZOMBIE${inline}`,
                        '  Health: 20',
                        '',
                        ` ${comment}`,
                        `  Skills${inline}:`,
                        '  - message{m="#1"} @self',
                        `  - skill{s=Fireball} @target${inline}`,
                        ` ${comment}`,
                    ],
                    comments: [
                        {
                            text: '# A mob that summons minions',
                            indent: 0,
                            inline: false,
                            inlinekey: false,
                        },
                        { text: ' # the base mob', indent: 1, inline: true, inlinekey: false },
                        {
                            text: '    # an indented comment',
                            indent: 4,
                            inline: false,
                            inlinekey: false,
                        },
                        { text: ' # its skills', indent: 1, inline: true, inlinekey: true },
                        { text: ' #  spaced', indent: 1, inline: true, inlinekey: false },
                        { text: '#no space', indent: 0, inline: false, inlinekey: false },
                    ],
                }
            );
        });

        test('a file of 50,000 blank rows, or a row of 50,000 spaces, is read at once', () => {
            assertQuick(() => tokenize(blankRows));
            assertQuick(() => tokenize(' '.repeat(50_000)));
        });
    });

    suite('Inline metaskills', () => {
        test('each mechanic and attribute of an inline metaskill gets its own row', () => {
            assert.deepStrictEqual(
                splitInline(
                    'Combo:',
                    '  Skills:',
                    '  - skill{s=[ - delay 5; - message{m="__MYTHICSCRIBE_QUOTED_STRING__"} @self ]} @self',
                    '  - projectile{onTick=[ - effect:particles{p=flame} @origin ];onHit=[ - damage{a=5} ]} @target',
                    '  - skill{s=[',
                    '    - delay 2',
                    '    ]; sync=true} @self',
                    ''
                ),
                [
                    'Combo:',
                    '  Skills:',
                    '  - skill{',
                    's=[',
                    '- delay 5; ',
                    '- message{m="__MYTHICSCRIBE_QUOTED_STRING__"} @self',
                    ']} @self',
                    '  - projectile{',
                    'onTick=[',
                    '- effect:particles{p=flame} @origin',
                    '];',
                    'onHit=[',
                    '- damage{a=5}',
                    ']} @target',
                    '  - skill{',
                    's=[',
                    '- delay 2',
                    '];',
                    'sync=true} @self',
                    '',
                ]
            );
        });

        test('a file of 50,000 blank rows is split at once', () => {
            assertQuick(() => splitInline(`a${blankRows}`));
        });

        test('a row of 50,000 letters is split at once', () => {
            assertQuick(() => splitInline('a'.repeat(50_000)));
        });
    });
});
