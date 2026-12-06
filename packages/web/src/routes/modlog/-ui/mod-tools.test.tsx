import type { ActorRef } from '@feddit-core/schema/views';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import type { ContentActionProps, ProfileActionProps } from '../../-actions/props.ts';

// The builders (which forms a viewer gets and how the address names them), and the rail panel's first paint.
vi.mock('../../../i18n/use-translate.ts', () => ({ useTranslate: () => ({ locale: 'en', t: (_area: string, key: string) => key }) }));
vi.mock('../-counts.ts', () => ({ loadBanCounts: async () => ({ posts: 0, comments: 0 }) }));

const { contentModForms, ModRailPanel, profileModForms } = await import('./mod-tools.tsx');

const t = ((_area: string, key: string) => key) as Parameters<typeof contentModForms>[0];
const actor = (id: string, kind: ActorRef['kind'] = 'Person') => ({ id, kind, handle: id, displayName: null }) as ActorRef;
const content = (change: Partial<ContentActionProps> = {}, viewer: Partial<ContentActionProps['viewer']> = {}): ContentActionProps => ({
  target: { kind: 'post', id: 'p1' },
  author: actor('author'),
  community: actor('room', 'Group'),
  removed: false,
  deleted: false,
  viewer: { actorId: 'mod', moderator: true, admin: false, ...viewer },
  back: '/post/p1',
  ...change,
});
const intents = (props: ContentActionProps) => contentModForms(t, 'post', props).map((form) => form.intent);

test('a post’s or comment’s forms follow the moderator’s rules', () => {
  expect(intents(content({}, { moderator: false }))).toEqual([]);
  expect(intents(content({}, { moderator: false, admin: true }))).toEqual(['remove', 'ban']);
  expect(intents(content({ removed: true }))).toEqual(['restore', 'ban']);
  // A deleted post keeps only the ban; one's own post, or a group's, only the removal.
  expect(intents(content({ deleted: true }))).toEqual(['ban']);
  expect(intents(content({ author: actor('mod') }))).toEqual(['remove']);
  expect(intents(content({ author: actor('bot', 'Group') }))).toEqual(['remove']);
  expect(intents(content({ deleted: true, author: actor('mod') }))).toEqual([]);
});

test('the address names a content form by its target and a ban by its person, each with the fragment of its target', () => {
  const [remove, ban] = contentModForms(t, 'comment', content({ target: { kind: 'comment', id: 'c1' } }));
  expect(remove).toMatchObject({
    panel: 'content:c1',
    id: 'mod-content-c1',
    label: 'panel.remove.comment',
    fields: { kind: 'comment', id: 'c1' },
  });
  expect(ban).toMatchObject({
    panel: 'ban:author',
    id: 'mod-ban-c1',
    label: 'panel.ban.author',
    fields: { community: 'room', person: 'author' },
  });
});

test('a profile’s forms: a community ban for a moderator, the instance ban for an admin, never on oneself', () => {
  const props = (change: Partial<ProfileActionProps> = {}): ProfileActionProps => ({
    person: actor('tobi'),
    viewer: { actorId: 'mod', moderator: true, admin: false },
    moderatedCommunities: [actor('rust', 'Group')],
    back: '/u/tobi',
    ...change,
  });
  expect(profileModForms(t, props()).map((form) => [form.panel, form.id, form.fields])).toEqual([
    ['ban:tobi', 'mod-ban-tobi', { community: 'rust', person: 'tobi' }],
  ]);
  // With several the picker is the community field.
  expect(profileModForms(t, props({ moderatedCommunities: [actor('rust', 'Group'), actor('art', 'Group')] }))[0]?.fields).toEqual({
    person: 'tobi',
  });
  const admin = props({ moderatedCommunities: [], viewer: { actorId: 'mod', moderator: false, admin: true } });
  expect(profileModForms(t, admin).map((form) => [form.panel, form.id])).toEqual([['site_ban:tobi', 'mod-site_ban-tobi']]);
  expect(profileModForms(t, props({ person: actor('mod') }))).toEqual([]);
  expect(profileModForms(t, props({ moderatedCommunities: [] }))).toEqual([]);
});

test('the rail panel draws a form as a button and a link as a link, each with the class mod.css hides or keeps without scripts', () => {
  const [remove] = contentModForms(t, 'post', content());
  const html = renderToStaticMarkup(
    <ModRailPanel items={[remove!, { id: 'modlog', label: 'Modlog', href: '/modlog/room' }]} onOpen={() => {}} />,
  );
  expect(html).toMatch(/<button[^>]*class="[^"]*mod-rail__open[^"]*"[^>]*>/);
  expect(html).toMatch(
    /<a[^>]*class="[^"]*mod-rail__link[^"]*"[^>]*href="\/modlog\/room"|<a[^>]*href="\/modlog\/room"[^>]*class="[^"]*mod-rail__link/,
  );
});
