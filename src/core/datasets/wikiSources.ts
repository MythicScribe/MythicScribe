import { getSettings } from '../settings';
import { type WikiSource } from './types/generated';

/** A Wiki source, and every base of its wikis made absolute once, to match links against. */
interface WithBases extends WikiSource {
    bases: MatchedBase[];
}

/**
 * The Wiki sources of a set of Datasets: the built-in ones, then those of the Custom datasets, in
 * their order (ADR 0004). The wikis of the sources of one name merge by Plugin, the later winning.
 */
export class WikiSources {
    private readonly sources: WithBases[];

    constructor(builtIn: WikiSource[] = [], custom: WikiSource[] = []) {
        const wikis = new Map<string, WikiSource['wikis']>();
        for (const source of [...builtIn, ...custom]) {
            wikis.set(source.name, { ...wikis.get(source.name), ...source.wikis });
        }
        this.sources = [...wikis].map(([name, merged]) => ({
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

    /**
     * A link on the Wiki source that `MythicScribe.wikiSource` chooses. A link to a page of a
     * Plugin's wiki, made absolute first so that a `..` climbs out, gets the chosen source's first
     * base for that Plugin in place of the longest base that it starts with, the case of the host
     * ignored: its path, query and anchor stay. A link that starts with no base, one of a Plugin
     * whose wiki the chosen source does not publish, and every link when no source has the chosen
     * name, stay as they are written.
     */
    onChosen(link: string): string {
        const chosen = this.sources.find(({ name }) => name === getSettings().wikiSource());
        const resolved = chosen && absolute(link);
        const matched = resolved && this.matchedBase(resolved);
        const base = matched && chosen?.wikis[matched.plugin]?.[0];
        if (!resolved || !matched || base === undefined) {
            return link;
        }
        return base + resolved.slice(matched.base.length);
    }

    /** The longest base of a Wiki source that an absolute link starts with, with its Plugin. */
    private matchedBase(link: string): MatchedBase | undefined {
        let matched: MatchedBase | undefined;
        for (const { bases } of this.sources) {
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
