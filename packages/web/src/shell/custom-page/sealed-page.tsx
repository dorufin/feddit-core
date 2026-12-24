import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sandbox } from './document.ts';
import './first-port.ts';
import { pressed, told, type Told } from './told.ts';

export type ScriptError = Extract<Told, { kind: 'error' }>;

/** Scrolls the window so that what is `top` pixels down the frame stands under the page's bar. */
function scrollTo(frame: HTMLIFrameElement, top: number) {
  const bar = document.querySelector('.pb-frame-vh')?.getBoundingClientRect().bottom ?? 0;
  window.scrollBy({ top: frame.getBoundingClientRect().top + top - Math.max(0, bar) });
}

/**
 * A custom page's document in its frame, sealed from the site (document.ts): as tall as what it holds, or with `full`
 * filling its place and scrolling itself. What it tells comes from an admin's code and is read by its source and its shape
 * (told.ts); a link opens only when it came through the port that code cannot reach (document.ts), `onPage` for one of
 * this site's own.
 */
export function SealedPage({
  source: first,
  scheme,
  title,
  full = false,
  onPage,
  onPlace = (top, frame) => scrollTo(frame, top),
  onPress,
  onError,
}: {
  /** Read once: give the component a new key for another document. */
  source: { src: string } | { srcDoc: string };
  /** The viewer's scheme, null for the system's. A change is told to the page, which would start again under a new address. */
  scheme: 'light' | 'dark' | null;
  title: string;
  full?: boolean;
  onPage: (href: string) => void;
  /** A link to a place on the page itself, `top` pixels down it; left out, the window scrolls there. */
  onPlace?: (top: number, frame: HTMLIFrameElement) => void;
  /** The reader pressed something in the page. */
  onPress?: (frame: HTMLIFrameElement) => void;
  onError?: (error: ScriptError) => void;
}) {
  const [source] = useState(first);
  const [height, setHeight] = useState<number>();
  const frame = useRef<HTMLIFrameElement>(null);

  const hear = useRef<(data: unknown) => void>(undefined);
  const follow = useRef<(data: unknown) => void>(undefined);
  useEffect(() => {
    hear.current = (data) => {
      const said = told(data);
      if (said?.kind === 'height') setHeight(said.height);
      else if (said) onError?.(said);
    };
    follow.current = (data) => {
      const link = pressed(data, window.location.href);
      if (link?.kind === 'press') {
        if (frame.current) onPress?.(frame.current);
      } else if (link?.kind === 'place') {
        if (!full && frame.current) onPlace(link.top, frame.current);
      } else if (link?.kind === 'site' || link?.newTab) window.open(link.href, '_blank', 'noopener');
      else if (link) onPage(link.href);
    };
  });
  const [drawing, setDrawing] = useState(0);
  // Before the frame can have loaded, so its first message is not missed.
  useLayoutEffect(() => {
    const sealed = frame.current?.contentWindow;
    const kept = window.firstPort;
    window.firstPort = undefined;
    // After a Back the browser may fill a frame with the document it held last, which then speaks first. Only one put in
    // after the load is sure to start with ours, so it is drawn again then, and opens nothing before. `kept` is there
    // for a frame drawn on the server, however late this runs.
    const restored =
      drawing === 0 &&
      performance.getEntriesByType('navigation').some((entry) => 'type' in entry && entry.type === 'back_forward') &&
      (kept !== undefined || document.readyState !== 'complete');
    const drawAgain = () => setTimeout(() => setDrawing(1));
    if (restored && document.readyState === 'complete') drawAgain();
    else if (restored) window.addEventListener('load', drawAgain, { once: true });
    // The first port only, and for good: it is the document's own script's, sent before the page's code ran. Another
    // document the page sends its frame to, this one loaded again included, opens nothing any more.
    let port: MessagePort | undefined;
    const take = (first: MessagePort | null | undefined) => {
      if (port || !first) return;
      port = first;
      port.onmessage = ({ data }) => follow.current?.(data);
    };
    const takeNone = () => take(new MessageChannel().port1);
    if (restored) takeNone();
    else take(kept);
    const listen = ({ source: sender, origin, data, ports }: MessageEvent) => {
      if (sender === sealed) {
        take(ports[0]);
        hear.current?.(data);
      }
      // No sender: a document that has left its frame, this one's or the one before it. Whose is not known, so nobody's
      // port is taken: it is not listened to, nor is the next one, which would not be the first.
      else if (!sender && origin === 'null' && ports[0]) takeNone();
    };
    window.addEventListener('message', listen);
    return () => {
      window.removeEventListener('message', listen);
      window.removeEventListener('load', drawAgain);
      port?.close();
    };
  }, [drawing]);
  // Once more as the document loads, and on mount: one that loaded before this page hydrated told its height to nobody,
  // and answers this with it.
  const tellScheme = useCallback(() => frame.current?.contentWindow?.postMessage({ feddit: { scheme } }, '*'), [scheme]);
  useEffect(tellScheme, [tellScheme]);

  return (
    <iframe
      key={drawing}
      ref={frame}
      className="cp-sealed"
      title={title}
      sandbox={sandbox}
      {...source}
      onLoad={tellScheme}
      data-full={full || undefined}
      style={full || height === undefined ? undefined : { blockSize: height }}
    />
  );
}
