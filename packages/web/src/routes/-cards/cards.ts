import type { CommunityPage } from '@feddit-core/core/communities/page';
import type { PostBody } from '@feddit-core/core/posts/read';
import type { Profile } from '@feddit-core/core/profiles/read';
import type { CommunityCard, PersonCard } from '@feddit-core/schema/cards';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import type { ImageContent } from '@feddit-core/core/media/image-src';
import type { MarkdownRenderer } from '../../server/markdown.ts';
import { communityPath, userPath } from '../../shell/paths.ts';

// The hover cards' summaries from what the page readers returned (core communities/card.ts and
// profiles/card.ts), field by field: nothing of the reader's result is spread, so nothing a card
// does not show reaches the browser. Pictures go through the renderer's image rule with the avatar
// mark, as a feed row's do (routes/index/-feed/items.ts), and texts are the renderer's plain-text
// excerpt, never HTML.

/** As many characters of a sidebar or a bio as the card's three lines can show, and a little more. */
export const cardExcerptLength = 200;

/** How many moderators a community card lists. */
export const cardModerators = 4;

type Renderer = Pick<MarkdownRenderer, 'render' | 'sanitize' | 'image'>;

/** The initial an avatar shows without a picture, as the feed rows make it. */
const initialOf = (name: string) => avatarInitial(neutraliseBidi(name, ''), '?');

/** A sidebar or a bio as a card's plain text, or null without one. */
export function plainAbout(about: PostBody | null, content: ImageContent, renderer: Pick<Renderer, 'render' | 'sanitize'>): string | null {
  const options = { content, excerptLength: cardExcerptLength };
  if (!about) return null;
  const { excerpt } =
    about.kind === 'markdown'
      ? renderer.render(about.source, options)
      : renderer.sanitize(about.html, { baseUrl: about.baseUrl, ...options });
  return excerpt || null;
}

export function communityCard(page: CommunityPage, renderer: Renderer, signedIn: boolean): CommunityCard {
  const { actor } = page;
  const content = { kind: 'actor', id: actor.id, apId: actor.apId } as const;
  const about: PostBody | null = page.summaryMd
    ? { kind: 'markdown', source: page.summaryMd }
    : page.summaryHtml
      ? { kind: 'html', html: page.summaryHtml, baseUrl: actor.apId }
      : null;
  const title = actor.displayName || actor.name;
  return {
    id: actor.id,
    handle: `${actor.name}@${page.home}`,
    title,
    local: actor.local,
    iconSrc: renderer.image(page.iconUrl, content, { avatar: true }),
    initial: initialOf(title),
    about: plainAbout(about, content, renderer),
    subscribers: page.subscribers,
    posts: page.postCount,
    createdAt: page.createdAt,
    moderators: page.moderators.slice(0, cardModerators).map(({ actor: person }) => ({
      handle: person.handle,
      initial: initialOf(person.displayName || person.name),
      href: userPath(person),
    })),
    follow: signedIn ? page.followState : null,
    banned: page.banned,
    home: actor.local ? null : { host: page.home, refreshedAt: page.fetchedAt },
    href: communityPath(actor),
  };
}

export function personCard(
  { profile, moderated }: { profile: Profile; moderated: { handle: string } | null },
  renderer: Renderer,
): PersonCard {
  const { actor } = profile;
  const content = { kind: 'actor', id: actor.id, apId: actor.apId } as const;
  const displayName = actor.displayName || actor.name;
  const self = profile.badges.you;
  const ban = moderated && !self && actor.kind === 'Person' ? { community: moderated.handle } : null;
  return {
    id: actor.id,
    handle: actor.handle,
    displayName,
    local: actor.local,
    iconSrc: renderer.image(profile.iconUrl, content, { avatar: true }),
    initial: initialOf(displayName),
    bio: plainAbout(profile.bio, content, renderer),
    joinedAt: profile.joinedAt,
    posts: profile.counts.posts,
    comments: profile.counts.comments,
    self,
    home: profile.home && { host: profile.home.host, refreshedAt: profile.home.refreshedAt },
    ban,
    href: userPath(actor),
  };
}
