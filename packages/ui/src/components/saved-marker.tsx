import { BookmarkIcon } from './icons.tsx';
import { Text } from './text.tsx';

/**
 * "Saved" in a post's byline (PostMeta's `marker`) while the viewer has it saved: a filled bookmark and the word,
 * after the age, on the post page and in feed rows alike. Drawn from the page's data, so it shows without scripts
 * too. `confirm`: it appears because of a save just now, so its bookmark drops in once (confirm-motion.css);
 * never as the page loads.
 */
export function SavedMarker({ label, confirm = false }: { label: string; confirm?: boolean }) {
  return (
    <span className="pb-saved-marker" data-confirm={confirm ? 'on' : undefined}>
      <Text aria-hidden="true">·</Text>
      <BookmarkIcon className="pb-saved-marker__icon" fill="currentColor" aria-hidden="true" />
      <Text variant="label" size="sm">
        {label}
      </Text>
    </span>
  );
}
