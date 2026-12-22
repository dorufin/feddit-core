import { Button } from '@feddit-core/ui/components/button';
import { LinkIcon, ShareIcon } from '@feddit-core/ui/components/icons';
import { absoluteUrl, copyLink, shareLink, type ShareOutcome } from '@feddit-core/ui/components/share-link.ts';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useFadeOut } from '@feddit-core/ui/motion/arrive.ts';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';

/**
 * The post's Share and Copy link, as pills in its action row. A copied link says so in a toast; when the browser
 * refuses the clipboard, a polite status after the pills shows the link itself to copy by hand, until the next try.
 * Share opens the browser's share sheet (pending while it is open) and copies where there is none; a sheet that
 * shares or is closed says nothing. Both need scripts: disabled until the page hydrates, and gone without them
 * (post.css). The address is built when pressed, from the page's own origin.
 */
export function PostShare({ path, title }: { path: string; title: string }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const [sharing, setSharing] = useState(false);
  const toast = useToast();
  // The link the clipboard refused, to copy by hand.
  const [refused, setRefused] = useState<string | null>(null);
  // What the status shows: it fades in and out (motion/arrive.ts), in the same live region.
  const [shown, fading] = useFadeOut(refused);

  function tell(outcome: ShareOutcome, link: string) {
    if (outcome === 'copied') {
      setRefused(null);
      toast.add(t('feeds', 'row.copied'), { variant: 'success' });
    } else if (outcome === 'failed') setRefused(link);
  }

  async function share() {
    const link = absoluteUrl(path);
    setSharing(true);
    try {
      tell(await shareLink(link, title), link);
    } finally {
      setSharing(false);
    }
  }

  async function copy() {
    const link = absoluteUrl(path);
    tell(await copyLink(link), link);
  }

  return (
    <>
      <Button
        variant="neutral"
        size="sm"
        className="post-pill post-share"
        aria-label={t('posts', 'share.share')}
        disabled={!hydrated}
        pending={sharing}
        onActivate={() => void share()}
      >
        <ShareIcon />
        <Text className="post-pill__label">{t('posts', 'share.share')}</Text>
      </Button>
      <Button
        variant="neutral"
        size="sm"
        className="post-pill post-share"
        aria-label={t('posts', 'share.copy')}
        disabled={!hydrated}
        onActivate={() => void copy()}
      >
        <LinkIcon />
        <Text className="post-pill__label">{t('posts', 'share.copy')}</Text>
      </Button>
      <Text ref={fading} role="status" size="sm" color="muted" className="post-share__status">
        {shown && (
          <>
            {t('posts', 'share.failed')}{' '}
            <Text size="sm" className="post-share__link">
              {shown}
            </Text>
          </>
        )}
      </Text>
    </>
  );
}
