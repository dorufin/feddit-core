import { useState, type ComponentType, type MouseEvent } from 'react';
import { pictureOf } from './picture-of.ts';
import type { PictureViewerProps } from './picture-viewer.tsx';

// The way into the viewer for whatever shows a picture: a feed row, a post's page, a text (prose.tsx). Its code comes
// when a reader is about to open a picture, not with the page.
const loadViewer = () => import('./picture-viewer.tsx');
export const readyViewer = () => void loadViewer().catch(() => undefined);

/**
 * `open` answers a press on `from`; the page renders `viewer.View` with `viewer.from` while there is one, and calls
 * `close` once it has closed. A press with a modifier key, or on a picture that is not there yet, is left to the
 * browser; a viewer that does not load does `otherwise`.
 */
export function usePictureViewer<From extends HTMLElement>() {
  const [viewer, setViewer] = useState<{ View: ComponentType<PictureViewerProps>; from: From } | null>(null);
  function open(
    event: Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'preventDefault'>,
    from: From,
    otherwise: () => void,
  ) {
    const image = pictureOf(from);
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !image?.complete || image.naturalWidth === 0) return;
    event.preventDefault();
    if (!viewer) loadViewer().then(({ default: View }) => setViewer({ View, from }), otherwise);
  }
  return { viewer, open, close: () => setViewer(null) };
}
