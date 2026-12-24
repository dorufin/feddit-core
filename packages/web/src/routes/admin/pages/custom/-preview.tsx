import type { SiteBrand } from '@feddit-core/schema/site-settings';
import type { CustomPageShown } from '@feddit-core/schema/custom-pages';
import { brandPack } from '@feddit-core/ui/brand/packs.ts';
import { Button } from '@feddit-core/ui/components/button';
import { Card } from '@feddit-core/ui/components/card';
import { Notice } from '@feddit-core/ui/components/notice';
import { Tabs } from '@feddit-core/ui/components/tabs';
import { Text } from '@feddit-core/ui/components/text';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { customPageDocument } from '../../../../shell/custom-page/document.ts';
import { SealedPage, type ScriptError } from '../../../../shell/custom-page/sealed-page.tsx';

export type Device = 'computer' | 'phone';
export type PreviewLook = { device: Device; scheme: 'light' | 'dark' };

/** How wide a page is drawn: inside the site as wide as its centre column and rail, alone as wide as a window. */
const widths = { inside: { computer: 832, phone: 390 }, full: { computer: 1280, phone: 390 } } as const;

/** The preview's two switches: a computer's or a phone's width, light or dark. */
export function PreviewSwitches({ look, onLook }: { look: PreviewLook; onLook: (look: PreviewLook) => void }) {
  const { t } = useTranslate();
  return (
    <div className="cpe-switches">
      <Tabs
        aria-label={t('admin', 'customPages.width')}
        variant="segment"
        size="sm"
        value={look.device}
        onChange={(device) => onLook({ ...look, device: device === 'phone' ? 'phone' : 'computer' })}
        items={(['computer', 'phone'] as const).map((id) => ({ id, label: t('admin', `customPages.width.${id}`) }))}
      />
      <Tabs
        aria-label={t('admin', 'customPages.scheme')}
        variant="segment"
        size="sm"
        value={look.scheme}
        onChange={(scheme) => onLook({ ...look, scheme: scheme === 'dark' ? 'dark' : 'light' })}
        items={(['light', 'dark'] as const).map((id) => ({ id, label: t('admin', `customPages.scheme.${id}`) }))}
      />
    </div>
  );
}

/**
 * The page as visitors would see it, the same sealed document they get, drawn at a computer's or a phone's width and
 * made smaller to fit; under it a script's error, with a way to its line. A link pressed in it opens in a new tab, so
 * the editor stays. Drawn in the browser only, once its room is known.
 */
export function Preview({
  title,
  address,
  code,
  shown,
  look,
  brand,
  siteName,
  quiet,
  onReach,
  onLine,
}: {
  title: string;
  address: string;
  code: string;
  shown: CustomPageShown;
  look: PreviewLook;
  brand: SiteBrand;
  siteName: string;
  /** The code is being typed: the preview is out of the pointer's and the focus's reach until the pointer moves over it, so one that only rests there is not taken for a press. */
  quiet: boolean;
  /** The pointer moves over the preview (true), or leaves it. */
  onReach: (over: boolean) => void;
  onLine: (line: number) => void;
}) {
  const { t } = useTranslate();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  // The document it stopped in, so the notice goes when another is drawn.
  const [error, setError] = useState<{ in: string; error: ScriptError } | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // The scheme it starts in is the switch's; the page is told of a change (SealedPage), so its script does not start again.
  const [scheme] = useState(look.scheme);
  const srcDoc = useMemo(
    () => customPageDocument({ title, address, code, siteName, brand, scheme }),
    [title, address, code, siteName, brand, scheme],
  );
  const full = shown === 'full';
  const width = widths[shown][look.device];
  const scale = Math.min(1, room / width);
  const stopped = error?.in === srcDoc ? error.error : null;
  return (
    <>
      <Card.Root
        ref={box}
        variant="outlined"
        className="cpe-view"
        data-shown={shown}
        data-muxui-theme={brandPack(brand)?.theme}
        data-muxui-color-scheme={look.scheme}
        // A keyboard stop, so that arrow keys scroll it; a full page scrolls inside its own frame.
        role={full ? undefined : 'group'}
        aria-label={full ? undefined : t('admin', 'customPages.preview.page')}
        tabIndex={full ? undefined : 0}
        onPointerMove={() => onReach(true)}
        onPointerLeave={() => onReach(false)}
      >
        {room > 0 && (
          <div className="cpe-view__page" inert={quiet} style={{ '--cpe-width': `${width}px`, '--cpe-scale': scale } as CSSProperties}>
            {!full && (
              <div className="cpe-view__bar">
                <Text variant="label">{title || t('admin', 'customPages.untitled')}</Text>
              </div>
            )}
            <SealedPage
              key={srcDoc + shown}
              source={{ srcDoc }}
              scheme={look.scheme}
              title={t('admin', 'pages.tab.preview')}
              full={full}
              onPlace={(top, frame) => box.current?.scrollTo({ top: (frame.offsetTop + top) * scale })}
              onPage={(href) => window.open(href, '_blank', 'noopener')}
              onError={(stop) => setError({ in: srcDoc, error: stop })}
            />
          </div>
        )}
      </Card.Root>
      {stopped && (
        <Notice
          role="alert"
          tone="danger"
          title={t('admin', 'customPages.script')}
          action={
            stopped.line !== null && (
              <Button variant="neutral" size="sm" onActivate={() => onLine(stopped.line!)}>
                {t('admin', 'customPages.script.line', { line: stopped.line })}
              </Button>
            )
          }
        >
          {stopped.message}
        </Notice>
      )}
    </>
  );
}
