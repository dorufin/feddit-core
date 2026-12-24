import { useEffect, useRef, useState } from 'react';
import { loadLinkCard } from '../-load.ts';
import type { LinkCardData } from '../-types.ts';

/**
 * What the page behind the attached link says of itself. Each address is asked for once, however often it is taken off
 * and put back; an answer for a link that is not attached any more changes nothing on the page. `asks` is false while
 * the site has previews off. `given` is what an edited post already has. `onTitle` gets the page's title as it arrives.
 */
export function useLinkCard(
  link: string | null,
  { asks, given, onTitle }: { asks: boolean; given: { url: string; picture: string | null } | null; onTitle: (title: string) => void },
): { picture: string | null; loading: boolean } {
  const asked = useRef(new Map<string, Promise<LinkCardData>>());
  const [answer, setAnswer] = useState<{ url: string; card: LinkCardData } | null>(null);
  const tell = useRef(onTitle);
  useEffect(() => {
    tell.current = onTitle;
  });
  const wanted = asks && link !== null && link !== given?.url ? link : null;
  useEffect(() => {
    if (wanted === null) return;
    let live = true;
    let card = asked.current.get(wanted);
    if (!card) {
      card = loadLinkCard({ data: { url: wanted } }).catch(() => {
        // Not asked, as far as anyone knows: the next time it is attached asks again.
        asked.current.delete(wanted);
        return { title: null, picture: null };
      });
      asked.current.set(wanted, card);
    }
    void card.then((found) => {
      if (!live) return;
      setAnswer({ url: wanted, card: found });
      if (found.title) tell.current(found.title);
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  if (link !== null && link === given?.url) return { picture: given.picture, loading: false };
  const current = wanted !== null && answer?.url === wanted ? answer.card : null;
  return { picture: current?.picture ?? null, loading: wanted !== null && current === null };
}
