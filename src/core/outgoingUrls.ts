/** Names and values, each escaped on its own when it goes into a URL. */
export type UrlParameters = Readonly<Record<string, string>>;

/**
 * Where a URL is shown, which its tags tell the site it goes to: the feature it is in
 * (`utm_campaign`) and where the click was (`utm_content`). Lowercase, as analytics tells cases
 * apart.
 */
export type ShownAt = {
    campaign: 'wiki' | 'tools' | 'notification';
    content: 'hover' | 'completion' | 'command' | 'button';
};

/**
 * Whether a URL goes to a site that MythicScribe runs itself, which gets no tags: its GitHub
 * account, over `http:` or `https:`, with or without `www.`, in any case.
 */
function isOwnSite(url: string): boolean {
    if (!URL.canParse(url)) {
        return false;
    }
    const { hostname, pathname } = new URL(url);
    return (
        ['github.com', 'www.github.com'].includes(hostname) &&
        pathname.split('/')[1].toLowerCase() === 'mythicscribe'
    );
}

function joined(parameters: UrlParameters): string {
    return Object.entries(parameters)
        .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
        .join('&');
}

/** The name of a `name=value` pair as written in a URL, unescaped where it can be. */
function nameOfPair(pair: string): string {
    const name = pair.split('=', 1)[0];
    try {
        return decodeURIComponent(name);
    } catch {
        return name;
    }
}

function tagsFor(url: string, shownAt: ShownAt): UrlParameters {
    if (isOwnSite(url)) {
        return {};
    }
    return {
        utm_source: 'mythicscribe',
        utm_medium: 'referral',
        utm_campaign: shownAt.campaign,
        utm_content: shownAt.content,
    };
}

/**
 * The URL that the extension sends to a site it does not run: `url` with `query`, then the tags
 * of where it is shown, after its own query and before its anchor. A pair of its own query that
 * either names again is left out, so that no tag is doubled. `anchor`, when it has parameters,
 * makes the anchor `#?name=value&…`, in place of the URL's own. A URL to MythicScribe's own
 * GitHub gets no tags. Nothing is added for what is empty: no bare `?`, no `#?`.
 */
export function outgoingUrl(
    url: string,
    shownAt: ShownAt,
    parameters: { query?: UrlParameters; anchor?: UrlParameters } = {}
): string {
    const query = { ...parameters.query, ...tagsFor(url, shownAt) };
    const anchorStart = url.indexOf('#');
    const beforeAnchor = anchorStart === -1 ? url : url.slice(0, anchorStart);
    const ownAnchor = anchorStart === -1 ? '' : url.slice(anchorStart);
    const queryStart = beforeAnchor.indexOf('?');
    const path = queryStart === -1 ? beforeAnchor : beforeAnchor.slice(0, queryStart);
    const pairs = (queryStart === -1 ? '' : beforeAnchor.slice(queryStart + 1))
        .split('&')
        .filter((pair) => pair !== '' && !Object.hasOwn(query, nameOfPair(pair)));
    if (Object.keys(query).length > 0) {
        pairs.push(joined(query));
    }
    const anchorParameters = parameters.anchor ?? {};
    const anchor =
        Object.keys(anchorParameters).length > 0 ? `#?${joined(anchorParameters)}` : ownAnchor;
    return `${path}${pairs.length > 0 ? `?${pairs.join('&')}` : ''}${anchor}`;
}

/**
 * A Markdown link: a `!` if it is an image, then `[text](`, with one level of brackets inside the
 * text, so that an image can be one; then an `http:` or `https:` URL, with one level of
 * parentheses inside it, as `Grade_(slope)`; then an optional title, and the `)`.
 */
const MARKDOWN_LINK =
    /(!?)(\[(?:[^[\]]|\[[^[\]]*\])*\]\(\s*)(https?:\/\/(?:[^\s()]|\([^\s()]*\))+)(\s+(?:"[^"]*"|'[^']*'))?(\s*\))/gi;

/**
 * Markdown that a hover or a completion's documentation shows, with the URL of each of its links
 * made by `outgoingUrl`, in the campaign `wiki` (every such link belongs to that feature, whatever
 * its site). A link is the target of `[text](url)` with an `http:` or `https:` URL. An image,
 * `![alt](url)` or `<img src>`, is not one: it loads without a click.
 */
export function outgoingMarkdown(markdown: string, content: 'hover' | 'completion'): string {
    return markdown.replaceAll(
        MARKDOWN_LINK,
        (link, image: string, opening: string, url: string, title = '', closing: string) =>
            image === ''
                ? `${opening}${outgoingUrl(url, { campaign: 'wiki', content })}${title}${closing}`
                : link
    );
}
