import type { ActorRef } from '@feddit-core/schema/views';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CommentRow, type CommentRowProps } from './comment-row.tsx';

const actor = (kind: ActorRef['kind'], name: string): ActorRef => ({
  id: '00000000-0000-7000-9000-000000000001',
  apId: `https://feddit.test/${name}`,
  kind,
  name,
  displayName: null,
  local: true,
  handle: name,
});

const row = (props: Partial<CommentRowProps> = {}) =>
  renderToStaticMarkup(
    <CommentRow
      comment={{
        id: 'c1',
        contentHtml: '<p>The text</p>',
        publishedAt: '2026-11-09T10:00:00Z',
        counts: { upvotes: 5, downvotes: 2, comments: 0 },
        myVote: 0,
      }}
      excerpt="The words"
      community={actor('Group', 'news')}
      post={{ title: 'A \u202Epost', byPerson: false }}
      replyTo={null}
      hrefs={{ comment: '/post/1/comments/c1', post: '/post/1', community: '/c/news', replyTo: null }}
      density="card"
      labels={{
        vote: { group: 'Vote', up: 'Upvote', down: 'Downvote' },
        badges: { admin: 'Admin', moderator: 'Mod', op: 'OP' },
        repliedTo: 'Replied to',
        commented: 'Commented',
        reply: 'Reply',
        share: 'Share',
      }}
      locale="en-US"
      communityAvatarSrc={null}
      communityInitial="N"
      now={new Date('2026-11-09T12:00:00Z')}
      {...props}
    />,
  );

test('names who the comment answers, or says Commented and names nobody', () => {
  const reply = row({
    replyTo: actor('Person', 'jun'),
    hrefs: { comment: '/post/1/comments/c1', post: '/post/1', community: '/c/news', replyTo: '/u/jun' },
  });
  expect(reply).toContain('Replied to');
  expect(reply).toMatch(/<a [^>]*href="\/u\/jun"[^>]*><span class="pb-name"><bdi class="pb-name__own">jun<\/bdi><\/span><\/a>/);
  expect(reply).not.toContain('Commented');
  expect(row()).toContain('Commented');
  expect(row()).not.toMatch(/Replied to|\/u\//);
});

test('the community and who the comment answers are named with their sites', () => {
  const named = (own: string, host: string) =>
    `<bdi class="pb-name__own">${own}</bdi> <bdi class="pb-name__host" dir="ltr">(${host})</bdi>`;
  const html = row({
    community: { ...actor('Group', 'news'), displayName: 'Global News', handle: 'news@lemmy.world' },
    replyTo: { ...actor('Person', 'jun'), displayName: 'Jun Sample', handle: 'jun@fedia.io' },
    hrefs: { comment: '/post/1/comments/c1', post: '/post/1', community: '/c/news', replyTo: '/u/jun' },
  });
  expect(html).toContain(named('Global News', 'lemmy.world'));
  expect(html).toContain(named('Jun Sample', 'fedia.io'));
  expect(html).not.toContain('@');
});

test('marks OP only when the person wrote the post too', () => {
  expect(row()).not.toContain('>OP<');
  expect(row({ post: { title: 'Theirs', byPerson: true } })).toContain('>OP<');
});

test('the article is named by its post, whose title is a link to it without directional controls; Reply opens the comment', () => {
  const html = row();
  const id = /<article[^>]*aria-labelledby="([^"]+)"/.exec(html)?.[1];
  const title = new RegExp(`<a [^>]*id="${id}"[^>]*>(.*?)</a>`).exec(html);
  expect(title?.[0]).toContain('href="/post/1"');
  expect(title?.[1]).not.toContain('\u202E');
  expect(html).toMatch(/<a [^>]*href="\/post\/1\/comments\/c1"[^>]*>.*?Reply<\/span><\/a>/);
});

test('Card shows the text; Compact its excerpt alone, or nothing without one', () => {
  expect(row()).toContain('<p>The text</p>');
  expect(row()).not.toContain('The words');
  const compact = row({ density: 'compact' });
  expect(compact).toMatch(/<p class="[^"]*pb-post__excerpt[^"]*">The words<\/p>/);
  expect(compact).not.toContain('The text');
  expect(row({ density: 'compact', excerpt: null })).not.toContain('pb-post__excerpt');
});

test('Compact has the tile, out of the tab order; Card has none', () => {
  expect(row()).not.toContain('pb-post__tile');
  expect(row({ density: 'compact' })).toMatch(/class="pb-post__tile"><a [^>]*tabindex="-1"/i);
});
