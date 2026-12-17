import * as vscode from 'vscode';
import { type AddedParameters, outgoingUrl, type ShownAt } from '@core/outgoingUrls';

/**
 * The extension's one way out to the web: opens in the browser the URL that `outgoingUrl` makes
 * of `url`, tagged as shown at `shownAt`.
 */
export function openUrl(
    url: string,
    shownAt: ShownAt,
    parameters?: AddedParameters
): Thenable<boolean> {
    const target = outgoingUrl(url, shownAt, parameters);
    // VS Code opens a string as it is. A Uri reaches the browser as
    // `encodeURI(uri.toString(true))`, which unescapes what `outgoingUrl` escaped, such as the
    // `%26` of a `&` inside a value.
    return vscode.env.openExternal(target as unknown as vscode.Uri);
}
