import * as vscode from 'vscode';
import { getLogger } from '@core/log';
import { openUrl } from '@common/utils/openUrl';
import { datasetsInUse } from '@core/datasets/datasetsInUse';

/**
 * "Open External Tool": a list of the External tools of the Datasets, each with its name, its
 * author and its description, and the one picked opened in the browser, tagged as opened from the
 * command. With no tool loaded, it says so.
 */
export async function openExternalTool(): Promise<void> {
    const tools = datasetsInUse().externalTools;
    if (tools.length === 0) {
        getLogger().info('No External tool is loaded: the Datasets have none.');
        return;
    }
    const picked = await vscode.window.showQuickPick(
        tools.map((tool) => ({
            label: tool.name,
            description: `by ${tool.author}`,
            detail: tool.description,
            url: tool.url,
        })),
        { placeHolder: 'The External tool to open', matchOnDescription: true, matchOnDetail: true }
    );
    if (picked) {
        await openUrl(picked.url, { campaign: 'tools', content: 'command' });
    }
}
