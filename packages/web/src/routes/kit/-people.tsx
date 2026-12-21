import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { FeedRowActions } from '@feddit-core/ui/components/feed-row-actions';
import { InfoIcon, LockIcon, PencilIcon, SettingsIcon, UserRoundIcon } from '@feddit-core/ui/components/icons';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Prose } from '@feddit-core/ui/components/prose';
import type { ReactNode } from 'react';
import type { ProfileData } from '../u/$handle/-load.ts';
import { ProfileHero } from '../u/$handle/-ui/profile-hero.tsx';
import profileCss from '../u/$handle/-ui/profile.css?url';
import { YouLinks } from '../you/-ui/you-parts.tsx';
import youCss from '../you/-ui/you.css?url';
import { now, people } from './-samples.ts';
import type { Composition } from './-states.tsx';

// The people area's state pages (/kit/<key>): a profile's header and tabs, and the You page's parts,
// registered in -states.tsx. Sample content is invented. Each sample loads its route's stylesheet (React
// hoists and dedupes it) inside the class its route gives <main>, so the phone sizes apply as they do there.

function Styled({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  return (
    <div className={className}>
      <link rel="stylesheet" href={href} precedence="default" />
      {children}
    </div>
  );
}

const person: ProfileData = {
  person: people.mira,
  initial: 'M',
  avatarSrc: null,
  bioHtml: '<p>I walk the <strong>Blue Mountains</strong> and write about the tracks.</p>',
  joinedAt: '2024-03-02T09:00:00Z',
  counts: { posts: 128, comments: 2_045 },
  badges: { admin: false, moderator: true, bot: false, you: true },
  home: { host: 'lantern.example', age: '3h' },
  state: 'live',
  blocked: null,
  moderatedCommunities: [],
  bannedFrom: [],
  moderates: [],
  moderatesMore: false,
  homeSoftware: null,
  indexable: true,
  hasFeed: true,
  viewer: null,
  tab: 'posts',
  sort: 'new',
  after: null,
  entries: [],
  next: null,
  now: now.toISOString(),
};

/** One's own: Edit profile, then the menu. */
function Hero() {
  return (
    <Styled href={profileCss} className="prof">
      <ProfileHero
        data={person}
        wide
        actions={
          <>
            <ButtonLink href="/kit/profile-header#edit" variant="neutral">
              <PencilIcon />
              Edit profile
            </ButtonLink>
            <FeedRowActions
              size="md"
              labels={{ more: 'More actions for Mira', list: 'Profile actions', copy: 'Copy link' }}
              onCopy={() => undefined}
              status=""
              settings={{ label: 'Settings', run: () => undefined }}
            />
          </>
        }
      >
        <Prose html={person.bioHtml ?? ''} className="prof-bio" />
      </ProfileHero>
    </Styled>
  );
}

/** A profile's tabs where the aside gives way, About among them; `current` is the tab shown. */
function Tabs({ current }: { current?: 'posts' }) {
  const tab = (id: string, label: string) => ({ to: `/kit/profile-tabs?tab=${id}`, active: current === id, label });
  return (
    <Styled href={profileCss} className="prof">
      <LinkTabs
        aria-label={`Activity, ${current ? 'Posts current' : 'none current'}`}
        items={[tab('overview', 'Overview'), tab('posts', 'Posts'), tab('comments', 'Comments'), tab('about', 'About')]}
      />
    </Styled>
  );
}

function Links() {
  return (
    <Styled href={youCss} className="you">
      <YouLinks
        title="Account"
        links={[
          { href: '/kit/you-links#profile', label: 'Profile', icon: UserRoundIcon },
          { href: '/kit/you-links#settings', label: 'Settings', icon: SettingsIcon },
        ]}
      />
      <YouLinks
        title="Sample site"
        links={[
          { href: '/kit/you-links#about', label: 'About', icon: InfoIcon },
          { href: '/kit/you-links#privacy', label: 'Privacy', icon: LockIcon },
        ]}
      />
    </Styled>
  );
}

export const peoplePieces: Readonly<Record<string, Composition>> = {
  'profile-header': { name: 'Profile header', states: { rest: Hero } },
  'profile-tabs': {
    name: 'Profile tabs',
    states: { rest: () => <Tabs />, selected: () => <Tabs current="posts" /> },
  },
  'you-links': { name: 'You page links', states: { rest: Links } },
};
