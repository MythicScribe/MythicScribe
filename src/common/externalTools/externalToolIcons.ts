import * as vscode from 'vscode';
import { type ExternalToolIconFile, externalToolIconFile } from '@core/datasets/externalTools';
import { logRejection } from '@core/log';

/**
 * The files of the tools' icons in the extension's storage, which the gutter of their Marks
 * points to: each icon is written once, from its `data:` URI, so that no image is fetched as the
 * user works.
 */
export class ExternalToolIcons {
    /** The file of each icon once written; undefined while it is written, or when it cannot be. */
    private files = new Map<string, vscode.Uri | undefined>();

    /** `written` is told of each icon written, so that its Marks are drawn again. */
    constructor(
        private readonly folder: vscode.Uri,
        private readonly written: () => void
    ) {}

    /**
     * The file of the icon, once written. Undefined until then, and for an icon that does not
     * decode to a PNG or an SVG: its Marks have no icon.
     */
    fileOf(icon: string): vscode.Uri | undefined {
        if (this.files.has(icon)) {
            return this.files.get(icon);
        }
        this.files.set(icon, undefined);
        const file = externalToolIconFile(icon);
        if (file) {
            logRejection(this.write(icon, file), "Couldn't write the icon of an External tool");
        }
        return undefined;
    }

    private async write(icon: string, { name, bytes }: ExternalToolIconFile): Promise<void> {
        const uri = vscode.Uri.joinPath(this.folder, name);
        await vscode.workspace.fs.createDirectory(this.folder);
        await vscode.workspace.fs.writeFile(uri, bytes);
        this.files.set(icon, uri);
        this.written();
    }
}
