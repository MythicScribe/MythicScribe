import { openUrl } from '@common/utils/openUrl';

const aurafxLink = 'https://aurafx.vercel.app';

export function openAuraFX(): Thenable<boolean> {
    return openUrl(aurafxLink, { campaign: 'tools', content: 'command' });
}
