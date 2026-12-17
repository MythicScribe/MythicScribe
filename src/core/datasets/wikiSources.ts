import { getSettings } from '../settings';
import { type WikiSource } from './types/generated';

/** The Wiki sources in use: those of the built-in Datasets, with the Custom datasets' merged in. */
let inUse: InUse[] = [];

/** A Wiki source in use, and every base of its wikis made absolute once, to match links against. */
interface InUse extends WikiSource {
    bases: MatchedBase[];
}

/**
 * Puts the Wiki sources in use: the built-in ones, then those of the Custom datasets, in their
 * order (ADR 0004). The wikis of the sources of one name merge by Plugin, the later winning.
 */
export function setWikiSources(builtIn: WikiSource[], custom: WikiSource[] = []): void {
    const wikis = new Map<string, WikiSource['wikis']>();
    for (const source of [...builtIn, ...custom]) {
        wikis.set(source.name, { ...wikis.get(source.name), ...source.wikis });
    }
    inUse = [...wikis].map(([name, merged]) => ({
        name,
        wikis: merged,
        bases: Object.entries(merged).flatMap(([plugin, urls]) =>
            urls.flatMap((url) => {
                const base = absolute(url);
                return base ? [{ plugin, base }] : [];
            })
        ),
    }));
}

/** A base of a Plugin's wiki that a link starts with. */
interface MatchedBase {
    plugin: string;
    base: string;
}

/** A URL made absolute: its `..` resolved, its host in lowercase. None if it is not a URL. */
function absolute(url: string): string | undefined {
    return URL.canParse(url) ? new URL(url).href : undefined;
}

/** The longest base of a Wiki source in use that an absolute link starts with, with its Plugin. */
function matchedBase(link: string): MatchedBase | undefined {
    let matched: MatchedBase | undefined;
    for (const { bases } of inUse) {
        for (const candidate of bases) {
            if (
                link.startsWith(candidate.base) &&
                candidate.base.length > (matched?.base.length ?? 0)
            ) {
                matched = candidate;
            }
        }
    }
    return matched;
}

/**
 * A link on the Wiki source that `MythicScribe.wikiSource` chooses. A link to a page of a Plugin's
 * wiki, made absolute first so that a `..` climbs out, gets the chosen source's first base for
 * that Plugin in place of the longest base that it starts with, the case of the host ignored: its
 * path, query and anchor stay. A link that starts with no base, one of a Plugin whose wiki the
 * chosen source does not publish, and every link when no source in use has the chosen name, stay
 * as they are written.
 */
export function onChosenWikiSource(link: string): string {
    const chosen = inUse.find(({ name }) => name === getSettings().wikiSource());
    const resolved = chosen && absolute(link);
    const matched = resolved && matchedBase(resolved);
    const base = matched && chosen?.wikis[matched.plugin]?.[0];
    if (!resolved || !matched || base === undefined) {
        return link;
    }
    return base + resolved.slice(matched.base.length);
}
