import type { PostView } from '@feddit-core/schema/views';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PostMeta } from './post-row.tsx';
import { SavedMarker } from './saved-marker.tsx';

// The byline's Saved marker as the server draws it from the saved state: after the age, with the filled bookmark,
// and still on load (no confirm mark), so it shows without scripts and moves only after a save in this page.

const post: Pick<PostView, 'id' | 'community' | 'author' | 'authorBadge' | 'publishedAt'> = {
  id: '00000000-0000-7000-8000-000000000001',
  community: { id: 'c', apId: '', kind: 'Group', name: 'news', displayName: null, local: true, handle: 'news' },
  author: { id: 'a', apId: '', kind: 'Person', name: 'jun', displayName: null, local: true, handle: 'jun' },
  authorBadge: null,
  publishedAt: '2026-11-09T09:00:00Z',
};
const meta = (marker?: boolean) =>
  renderToStaticMarkup(
    <PostMeta
      post={post}
      hrefs={{ community: '/c/news', author: '/u/jun' }}
      badges={{ admin: 'admin', moderator: 'mod', op: 'OP' }}
      postedBy="posted by"
      locale="en-US"
      communityAvatarSrc={null}
      communityInitial="N"
      author={{ src: null, initial: 'J' }}
      now={new Date('2026-11-09T12:00:00Z')}
      marker={marker && <SavedMarker label="Saved" />}
    />,
  );

test('a saved post’s byline says Saved after the age, with a filled bookmark, and does not move as it loads', () => {
  const html = meta(true);
  const marker = html.slice(html.indexOf('<span class="pb-saved-marker"'));
  expect(html.indexOf('</time>')).toBeLessThan(html.indexOf('pb-saved-marker'));
  expect(marker).toContain('Saved');
  expect(marker).toMatch(/<svg[^>]*fill="currentColor"[^>]*lucide-bookmark/);
  expect(marker).not.toContain('data-confirm');
});

test('an unsaved post has no marker; one saved just now drops its bookmark in', () => {
  expect(meta(false)).not.toContain('pb-saved-marker');
  expect(renderToStaticMarkup(<SavedMarker label="Saved" confirm />)).toContain('data-confirm="on"');
});
