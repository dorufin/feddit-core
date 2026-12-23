import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ButtonLink } from '../components/button-link.tsx';
import { BidiText } from '../components/handle.tsx';
import { IconButton } from '../components/icon-button.tsx';
import { CloseIcon } from '../components/icons.tsx';
import { Image } from '../components/image.tsx';
import { Text } from '../components/text.tsx';
import { onBack } from './back.ts';
import { Flight } from './flight.ts';
import { listen } from './gestures.ts';

/** Marks the viewer's history entry. */
const ENTRY = 'pictureViewer';

export interface PictureViewerLabels {
  /** The link to the post: "Open post". */
  open: string;
  close: string;
}

export interface PictureViewerProps {
  /** The feed's link around the picture, which is loaded: the picture leaves from there, goes back there, and focus with it. */
  link: HTMLAnchorElement;
  title: string;
  /** The start of the post's text, under the title; nothing is drawn without one. */
  description?: string | null;
  /** The post's own picture, where the feed shows a smaller copy; without it the copy is all there is. */
  src?: string | undefined;
  labels: PictureViewerLabels;
  /** Open post was pressed: go to the post. The viewer's own history entry is already gone. */
  onPost: () => void;
  onClosed: () => void;
}

/**
 * An image post's picture, grown out of its place in the feed to fill the window over a bar with the post's title, the
 * start of its text and Open post, with Close in the top right corner. Not Mux's Lightbox, whose popup is a bordered box
 * that slides in by itself and has no zoom.
 *
 * It holds a history entry of its own while it is open, so Back closes it. The router is not told of the entry either
 * way (it watches the page's `history.pushState`, not the prototype's): to it that would be a navigation, which reads the
 * feed again and moves the reader's place.
 */
export default function PictureViewer({ link, title, description, src, labels, onPost, onClosed }: PictureViewerProps) {
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const copy = link.querySelector('img')!.currentSrc;
  const latest = useRef({ onPost, onClosed });
  useLayoutEffect(() => {
    latest.current = { onPost, onClosed };
  });

  useLayoutEffect(() => {
    const el = root.current!;
    const part = (name: string) => el.querySelector<HTMLElement>(`.pb-viewer__${name}`)!;
    const [picture, controls, corner, bar] = [part('picture'), part('controls'), part('close'), part('bar')];
    const shut = corner.querySelector('button')!;
    const open = bar.querySelector('a')!;
    const gone = new AbortController();
    const { signal } = gone;
    const flight = new Flight({ link, root: el, dim: part('dim'), picture, controls, corner, bar, larger: src !== undefined }, signal);
    // Everything else on the page is out of reach until the picture starts home.
    const behind = [...document.body.children].filter(
      (other) => other instanceof HTMLElement && other !== el && !other.inert,
    ) as HTMLElement[];
    const release = () => behind.splice(0).forEach((other) => (other.inert = false));
    for (const other of behind) other.inert = true;

    let toPost = false;
    const close = () => {
      if (flight.closing) return;
      const home = flight.leave();
      release();
      link.focus({ preventScroll: true });
      void home.then(() => latest.current.onClosed());
    };
    // One entry, however often this runs (twice in development) and on a page reloaded with a picture open.
    if (!history.state?.[ENTRY]) History.prototype.pushState.call(history, { ...history.state, [ENTRY]: true }, '');
    // A feed that reads on under the viewer writes its depth into the entry it finds, which is the viewer's: that is
    // written into the feed's own once it is back.
    let written: [state: unknown, title: string, href: string] | null = null;
    window.navigation?.addEventListener(
      'currententrychange',
      (event) => {
        if (event.navigationType === 'replace') written = [history.state, '', location.href];
      },
      { signal },
    );
    // From the browser, or from `back` below.
    onBack(() => {
      if (written) History.prototype.replaceState.apply(history, written);
      if (toPost) latest.current.onPost();
      else close();
    }, signal);
    const back = () => {
      if (!flight.closing) history.back();
      close();
    };
    shut.addEventListener('click', back, { signal });
    // Open post leaves the entry first, so Back from the post is back in the feed. A new tab is the browser's.
    open.addEventListener(
      'click',
      (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (toPost || flight.closing) return;
        toPost = true;
        history.back();
      },
      { signal },
    );
    listen(el, picture, flight, back, signal);
    el.focus({ preventScroll: true });
    const arrived = flight.enter();

    // The larger picture covers the copy once it is decoded and the way there is over; one that fails leaves the copy.
    const full = picture.querySelector<HTMLImageElement>('.pb-viewer__full');
    if (full)
      void Promise.all([full.decode(), arrived]).then(
        () => {
          if (signal.aborted) return;
          flight.detail = full.naturalWidth;
          full.dataset.ready = '';
        },
        () => undefined,
      );
    return () => {
      gone.abort();
      release();
    };
  }, [link, src]);

  return createPortal(
    <div ref={root} className="pb-viewer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <div className="pb-viewer__dim" />
      {/* The title names the dialog, so the picture has no words of its own to add. */}
      <div className="pb-viewer__picture">
        <Image src={copy} alt="" fit="contain" decoding="sync" draggable={false} />
        {src && <Image src={src} alt="" fit="contain" draggable={false} className="pb-viewer__full" />}
      </div>
      {/* Close and the bar, faded as one, in a wrapper with no box to take presses from the picture. Dark in both schemes,
          as a picture is looked at, with the page's own theme. */}
      <div className="pb-viewer__controls" data-muxui-theme={document.documentElement.dataset.muxuiTheme} data-muxui-color-scheme="dark">
        <div className="pb-viewer__close">
          <IconButton variant="ghost" size="sm" aria-label={labels.close}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="pb-viewer__bar">
          <div className="pb-viewer__open">
            <ButtonLink href={link.href} size="sm">
              {labels.open}
            </ButtonLink>
          </div>
          <Text as="h2" id={titleId} variant="label" size="md" className="pb-viewer__title">
            <BidiText text={title} />
          </Text>
          {description && (
            <Text as="p" size="sm" color="muted" className="pb-viewer__description">
              <BidiText text={description} />
            </Text>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
