import { absoluteUrl, copyLink, shareLink, type ShareOutcome } from '@feddit-core/ui/components/share-link.ts';
import { ShareMenu } from '@feddit-core/ui/components/share-menu';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useFadeOut } from '@feddit-core/ui/motion/arrive.ts';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';

/**
 * The post's Share, a pill in its action row with a row's menu (ShareMenu). A copied link says so in a toast; when the
 * browser refuses the clipboard, a polite status after the pill shows the link itself to copy by hand, until the next
 * try. The button is pending while the browser's share sheet is open; a sheet that shares or is closed says nothing.
 * It needs scripts: disabled until the page hydrates, and gone without them (post.css). The address is built when
 * pressed, from the page's own origin.
 */
export function PostShare({ path, title, crossPost }: { path: string; title: string; crossPost?: string | undefined }) {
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

  async function via() {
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
      <ShareMenu
        label={t('posts', 'share.share')}
        name={t('posts', 'share.menu', { title })}
        choices={{
          copy: { label: t('posts', 'share.copy'), run: () => void copy() },
          ...(crossPost && { cross: { label: t('posts', 'share.cross'), href: crossPost } }),
          via: { label: t('posts', 'share.via'), run: () => void via() },
        }}
        variant="neutral"
        disabled={!hydrated}
        pending={sharing}
        className="post-share"
        triggerClassName="post-pill"
      >
        <Text className="post-pill__label">{t('posts', 'share.share')}</Text>
      </ShareMenu>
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
