import * as vscode from 'vscode';
import * as sinon from 'sinon';

import type { Datasets } from '../../src/core/datasets/types/generated';
import { shippedFileTypes } from '../core/shippedDatasets';
import { type DatasetsToUse, useDatasets } from '../core/useDatasets';

/** The provider that a function registers through `vscode.languages`, caught instead of registered. */
function caught<P>(
    method:
        | 'registerCompletionItemProvider'
        | 'registerHoverProvider'
        | 'registerDocumentFormattingEditProvider',
    register: () => vscode.Disposable
): P {
    const stub = sinon.stub(vscode.languages, method).returns({ dispose: () => undefined });
    try {
        register();
        return stub.firstCall.args[1] as P;
    } finally {
        stub.restore();
    }
}

/** The completion provider that a function registers, caught instead of registered. */
export function completionProviderOf(
    register: () => vscode.Disposable
): vscode.CompletionItemProvider {
    return caught('registerCompletionItemProvider', register);
}

/** The hover provider that a function registers, caught instead of registered. */
export function hoverProviderOf(register: () => vscode.Disposable): vscode.HoverProvider {
    return caught('registerHoverProvider', register);
}

/** The formatter that a function registers, caught instead of registered. */
export function formatterOf(
    register: () => vscode.Disposable
): vscode.DocumentFormattingEditProvider {
    return caught('registerDocumentFormattingEditProvider', register);
}

/**
 * Puts in use these Datasets, with the shipped File types and Object types and a Schema of mobs
 * whose mechanic lines are under `Skills` alone, so that new data cannot change what a test
 * checks; then these Custom datasets.
 */
export function useEditorDatasets(
    datasets: Datasets = {},
    { custom }: Pick<DatasetsToUse, 'custom'> = {}
): void {
    useDatasets(
        {
            schemas: {
                [shippedFileTypes().mob.schema!]: {
                    Skills: { type: 'list', lines: 'mechanic', description: '' },
                },
            },
            ...datasets,
        },
        { shipped: ['fileTypes', 'objectTypes'], custom }
    );
}

/** Puts the shipped Datasets back in use, as the extension loaded them before the tests. */
export function useShippedDatasets(): void {
    useDatasets({}, { shipped: 'all' });
}

// Each test file has its own copy of this module: the run keeps their documents apart.
const run = Math.random().toString(36).slice(2);
let files = 0;

/** A new document with the text, in the Mobs folder of MythicMobs, or with no file type. Not saved. */
export async function newFile(content: string, folder = 'Mobs/'): Promise<vscode.TextDocument> {
    files++;
    const path = `/srv/MythicMobs/${folder}file-${run}-${files}.yml`;
    const document = await vscode.workspace.openTextDocument(
        vscode.Uri.from({ scheme: 'untitled', path })
    );
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(0, 0), content);
    await vscode.workspace.applyEdit(edit);
    return document;
}
