import type { CommunityPage } from '@feddit-core/core/communities/page';
import type { ImageContent } from '@feddit-core/core/media/image-src';
import type { PostBody } from '@feddit-core/core/posts/read';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { translate, type MessageKey } from '../../i18n/translate.ts';
import type { MarkdownRenderer } from '../../server/markdown.ts';

/** What core reads of a community for its page and for its posts' pages (communities/page.ts, communities/aside.ts). */
type Held = Pick<CommunityPage, 'actor' | 'home' | 'subscribers' | 'moderators'> & { postCount: number | null };

/**
 * What a community's page and its posts' pages both say of it in the aside: its name, its numbers (of one from another
 * server, its subscribers here alone), its home and its moderators with how far to trust each. Numbers are text made
 * here, in the request's locale, so hydration formats nothing.
 */
export function communityDetails({ actor, home, subscribers, postCount, moderators }: Held, locale: string) {
  const text = (key: MessageKey<'communities'>) => translate(locale, 'communities', key);
  const count = new Intl.NumberFormat(locale);
  const remote = !actor.local;
  const title = actor.displayName ?? actor.name;
  return {
    title,
    /** The avatar's initial without an icon, and each moderator's below: made here, never in the browser (avatar-initial.ts). */
    initial: avatarInitial(title, '?'),
    stats: [
      {
        key: 'subscribers',
        label: text(remote ? 'page.stat.subscribersHere' : 'page.stat.subscribers'),
        value: count.format(subscribers),
      },
      ...(remote || postCount === null ? [] : [{ key: 'posts', label: text('page.stat.posts'), value: count.format(postCount) }]),
    ],
    /** Of a community from another server, its home and its page there. */
    remote: remote ? { home, open: /^https?:\/\//.test(actor.apId) ? actor.apId : null } : null,
    moderators: moderators.map(({ actor: person, role, state }) => ({
      handle: person.handle,
      initial: avatarInitial(person.handle, '?'),
      role: text(role === 'owner' ? 'strip.role.owner' : 'strip.role.moderator'),
      /** Said only of one whose own server has not confirmed them lately: the role counts for nothing here until it does. */
      note: state === 'stale' || state === 'unknown' ? text('strip.unconfirmed') : null,
    })),
  };
}

export type CommunityDetails = ReturnType<typeof communityDetails>;

/** The community's whole description as HTML to print, for its own page and the panel beside Create post (AboutPanel). */
export function aboutHtml(about: PostBody | null, content: ImageContent, renderer: Pick<MarkdownRenderer, 'render' | 'sanitize'>) {
  if (!about) return null;
  return about.kind === 'markdown'
    ? renderer.render(about.source, { content }).html
    : renderer.sanitize(about.html, { baseUrl: about.baseUrl, content }).html;
}
