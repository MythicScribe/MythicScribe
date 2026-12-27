import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import * as oniguruma from 'vscode-oniguruma';
import * as textmate from 'vscode-textmate';

const grammarPath = path.join(__dirname, '../../../syntaxes/mythicscript.tmLanguage.json');
const tagScope = 'keyword.control.mythicscript';

/** The grammar of `syntaxes/`, read by the TextMate engine that VS Code uses. */
async function loadGrammar(): Promise<textmate.IGrammar> {
    const wasm = fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
    await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    const raw = fs.readFileSync(grammarPath, 'utf8');
    const registry = new textmate.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: (sources) => new oniguruma.OnigScanner(sources),
            createOnigString: (text) => new oniguruma.OnigString(text),
        }),
        loadGrammar: async () => textmate.parseRawGrammar(raw, grammarPath),
    });
    const grammar = await registry.loadGrammar('source.mythicscript');
    assert.ok(grammar, 'the grammar loads');
    return grammar;
}

/** The scopes of the token that starts where `part` starts in `line`. */
function scopesAt(grammar: textmate.IGrammar, line: string, part: string): string[] {
    const offset = line.indexOf(part);
    assert.notStrictEqual(offset, -1, `${part} is in ${line}`);
    const token = grammar
        .tokenizeLine(line, textmate.INITIAL)
        .tokens.find((t) => t.startIndex <= offset && offset < t.endIndex);
    assert.ok(token, `a token covers ${part}`);
    return token.scopes;
}

// `syntaxes/mythicscript.tmLanguage.json`: a comment tag is highlighted where the Link reader
// takes one (`opensCommentRow`), whatever its word.
suite('The grammar of comment tags', () => {
    let grammar: textmate.IGrammar;

    suiteSetup(async () => {
        grammar = await loadGrammar();
    });

    for (const [line, tag] of [
        ['# @mob: A', '@mob'],
        ['# @randomspawn: A, B', '@randomspawn'],
        ['# @augments: A', '@augments'],
        ['#@mobs: A', '@mobs'],
        ['  # @item: X', '@item'],
    ]) {
        test(`highlights ${tag} in "${line}"`, () => {
            assert.ok(scopesAt(grammar, line, tag).includes(tagScope));
        });
    }

    for (const [line, word] of [
        ['# mail me@example.com', '@example'],
        ['## @mob: A', '@mob'],
        ['#  @mob: A', '@mob'],
        ['# see @mob: A', '@mob'],
    ]) {
        test(`leaves ${word} plain in "${line}"`, () => {
            assert.ok(!scopesAt(grammar, line, word).includes(tagScope));
        });
    }
});

// `nameids` in `syntaxes/mythicscript.tmLanguage.json`: the key that starts a Node.
suite('The grammar of the name of a Node', () => {
    const nameScope = 'entity.name.type.class.mythicscript';
    let grammar: textmate.IGrammar;

    suiteSetup(async () => {
        grammar = await loadGrammar();
    });

    test('colours each word of a name with blanks in it', () => {
        for (const word of ['Skeleton', 'King']) {
            assert.ok(scopesAt(grammar, 'Skeleton King:', word).includes(nameScope), word);
        }
        assert.ok(scopesAt(grammar, 'Zed:', 'Zed').includes(nameScope));
    });

    test('leaves a row that is no key plain', () => {
        for (const line of ['- Skeleton King: 1', '  Skeleton King:', 'Skeleton King at 12:30']) {
            assert.ok(!scopesAt(grammar, line, 'King').includes(nameScope), line);
        }
    });
});

// `inlineCondition` and `targeters` in `syntaxes/mythicscript.tmLanguage.json`: the name after
// each sign of a condition has one scope, and `@name` alone is a targeter.
suite('The grammar of inline conditions', () => {
    const conditionScope = 'storage.type.function';
    const targeterScope = 'constant.character.escape.mythicscript';
    let grammar: textmate.IGrammar;

    suiteSetup(async () => {
        grammar = await loadGrammar();
    });

    for (const [line, name] of [
        ['- message{m=hi} @self ?health{h=>10}', 'health'],
        ['- message{m=hi} @self ?!health{h=>10}', 'health'],
        ['- message{m=hi} @self ?~health{h=>10}', 'health'],
        ['- message{m=hi} @self ?~!health{h=>10}', 'health'],
        ['- message{m=hi} @self ?@health{h=>10}', 'health'],
        ['- message{m=hi} @self ?@!health{h=>10}', 'health'],
    ]) {
        test(`colours ${name} as a condition in "${line}"`, () => {
            assert.ok(scopesAt(grammar, line, name).includes(conditionScope));
            assert.ok(!scopesAt(grammar, line, name).includes(targeterScope));
        });
    }

    for (const line of [
        '- message{m=hi} @self ?@health{h=>10}',
        '- message{m=hi} @self ?@!health{h=>10}',
    ]) {
        test(`keeps the targeter scope of @self in "${line}"`, () => {
            const scopes = scopesAt(grammar, line, 'self');
            assert.ok(scopes.includes(targeterScope));
            assert.ok(!scopes.includes(conditionScope));
        });
    }
});
