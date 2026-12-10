import { SkelCircle, SkelLine } from '../skeleton/shape.tsx';
import { SearchIcon } from './icons.tsx';
import { Text } from './text.tsx';

// Apart from community-finder.tsx, so a page shows the finder loading without loading Mux's CommandPalette.

/** Rows that stand in for the first answer: no motion, hidden from assistive technology (the status says it). */
export function FinderSkeleton() {
  return (
    <div className="pb-finder__skeleton" aria-hidden="true">
      {[70, 50, 60, 40].map((width) => (
        <div key={width} className="pb-finder__skeleton-row">
          <SkelCircle size="sm" />
          <div className="pb-finder__skeleton-text">
            <SkelLine kind="label" width={width === 70 ? 50 : 40} />
            <SkelLine kind="meta" width={width === 70 ? 70 : 60} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The finder as it opens while its code is still on the way (shell/header.tsx): the popup, its search row and field
 * drawn by Mux's own CommandPalette classes (its stylesheet comes with every page), so the finder lands on it with
 * nothing moving, then skeleton rows and a status that says it is loading. Nothing in it takes focus or a press; the
 * finder replaces it, its field focused, once loaded.
 */
export function FinderPending({ label, loading, top }: { label: string; loading: string; top?: number }) {
  return (
    <div className="pb-finder-pending" style={top === undefined ? undefined : { '--pb-finder-top': top }}>
      <div className="muxui-command-palette__popup pb-finder-pending__popup" aria-hidden="true">
        <div className="muxui-command-palette__search-field muxui-command-palette__search-field--inline">
          <SearchIcon className="pb-finder__field-icon" />
          <div className="muxui-command-palette__input">
            <Text as="div" size="lg" color="muted" truncate>
              {label}
            </Text>
          </div>
        </div>
        <div className="pb-finder__results">
          <FinderSkeleton />
        </div>
      </div>
      <Text role="status" className="pb-sr">
        {loading}
      </Text>
    </div>
  );
}
