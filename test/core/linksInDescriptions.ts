import { setWikiSources } from '../../src/core/datasets/wikiSources';
import type { ShownInMarkdown } from '../../src/core/outgoingUrls';

/**
 * A description with each kind of link that a Dataset's Markdown holds: a page of a plugin's wiki,
 * a page of another site, an image, a link to an anchor, and MythicScribe's own GitHub.
 */
export const DESCRIPTION_WITH_LINKS =
    'Read [the page](https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage), ' +
    '[the materials](https://hub.spigotmc.org/javadocs/spigot/org/bukkit/Material.html), ' +
    '<img src="https://i.imgur.com/yOc8Hnm.gif" alt="Totem">, ' +
    '[its attributes](https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage#attributes) ' +
    'and [the changelog](https://github.com/MythicScribe/MythicScribe/blob/master/CHANGELOG.md).';

/** `DESCRIPTION_WITH_LINKS` as it is shown in a hover or a completion: every link tagged but ours. */
export function taggedFor(content: ShownInMarkdown): string {
    const tags = `?utm_source=mythicscribe&utm_medium=referral&utm_campaign=wiki&utm_content=${content}`;
    return (
        `Read [the page](https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage${tags}), ` +
        `[the materials](https://hub.spigotmc.org/javadocs/spigot/org/bukkit/Material.html${tags}), ` +
        '<img src="https://i.imgur.com/yOc8Hnm.gif" alt="Totem">, ' +
        `[its attributes](https://git.lumine.io/mythiccraft/MythicMobs/-/wikis/Skills/Mechanics/damage${tags}#attributes) ` +
        'and [the changelog](https://github.com/MythicScribe/MythicScribe/blob/master/CHANGELOG.md).'
    );
}

/**
 * Puts no Wiki source in use, so that the wiki links of `DESCRIPTION_WITH_LINKS` keep their site,
 * as `taggedFor` writes them: a test file before may have loaded the shipped Datasets, whose Wiki
 * sources send them to the one that the settings choose.
 */
export function useNoWikiSources(): void {
    setWikiSources([]);
}
