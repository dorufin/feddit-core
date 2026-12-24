import { useEffect, useRef, useState } from 'react';
import { sandbox } from './document.ts';
import { told, type Told } from './told.ts';

export type ScriptError = Extract<Told, { kind: 'error' }>;

/**
 * Whether the reader has just pressed something inside `frame`: the page in it may ask for a link to be opened, and
 * only a press may open one. A press in a frame counts, for a few seconds, for the page around it too, and takes the
 * focus into the frame.
 */
const pressedIn = (frame: HTMLIFrameElement) =>
  document.activeElement === frame && (!('userActivation' in navigator) || navigator.userActivation.isActive);

/** Scrolls the window so that what is `top` pixels down the frame stands under the page's bar. */
function scrollTo(frame: HTMLIFrameElement, top: number) {
  const bar = document.querySelector('.pb-frame-vh')?.getBoundingClientRect().bottom ?? 0;
  window.scrollBy({ top: frame.getBoundingClientRect().top + top - Math.max(0, bar) });
}

/**
 * A custom page's document in its frame, sealed from the site (document.ts): as tall as what it holds, or with `full`
 * filling its place and scrolling itself. What it tells comes from an admin's code, so it is read by its source and its
 * shape (told.ts): a height, and links to open after a press, `onPage` for one of this site's own.
 */
export function SealedPage({
  source: first,
  scheme,
  title,
  full = false,
  onPage,
  onError,
}: {
  /** Read once: give the component a new key for another document. */
  source: { src: string } | { srcDoc: string };
  /** The viewer's scheme, null for the system's. A change is told to the page, which would start again under a new address. */
  scheme: 'light' | 'dark' | null;
  title: string;
  full?: boolean;
  onPage: (href: string) => void;
  onError?: (error: ScriptError) => void;
}) {
  const [source] = useState(first);
  const [height, setHeight] = useState<number>();
  const frame = useRef<HTMLIFrameElement>(null);
  const hear = useRef<(event: MessageEvent) => void>(undefined);

  useEffect(() => {
    hear.current = ({ source: sender, data }) => {
      const sealed = frame.current;
      if (!sealed || sender !== sealed.contentWindow) return;
      const said = told(data, window.location.href);
      if (said?.kind === 'height') return setHeight(said.height);
      if (said?.kind === 'error') return onError?.(said);
      if (!said || !pressedIn(sealed)) return;
      if (said.kind === 'place') {
        if (!full) scrollTo(sealed, said.top);
      } else if (said.kind === 'site' || said.newTab) window.open(said.href, '_blank', 'noopener');
      else onPage(said.href);
    };
  });
  useEffect(() => {
    const listen = (event: MessageEvent) => hear.current?.(event);
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  // On mount too: a document that loaded before this page hydrated told its height to nobody, and now tells it again.
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ feddit: { scheme } }, '*');
  }, [scheme]);

  return (
    <iframe
      ref={frame}
      className="cp-sealed"
      title={title}
      sandbox={sandbox}
      {...source}
      data-full={full || undefined}
      style={full || height === undefined ? undefined : { blockSize: height }}
    />
  );
}
