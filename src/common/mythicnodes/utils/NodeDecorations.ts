import * as vscode from 'vscode';
import { ExternalToolIcons } from '@common/externalTools/externalToolIcons';
import { scribeCodeLensProvider } from '@common/providers/codeLensProvider';
import { fromVsUri, toVsRange } from '@common/utils/vscodeValues';
import { nodeStore } from '@common/providers/nodeStoreProvider';

import type { NodeMark } from '../../../core/mythicnodes/readNodes';
import type { DecorationKind } from '../../../core/packageData';

/**
 * Draws the marks of the document store in the editors. It keeps no marks of its own. The kinds
 * of `decorationOptions` are drawn as the registry says; a Tool hook's Mark, whose kind comes from
 * the data, is drawn as its tool's icon in the gutter, when it has one that decodes.
 */
class NodeDecorations {
    private types = new Map<DecorationKind, vscode.TextEditorDecorationType>();
    /** The decorations of the tools' icons, by the URI of the file of each. */
    private iconTypes = new Map<string, vscode.TextEditorDecorationType>();
    private icons?: ExternalToolIcons;

    registry: Record<DecorationKind, vscode.DecorationRenderOptions> = {
        delayTracking: {
            after: {
                color: 'gray',
                margin: '0 0 0 1em',
            },
        },
        createMetaskillDocumentation: {
            gutterIconPath: undefined,
            gutterIconSize: 'contain',
        },
    };

    public addContext(context: vscode.ExtensionContext) {
        this.icons = new ExternalToolIcons(
            vscode.Uri.joinPath(context.globalStorageUri, 'toolIcons'),
            drawMarks
        );
        context.subscriptions.push({
            dispose: () =>
                [...this.types.values(), ...this.iconTypes.values()].forEach((type) =>
                    type.dispose()
                ),
        });
    }

    /** Draws the marks of the editor's document that the settings turn on, and only those. */
    public draw(editor: vscode.TextEditor) {
        const marks = nodeStore.shownMarksOf(fromVsUri(editor.document.uri));
        for (const kind of Object.keys(this.registry) as DecorationKind[]) {
            const shown = marks.filter((mark) => mark.kind === kind);
            if (shown.length === 0 && !this.types.has(kind)) {
                continue;
            }
            editor.setDecorations(
                this.typeOf(kind),
                shown.map(({ range, after }) => ({
                    range: toVsRange(range),
                    renderOptions: after ? { after: { contentText: after } } : undefined,
                }))
            );
        }
        this.drawIcons(editor, marks);
    }

    /** Draws the icon of each Tool hook's Mark whose tool has one written to the storage. */
    private drawIcons(editor: vscode.TextEditor, marks: readonly NodeMark[]) {
        const ranges = new Map<string, vscode.Range[]>();
        for (const mark of marks) {
            const icon = mark.kind === 'toolHook' ? mark.toolHook.icon : undefined;
            const file = icon === undefined ? undefined : this.icons?.fileOf(icon)?.toString();
            if (file) {
                ranges.set(file, [...(ranges.get(file) ?? []), toVsRange(mark.range)]);
            }
        }
        for (const file of new Set([...this.iconTypes.keys(), ...ranges.keys()])) {
            editor.setDecorations(this.iconTypeOf(file), ranges.get(file) ?? []);
        }
    }

    private iconTypeOf(file: string): vscode.TextEditorDecorationType {
        let type = this.iconTypes.get(file);
        if (!type) {
            type = vscode.window.createTextEditorDecorationType({
                gutterIconPath: vscode.Uri.parse(file),
                gutterIconSize: 'contain',
            });
            this.iconTypes.set(file, type);
        }
        return type;
    }

    private typeOf(kind: DecorationKind): vscode.TextEditorDecorationType {
        let type = this.types.get(kind);
        if (!type) {
            type = vscode.window.createTextEditorDecorationType(this.registry[kind]);
            this.types.set(kind, type);
        }
        return type;
    }
}

export const nodeDecorations = new NodeDecorations();

/** Draws the marks in every visible editor, and asks for the CodeLenses again. */
export function drawMarks() {
    for (const editor of vscode.window.visibleTextEditors) {
        nodeDecorations.draw(editor);
    }
    scribeCodeLensProvider.refresh();
}
