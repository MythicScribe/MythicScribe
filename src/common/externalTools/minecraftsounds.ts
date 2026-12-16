import type { UrlParameters } from '@core/outgoingUrls';
import { openUrl } from '@common/utils/openUrl';

const link = 'https://minecraftsounds.com';

/** Opens minecraftsounds.com, with the sounds of a sound mark (`s0`, `p0`, `v0`, …) as its anchor. */
export function openMinecraftSounds(sound?: string, anchor?: UrlParameters): Thenable<boolean> {
    return openUrl(
        link,
        { campaign: 'tools', content: 'command' },
        { query: sound ? { search: sound } : undefined, anchor }
    );
}
