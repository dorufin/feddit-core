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
import { pictureOf } from './picture-of.ts';

/** Marks the viewer's history entry. */
const ENTRY = 'pictureViewer';

export interface PictureViewerProps {
  /** What was pressed, its picture loaded: a link around it, or the picture itself. The picture leaves from there, goes back there, and focus with it. */
  from: HTMLElement;
  /** Names the dialog; drawn only in the bar. */
  title: string;
  /** The picture itself, where the page shows a smaller copy; without it the copy is all there is. */
  src?: string | undefined;
  /** Close's name. */
  close: string;
  /** The bar under the picture, for a feed's: without it there is the picture and Close alone. */
  bar?: {
    /** The start of the post's text, under the title; nothing is drawn without one. */
    description: string | null;
    /** The link to the post, and its words: "Open post". */
    href: string;
    open: string;
    /** It was pressed: go to the post. The viewer's own history entry is already gone. */
    onOpen: () => void;
  };
  onClosed: () => void;
}

/**
 * A picture grown out of its place in the page to fill the window, with Close in the top right corner and, from a feed,
 * over a bar with the post's title, the start of its text and Open post. Not Mux's Lightbox, whose popup is a bordered
 * box that slides in by itself and has no zoom.
 *
 * It holds a history entry of its own while it is open, so Back closes it. The router is not told of the entry either
 * way (it watches the page's `history.pushState`, not the prototype's): to it that would be a navigation, which reads the
 * feed again and moves the reader's place.
 */
export default function PictureViewer({ from, title, src, close: closeLabel, bar: post, onClosed }: PictureViewerProps) {
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  /** What Close does, from the effect: Mux's button sends no `click` for Enter or Space. */
  const shut = useRef<() => void>(undefined);
  const copy = pictureOf(from)!.currentSrc;
  const latest = useRef({ post, onClosed });
  useLayoutEffect(() => {
    latest.current = { post, onClosed };
  });

  useLayoutEffect(() => {
    const el = root.current!;
    const part = (name: string) => el.querySelector<HTMLElement>(`.pb-viewer__${name}`)!;
    const [picture, controls, corner] = [part('picture'), part('controls'), part('close')];
    const bar = el.querySelector<HTMLElement>('.pb-viewer__bar');
    const gone = new AbortController();
    const { signal } = gone;
    const flight = new Flight({ from, root: el, dim: part('dim'), picture, controls, corner, bar, larger: src !== undefined }, signal);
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
      from.focus({ preventScroll: true });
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
      if (toPost) latest.current.post?.onOpen();
      else close();
    }, signal);
    const back = () => {
      if (!flight.closing) history.back();
      close();
    };
    shut.current = back;
    // Open post leaves the entry first, so Back from the post is back in the feed. A new tab is the browser's.
    bar?.querySelector('a')!.addEventListener(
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
  }, [from, src]);

  return createPortal(
    // The top layer mark is React Aria's: a dialog or popover the picture was opened from (the community
    // on Create post, on a phone) neither hides the viewer, nor takes a press in it for one outside itself, nor takes focus back.
    <div
      ref={root}
      className="pb-viewer"
      role="dialog"
      aria-modal="true"
      {...(post ? { 'aria-labelledby': titleId } : { 'aria-label': title })}
      tabIndex={-1}
      data-react-aria-top-layer="true"
      data-over-dialog={from.closest('[role="dialog"]') ? '' : undefined}
    >
      <div className="pb-viewer__dim" />
      {/* The title is the dialog's name, so the picture has no words of its own to add. */}
      <div className="pb-viewer__picture">
        <Image src={copy} alt="" fit="contain" decoding="sync" draggable={false} />
        {src && <Image src={src} alt="" fit="contain" draggable={false} className="pb-viewer__full" />}
      </div>
      {/* Close and the bar, faded as one, in a wrapper with no box to take presses from the picture. Dark in both schemes,
          as a picture is looked at, with the page's own theme. */}
      <div className="pb-viewer__controls" data-muxui-theme={document.documentElement.dataset.muxuiTheme} data-muxui-color-scheme="dark">
        <div className="pb-viewer__close">
          <IconButton variant="ghost" size="sm" aria-label={closeLabel} onActivate={() => shut.current?.()}>
            <CloseIcon />
          </IconButton>
        </div>
        {post && (
          <div className="pb-viewer__bar">
            <div className="pb-viewer__open">
              <ButtonLink href={post.href} size="sm">
                {post.open}
              </ButtonLink>
            </div>
            <Text as="h2" id={titleId} variant="label" size="md" className="pb-viewer__title">
              <BidiText text={title} />
            </Text>
            {post.description && (
              <Text as="p" size="sm" color="muted" className="pb-viewer__description">
                <BidiText text={post.description} />
              </Text>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
