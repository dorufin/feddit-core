import { createContext, useContext, useEffect, useEffectEvent, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { readyViewer, usePictureViewer } from '../picture-viewer/open-picture.ts';
import { neutraliseBidi } from './handle.tsx';

/** The strings Prose adds to rendered content; the web app provides it in the request's language. */
export interface ProseLabels {
  /** The name of the control that reveals a spoiler too complex to be a button itself. */
  revealSpoiler: string;
  /** A picture as the way to its viewer, by its alt text ("View picture: A cat"), or without one ("View picture"). */
  viewPicture: (alt: string) => string;
  /** The viewer's name for a picture without an alt text: "Picture". */
  picture: string;
  /** The viewer's Close. */
  closePicture: string;
}

const ProseLabelsContext = createContext<ProseLabels>({
  revealSpoiler: 'Reveal spoiler',
  viewPicture: (alt) => (alt ? `View picture: ${alt}` : 'View picture'),
  picture: 'Picture',
  closePicture: 'Close',
});
export const ProseLabelsProvider = ProseLabelsContext.Provider;

/** Marks the reveal control Prose inserts before a compound spoiler. */
const REVEAL = 'button[data-spoiler-reveal]';
/** What a button must not contain, and what a keyboard user reaches by itself. */
const CONTROLS = 'a[href], button, input, select, textarea, summary, [tabindex]';

/**
 * The footnote back link's arrow (U+21A9, with the text-style selector U+FE0E) is outside Mux
 * UI's Latin font slices, so drawing it fetches the full font file (e2e/payload checks for it).
 * The up arrow (U+2191) is in the slice; only the arrow inside the renderer's back link is swapped.
 */
const backArrow = /(<a [^>]*class="footnote-backref"[^>]*>)\u21a9\ufe0e?(<\/a>)/g;

/** A picture of the text's own, not a custom emoji in its line. */
const PICTURE = 'img:not(.emoji)';
/** One that opens the viewer (dressPictures). */
const OPENS = `${PICTURE}[role="button"]`;

/** A leaf spoiler holds no control, picture or other spoiler, so it can be the button itself. */
const isLeaf = (spoiler: Element) => spoiler.querySelector(`${CONTROLS}, ${PICTURE}, span.spoiler`) === null;

/** The control Prose inserted before a compound spoiler. */
const revealControl = (spoiler: Element) => {
  const before = spoiler.previousElementSibling;
  return before?.matches(REVEAL) ? before : null;
};

/** Reveals or hides one spoiler and keeps the button that stands for it in step. */
function toggle(spoiler: Element): void {
  const revealed = spoiler.toggleAttribute('data-revealed');
  // aria-pressed belongs to a real button only: the leaf span itself, or the inserted control.
  const button = spoiler.getAttribute('role') === 'button' ? spoiler : revealControl(spoiler);
  button?.setAttribute('aria-pressed', String(revealed));
}

/**
 * Makes each picture that opens the viewer the button for it: not one in the author's own link or a block spoiler's
 * title, which have a use of their own, one an inline spoiler still covers, or one that did not load.
 */
function dressPictures(root: Element, name: ProseLabels['viewPicture']): void {
  for (const picture of root.querySelectorAll<HTMLImageElement>(PICTURE)) {
    const opens =
      !picture.closest('a[href], summary, span.spoiler:not([data-revealed])') && !(picture.complete && picture.naturalWidth === 0);
    if (opens) {
      picture.tabIndex = 0;
      picture.setAttribute('role', 'button');
      picture.setAttribute('aria-haspopup', 'dialog');
      picture.setAttribute('aria-label', name(neutraliseBidi(picture.alt)));
    } else for (const added of ['tabindex', 'role', 'aria-haspopup', 'aria-label']) picture.removeAttribute(added);
  }
}

/**
 * Renders HTML the Markdown pipeline already sanitised (packages/web/src/server/markdown.ts:
 * never pass anything else). A spoiler span (`span.spoiler`) stays blacked out until it is
 * clicked, or reached with the keyboard and activated with Enter or Space; the rest of the
 * content styles are in prose.css.
 *
 * A picture in the text opens in the viewer (picture-viewer.tsx) on a plain press, Enter or Space.
 *
 * The sanitiser's output stays plain: once mounted, this adds the semantics a picture and a spoiler need.
 * A leaf spoiler (no link, control, picture or other spoiler inside) becomes the button itself
 * (tabindex, role="button", aria-pressed). A compound one cannot, since a button must not
 * contain a control or another button, so it stays a plain span and gets its own small
 * button inserted before it, which reveals it independently of the links inside.
 *
 * `size="sm"` sets the text a step down (Mux's text-s), for a post's body, a comment and prose in an aside's cards;
 * its headings, code and table heads step down with it.
 */
export function Prose({ html, size = 'md', className }: { html: string; size?: 'md' | 'sm'; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const { revealSpoiler, viewPicture, picture: unnamed, closePicture } = useContext(ProseLabelsContext);
  const { viewer, open, close } = usePictureViewer<HTMLImageElement>();
  // React writes the HTML again for a new object, though the text is the same, and what was added and revealed goes with it.
  const content = useMemo(() => ({ __html: html.replace(backArrow, '$1\u2191$2') }), [html]);
  // The picture that is open goes with the HTML it is in.
  const gone = useEffectEvent(close);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    for (const spoiler of node.querySelectorAll<HTMLElement>('span.spoiler')) {
      const revealed = String(spoiler.hasAttribute('data-revealed'));
      if (isLeaf(spoiler)) {
        spoiler.tabIndex = 0;
        spoiler.setAttribute('role', 'button');
        spoiler.setAttribute('aria-pressed', revealed);
      } else {
        const control = document.createElement('button');
        control.type = 'button';
        control.setAttribute('data-spoiler-reveal', '');
        control.setAttribute('aria-label', revealSpoiler);
        control.setAttribute('aria-pressed', revealed);
        spoiler.before(control);
      }
    }
    const dress = () => dressPictures(node, viewPicture);
    dress();
    const loads = new AbortController();
    for (const type of ['load', 'error']) node.addEventListener(type, dress, { capture: true, signal: loads.signal });
    // A new label or new html starts over, so no control is inserted twice.
    return () => {
      loads.abort();
      gone();
      for (const control of node.querySelectorAll(REVEAL)) control.remove();
    };
  }, [html, revealSpoiler, viewPicture]);

  function press(spoiler: Element) {
    toggle(spoiler);
    dressPictures(root.current!, viewPicture);
  }
  /** A viewer that does not load leaves the picture to the browser, in a tab of its own. */
  const view = (event: MouseEvent | KeyboardEvent, picture: HTMLImageElement) =>
    open(event, picture, () => window.open(picture.currentSrc, '_blank', 'noopener,noreferrer'));

  function onClick(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    // Before the spoiler around it, which a press on it would cover again.
    const picture = event.target.closest<HTMLImageElement>(OPENS);
    if (picture) return view(event, picture);
    const control = event.target.closest(REVEAL);
    const spoiler = control ? control.nextElementSibling : event.target.closest('span.spoiler');
    if (spoiler?.matches('span.spoiler')) press(spoiler);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.key !== 'Enter' && event.key !== ' ') || !(event.target instanceof Element)) return;
    // Only a focused picture or leaf spoiler: Enter on a control inside or beside a compound one keeps its own meaning.
    if (event.target.matches(OPENS)) {
      // Not the page's scroll either, for a picture not there yet.
      event.preventDefault();
      view(event, event.target as HTMLImageElement);
    } else if (event.target.matches('span.spoiler[role="button"]')) {
      event.preventDefault();
      press(event.target);
    }
  }
  /** A reader is on their way to a picture. */
  const near = ({ target }: { target: EventTarget }) => {
    if (target instanceof Element && target.matches(OPENS)) readyViewer();
  };
  return (
    <>
      <div
        ref={root}
        className={['pb-prose', size === 'sm' && 'pb-prose--sm', className].filter(Boolean).join(' ')}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerOver={near}
        onPointerDown={near}
        onFocus={near}
        dangerouslySetInnerHTML={content}
      />
      {viewer && (
        <viewer.View from={viewer.from} title={neutraliseBidi(viewer.from.alt) || unnamed} close={closePicture} onClosed={close} />
      )}
    </>
  );
}
