import { useEffect, useRef, useState } from 'react';
import type { AlreadyThere } from '../../-cross-posts/discussions.ts';
import { loadAlready } from '../../-cross-posts/load.ts';

/**
 * Which communities have the attached link already, once that is known; null until then, without a link, and when the
 * question fails, since it only ever adds a word. Each address is asked about once. `given` is the page's own answer for
 * the link it came with.
 */
export function useAlready(link: string | null, given: { url: string; found: AlreadyThere } | null): AlreadyThere | null {
  const asked = useRef(new Map<string, Promise<AlreadyThere>>(given ? [[given.url, Promise.resolve(given.found)]] : []));
  const [answer, setAnswer] = useState(given);
  useEffect(() => {
    if (link === null) return;
    let live = true;
    let question = asked.current.get(link);
    if (!question) asked.current.set(link, (question = loadAlready({ data: { url: link } })));
    question.then(
      (found) => live && setAnswer({ url: link, found }),
      () => asked.current.delete(link),
    );
    return () => {
      live = false;
    };
  }, [link]);
  return link !== null && answer?.url === link ? answer.found : null;
}
