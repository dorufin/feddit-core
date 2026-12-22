import type { CommunityPage } from '@feddit-core/core/communities/page';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { translate, type MessageKey } from '../../i18n/translate.ts';
import type { MarkdownRenderer } from '../../server/markdown.ts';
import { agoText, dateText } from './-format.ts';

/** What core reads of a community for its page and for its posts' pages (communities/page.ts, communities/aside.ts). */
type Held = Pick<CommunityPage, 'actor' | 'home' | 'subscribers' | 'postCount' | 'createdAt' | 'fetchedAt' | 'rules' | 'moderators'>;

/**
 * What a community's page and its posts' pages both say of it in the aside: its name, its numbers as this server holds
 * them, where it lives, its rules rendered once and its moderators with how far to trust each. Numbers, dates and ages
 * are text made here, in the request's locale, so hydration formats nothing.
 */
export function communityDetails(
  { actor, home, subscribers, postCount, createdAt, fetchedAt, rules, moderators }: Held,
  { renderer, locale, now }: { renderer: Pick<MarkdownRenderer, 'render'>; locale: string; now: Date },
) {
  const text = (key: MessageKey<'communities'>, params?: Record<string, string | number>) => translate(locale, 'communities', key, params);
  const count = new Intl.NumberFormat(locale);
  const remote = !actor.local;
  const title = actor.displayName ?? actor.name;
  return {
    title,
    /** The avatar's initial without an icon, and each moderator's below: made here, never in the browser (avatar-initial.ts). */
    initial: avatarInitial(title, '?'),
    stats: {
      subscribers: { label: text(remote ? 'page.stat.subscribersHere' : 'page.stat.subscribers'), value: count.format(subscribers) },
      posts: { label: text(remote ? 'page.stat.postsHeld' : 'page.stat.posts'), value: count.format(postCount) },
      created: { label: text('page.stat.created'), value: dateText(locale, createdAt) },
    },
    /** Of a community from another server, its home and the copy held here. */
    remote: remote
      ? {
          home,
          refreshed: fetchedAt ? text('strip.refreshed', { ago: agoText(locale, fetchedAt, now) }) : text('strip.neverRefreshed'),
          open: /^https?:\/\//.test(actor.apId) ? actor.apId : null,
        }
      : null,
    rules: rules.map((rule) => ({
      title: rule.title,
      html: rule.bodyMd
        ? renderer.render(rule.bodyMd, { idPrefix: `rule-${rule.position}`, content: { kind: 'actor', id: actor.id, apId: actor.apId } })
            .html
        : null,
    })),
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
