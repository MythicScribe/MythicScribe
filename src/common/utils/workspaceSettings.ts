import * as vscode from 'vscode';

/**
 * Whether VS Code has Workspace settings to write to: not with no folder open. A saved
 * `.code-workspace` with no folders has them, in its file, so this is not `!workspaceFolders?.length`.
 */
export function hasWorkspaceSettings(): boolean {
    return vscode.workspace.workspaceFolders !== undefined;
}
