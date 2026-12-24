import type { ActorRef } from '@feddit-core/schema/views';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import type { CommentMenuItem, CommentMenuSection } from '@feddit-core/ui/components/comment-thread';
import { BidiText, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { ShieldIcon } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Select } from '@feddit-core/ui/components/select';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { openInRouter } from '../../../shell/client-links.ts';
import type { ContentActionProps, ProfileActionProps } from '../../-actions/props.ts';
import { BanFields, destructive, ModStyles, Panel, PanelDialog, ReasonFields, type Intent } from './panels.tsx';
import { placeholders, withNames } from './rich.tsx';

/*
 * A moderator's and an admin's tools, each form described once (ModForm) and drawn by whichever renderer the page
 * needs. Every tool sits in the page's aside; where the rail gives way, a Mod tools menu stands in for it; without
 * scripts, the forms stay in place as disclosures. Each renderer draws two groups (toolGroups): what a community's
 * moderator can have ("Moderation", "Mod tools"), then what only a site admin can ("Admin", "Admin tools").
 *
 * A page:
 * 1. Builds its forms with `contentModForms(t, kind, props)` (a post or comment: remove or restore, ban the
 *    author from the community; a post: lock, pin) or `profileModForms(t, props)` (ban from a community and lift a community ban,
 *    each with a picker when there are several, and an admin's instance ban). Either returns [] to a viewer who
 *    may do none of it. A page with plain links (a community's Reports, Edit, Modlog) passes ModLink items beside
 *    or instead of forms, a dialog of its own (a community's removal) an AdminAction, and one whose header has a
 *    More menu (a profile, a community) gives them to it
 *    (-actions/page-menu.tsx) in place of ModMenu.
 * 2. Calls `const dialog = useModDialog(forms)` once.
 * 3. Renders `<ModRailPanel items onOpen={dialog.open} />` inside its <Rail>, `<ModMenu items onOpen={dialog.open} />`
 *    where the menu belongs in the page (an action row), and `<ModDialogs forms shown={dialog.shown}
 *    onClose={dialog.close} />` once, anywhere (they are modal).
 * 4. For a browser without scripts, renders `<ModPanels forms fallback testId />` in the page body: the forms
 *    in place, gone once the page hydrates.
 *
 * The menu shows only where the rail hides, by shell.css's `pb-without-rail` (the rail's own two queries:
 * `@container page (width < 62rem)` and below WIDE_AT, side-state.ts). Another element that stands in for the
 * rail takes that class on a wrapper whose own display does not matter (it is `contents` when shown).
 * Without scripts (mod.css) the menu and the rail's form buttons are hidden; a rail panel that holds a link
 * stays, since links work.
 *
 * `useModDialog` keys forms by `id`, the page fragment, unique on the page (`mod-content-<target>`,
 * `mod-ban-<target>`, `mod-<intent>-<person>`). The address opens a form when `?modFor` equals its `panel`
 * (`content:<id>`, `lock:<id>`, `ban:<person>`, `unban:<person>`, `site_ban:<person>`, as /modlog/act's refusals and a person
 * card's Ban set it) and the fragment is empty or equals its `id`: the first such form, once per navigation.
 * Closing it takes `modFor` and `modError` out of the address.
 */

/** One moderator form: how it posts (as panels.tsx's Panel) and how each renderer names it. */
export type ModForm = {
  /** The `?modFor` key: `content:<target>`, or `<intent>:<person>`. */
  panel: string;
  /** The form's element id and the address's fragment for it; unique on the page. */
  id: string;
  /** Short words for the rail's button and the menu's item: "Remove post", "Ban author". */
  label: string;
  /** The dialog's title: "Ban @tobi from !rust". */
  title: Exclude<ReactNode, null | undefined | boolean>;
  /** The in-place disclosure's summary, when it differs from the title: "Ban from !rust". */
  summary?: ReactNode;
  intent: Intent;
  /** The target, as hidden fields. */
  fields: Record<string, string>;
  back: string;
  submit: string;
  /** The form's own fields; a component here may keep state (the profile's community picker). */
  body: ReactNode;
};

/** A plain link among the tools (a community's Reports): a link in the rail, an item in the menu. */
export type ModLink = { id: string; label: string; href: string };

/** An admin's tool with a dialog of its page's own (a community's removal): a button in the rail, an item in the menu. */
export type AdminAction = CommentMenuItem;

export type ModItem = ModForm | ModLink | AdminAction;

const isLink = (item: ModItem): item is ModLink => 'href' in item;
const isAction = (item: ModItem): item is AdminAction => 'onAction' in item;

/** `admin`: it acts on the whole site, so only a site admin ever has it. `mod`: a community's moderator can have it, whoever the viewer is. */
type Scope = 'mod' | 'admin';
const scopeOf = (item: ModItem): Scope => (isAction(item) || ('intent' in item && item.intent.startsWith('site_')) ? 'admin' : 'mod');

/** The tools a page has, moderation first, each group in the order given and only when it has a tool. */
export const toolGroups = <Item extends ModItem>(items: readonly Item[]): { scope: Scope; items: Item[] }[] =>
  (['mod', 'admin'] as const)
    .map((scope) => ({ scope, items: items.filter((item) => scopeOf(item) === scope) }))
    .filter((group) => group.items.length > 0);

type Translate = ReturnType<typeof useTranslate>['t'];

/** The groups as a menu's sections, "Mod tools" and "Admin tools": a link opens in the app, a form its dialog (`onOpen`), in Mux's danger look where it takes something away. */
export const toolSections = (
  t: Translate,
  router: ReturnType<typeof useRouter>,
  items: readonly ModItem[],
  onOpen: (form: ModForm) => void,
): CommentMenuSection[] =>
  toolGroups(items).map((group) => ({
    id: group.scope,
    title: t('modlog', `tools.${group.scope}.menu`),
    items: group.items.map((item) =>
      isAction(item)
        ? item
        : isLink(item)
          ? { id: item.id, label: item.label, onAction: () => openInRouter(router, item.href) }
          : { id: item.id, label: item.label, ...(destructive(item.intent) && { variant: 'danger' }), onAction: () => onOpen(item) },
    ),
  }));

/**
 * Remove (or restore) a post or comment, lock a post, pin it in its community or (an admin) to Home, and ban its author
 * from the community: what a moderator or admin may do to it.
 */
export function contentModForms(t: Translate, kind: 'post' | 'comment', props: ContentActionProps): ModForm[] {
  const { target, author, community, removed, deleted, viewer, back, pins, locked } = props;
  if (!viewer.moderator && !viewer.admin) return [];
  // Handles from other servers, isolated in the sentences that name them.
  const names = { author: `@${author.handle}`, community: `!${community.handle}` };
  const say = (key: 'panel.target' | 'panel.ban.who') => withNames(t('modlog', key, placeholders(names)), names);
  const forms: ModForm[] = [];
  if (!deleted) {
    const intent = removed ? 'restore' : 'remove';
    forms.push({
      panel: `content:${target.id}`,
      id: `mod-content-${target.id}`,
      label: t('modlog', `panel.${intent}.${kind}`),
      title: t('modlog', `panel.${intent}.${kind}`),
      intent,
      fields: { kind, id: target.id },
      back,
      submit: t('modlog', `panel.submit.${intent}`),
      body: (
        <>
          <Text as="p" size="sm" color="muted" className="mod-note">
            {say('panel.target')}
          </Text>
          <ReasonFields required={intent === 'remove'} id={`${intent}-${target.id}`} />
        </>
      ),
    });
  }
  // A removed or deleted post takes no lock or pin, nor has one taken off (actions/moderation.ts); only the server
  // hosting a community locks and pins in it (bans/service.ts); the site's own Home is an admin's.
  if (kind === 'post' && locked !== undefined && community.local && !removed && !deleted) forms.push(lockForm(t, locked, target.id, back));
  if (kind === 'post' && pins && !removed && !deleted) {
    if (community.local) forms.push(pinForm(t, 'pin', pins.community, target.id, names, back));
    if (viewer.admin) forms.push(pinForm(t, 'site_pin', pins.home, target.id, names, back));
  }
  if (author.id !== viewer.actorId && author.kind === 'Person')
    forms.push({
      panel: `ban:${author.id}`,
      // The author may have a post and comments on one page, each with this form.
      id: `mod-ban-${target.id}`,
      label: t('modlog', 'panel.ban.author'),
      // One run each: a disclosure's trigger lays out its children as flex items, so a BidiText inside the sentence would sit apart.
      title: <BidiText text={t('modlog', 'panel.ban.title', names)} />,
      summary: <BidiText text={t('modlog', 'panel.ban.community', names)} />,
      intent: 'ban',
      fields: { community: community.id, person: author.id },
      back,
      submit: t('modlog', 'panel.submit.ban'),
      body: (
        <>
          <Text as="p" size="sm" color="muted" className="mod-note">
            {say('panel.ban.who')}
          </Text>
          <BanFields id={`ban-${target.id}`} person={author.id} community={community.id} />
          <ReasonFields required id={`ban-${target.id}`} />
        </>
      ),
    });
  return forms;
}

/** Lock a post, or take the lock off: one panel, keyed as /modlog/act answers, public and without a reason as a pin is. */
function lockForm(t: Translate, isLocked: boolean, postId: string, back: string): ModForm {
  const intent = isLocked ? 'unlock' : 'lock';
  return {
    panel: `lock:${postId}`,
    id: `mod-lock-${postId}`,
    label: t('modlog', `panel.${intent}.label`),
    title: t('modlog', `panel.${intent}.label`),
    intent,
    fields: { id: postId, public: 'on' },
    back,
    submit: t('modlog', `panel.submit.${intent}`),
    body: (
      <Text as="p" size="sm" color="muted" className="mod-note">
        {t('modlog', `panel.${intent}.note`)}
      </Text>
    ),
  };
}

/** Pin a post in its community (`pin`) or to Home (`site_pin`), or take the pin off: one panel each, keyed as /modlog/act answers. */
function pinForm(
  t: Translate,
  kind: 'pin' | 'site_pin',
  pinned: boolean,
  postId: string,
  names: { community: string },
  back: string,
): ModForm {
  const intent = pinned ? (kind === 'pin' ? 'unpin' : 'site_unpin') : kind;
  return {
    panel: `${kind}:${postId}`,
    id: `mod-${kind}-${postId}`,
    label: t('modlog', `panel.${intent}.label`),
    title:
      intent === 'pin' || intent === 'unpin' ? (
        <BidiText text={t('modlog', `panel.${intent}.title`, names)} />
      ) : (
        t('modlog', `panel.${intent}.label`)
      ),
    intent,
    // No reason to keep out of sight, so the entry is in the public modlog as a lock or a restore without one is.
    fields: { id: postId, public: 'on' },
    back,
    submit: t('modlog', `panel.submit.${intent}`),
    body: (
      <Text as="p" size="sm" color="muted" className="mod-note">
        {kind === 'pin' ? withNames(t('modlog', `panel.${intent}.note`, placeholders(names)), names) : t('modlog', `panel.${intent}.note`)}
      </Text>
    ),
  };
}

/**
 * A profile: ban the person from a community the viewer moderates where they are not banned already, lift a
 * ban the viewer may lift (`bannedFrom`), each with a picker when there are several communities, and, for an
 * admin, ban them from the whole instance.
 */
export function profileModForms(t: Translate, props: ProfileActionProps): ModForm[] {
  const { person, viewer, moderatedCommunities, bannedFrom, back } = props;
  if (person.id === viewer.actorId || person.kind !== 'Person') return [];
  const banned = new Set(bannedFrom.map((community) => community.id));
  const forms = [
    communityForm(
      t,
      'ban',
      person,
      moderatedCommunities.filter((community) => !banned.has(community.id)),
      back,
    ),
    communityForm(t, 'unban', person, bannedFrom, back),
  ].filter((form) => form !== null);
  if (viewer.admin) {
    const names = { person: `@${person.handle}` };
    forms.push({
      panel: `site_ban:${person.id}`,
      id: `mod-site_ban-${person.id}`,
      label: t('modlog', 'panel.ban.site'),
      title: t('modlog', 'panel.ban.site'),
      intent: 'site_ban',
      fields: { person: person.id },
      back,
      submit: t('modlog', 'panel.submit.ban'),
      body: (
        <>
          <Text as="p" size="sm" color="muted" className="mod-note">
            {withNames(t('modlog', 'panel.ban.siteWho', placeholders(names)), names)}
          </Text>
          <BanFields id={`site-${person.id}`} person={person.id} />
          <ReasonFields required id={`site-${person.id}`} />
        </>
      ),
    });
  }
  return forms;
}

/** A profile's ban from, or lift of a ban in, one of `communities` (named when there is one, picked when there are several); null for none. */
function communityForm(t: Translate, intent: 'ban' | 'unban', person: ActorRef, communities: ActorRef[], back: string): ModForm | null {
  if (communities.length === 0) return null;
  const only = communities.length === 1 ? communities[0] : undefined;
  const names = { author: `@${person.handle}`, community: only ? `!${only.handle}` : '' };
  const several = t('modlog', `panel.${intent}.aCommunity`);
  return {
    panel: `${intent}:${person.id}`,
    id: `mod-${intent}-${person.id}`,
    label: only ? t('modlog', `panel.${intent}.community`, { community: neutraliseBidi(names.community, '') }) : several,
    title: only ? <BidiText text={t('modlog', `panel.${intent}.title`, names)} /> : several,
    summary: only ? <BidiText text={t('modlog', `panel.${intent}.community`, names)} /> : several,
    intent,
    // With a choice, the select itself is the `community` field, so a form sent before hydration posts the chosen one.
    fields: only ? { community: only.id, person: person.id } : { person: person.id },
    back,
    submit: t('modlog', `panel.submit.${intent}`),
    body: <CommunityFields intent={intent} person={person} communities={communities} />,
  };
}

/** A profile's community ban or lift: the picker when there are several (its choice kept here), then the chosen one's note and fields. */
function CommunityFields({ intent, person, communities }: { intent: 'ban' | 'unban'; person: ActorRef; communities: ActorRef[] }) {
  const { t } = useTranslate();
  const [chosen, setChosen] = useState(communities[0]?.id);
  const community = communities.find((one) => one.id === chosen) ?? communities[0];
  if (!community) return null;
  const names = { author: `@${person.handle}`, community: `!${community.handle}` };
  const id = `${intent}-${person.id}`;
  return (
    <>
      {communities.length > 1 && (
        <Select
          label={t('modlog', 'panel.community')}
          name="community"
          value={community.id}
          onChange={setChosen}
          items={communities.map((one) => ({ id: one.id, label: neutraliseBidi(`!${one.handle}`, '') }))}
        />
      )}
      <Text as="p" size="sm" color="muted" className="mod-note">
        {withNames(t('modlog', `panel.${intent}.who`, placeholders(names)), names)}
      </Text>
      {intent === 'ban' && <BanFields id={id} person={person.id} community={community.id} />}
      <ReasonFields required={intent === 'ban'} id={id} />
    </>
  );
}

/**
 * The forms in place, as disclosures that work without scripts, an admin's after a moderator's. `fallback`: they stand
 * in for a page's rail and menu, so they are hidden while scripts load (mod.css) and gone once the page has hydrated.
 */
export function ModPanels({
  forms,
  testId,
  fallback = false,
}: {
  forms: readonly ModForm[];
  testId: string;
  fallback?: boolean | undefined;
}) {
  const hydrated = useHydrated();
  if (forms.length === 0 || (fallback && hydrated)) return null;
  return (
    <div className={fallback ? 'mod-slot mod-fallback' : 'mod-slot'} data-testid={testId}>
      <ModStyles />
      {toolGroups(forms)
        .flatMap((group) => group.items)
        .map((form) => (
          <Panel
            key={form.id}
            id={form.id}
            panel={form.panel}
            summary={form.summary ?? form.title}
            intent={form.intent}
            fields={form.fields}
            back={form.back}
            submit={form.submit}
          >
            {form.body}
          </Panel>
        ))}
    </div>
  );
}

/**
 * The aside's Moderation panel and, after it, its Admin panel, each when it has a tool: a button per form (opening its
 * dialog) or action and a link per link, side by side, wrapping when they do not fit.
 */
export function ModRailPanel({ items, onOpen }: { items: readonly ModItem[]; onOpen: (form: ModForm) => void }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  return toolGroups(items).map((group) => (
    <RailPanel key={group.scope} title={t('modlog', `tools.${group.scope}.title`)} className="mod-rail">
      <ModStyles />
      <div className="mod-rail__actions">
        {group.items.map((item) =>
          isLink(item) ? (
            <ButtonLink key={item.id} variant="neutral" size="sm" href={item.href} className="mod-rail__link">
              {item.label}
            </ButtonLink>
          ) : (
            <Button
              key={item.id}
              variant={(isAction(item) ? item.variant === 'danger' : destructive(item.intent)) ? 'danger-neutral' : 'neutral'}
              size="sm"
              className="mod-rail__open"
              aria-haspopup="dialog"
              disabled={!hydrated}
              onActivate={() => (isAction(item) ? item.onAction() : onOpen(item))}
            >
              {item.label}
            </Button>
          ),
        )}
      </div>
    </RailPanel>
  ));
}

/**
 * Mod tools: the same items as a menu, shown only where the rail hides (shell.css's `pb-without-rail`) and only
 * with scripts (mod.css): a small ghost Mux trigger, named by its first group, so Admin tools when it holds those alone.
 * Two groups are titled; one is what the trigger says.
 */
export function ModMenu({
  items,
  onOpen,
  size = 'sm',
}: {
  items: readonly ModItem[];
  onOpen: (form: ModForm) => void;
  /** Its trigger's: `xs` in a comment's action row. */
  size?: 'sm' | 'xs';
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const router = useRouter();
  const sections = toolSections(t, router, items, onOpen);
  const [first] = sections;
  if (!first) return null;
  const itemsOf = (section: CommentMenuSection) =>
    section.items.map((item) => (
      <Menu.Item key={item.id} id={item.id} variant={item.variant} onAction={item.onAction}>
        {item.label}
      </Menu.Item>
    ));
  return (
    <span className="pb-without-rail">
      <ModStyles />
      <Menu.Root className="mod-menu">
        <Menu.Trigger variant="ghost" size={size} disabled={!hydrated}>
          <ShieldIcon aria-hidden="true" />
          {first.title}
        </Menu.Trigger>
        <Menu.Popup placement="bottom-start">
          <Menu.List aria-label={first.title}>
            {sections.length === 1
              ? itemsOf(first)
              : sections.map((section) => (
                  <Fragment key={section.id}>
                    {section !== first && <Menu.Separator />}
                    <Menu.Section title={section.title}>{itemsOf(section)}</Menu.Section>
                  </Fragment>
                ))}
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
    </span>
  );
}

/** Which form's dialog is shown: the form as it was when opened, and whether it is open (false while it closes). */
export type ModDialogState = { form: ModForm; open: boolean };

/**
 * Which dialog is open. Besides the buttons, an address that names a form opens it, on arrival and on each
 * navigation: `?modFor=<panel>` (a refusal comes back so, as does a person card's Ban) with no fragment or the
 * form's `id` as its fragment. The first form that matches opens.
 */
export function useModDialog(forms: readonly ModForm[]) {
  const router = useRouter();
  const location = useLocation();
  const [shown, setShown] = useState<(ModDialogState & { path: string }) | null>(null);
  const modFor = new URLSearchParams(location.searchStr).get('modFor');
  const hash = location.hash.replace(/^#/, '');
  const named = modFor === null ? undefined : forms.find((form) => form.panel === modFor && (!hash || hash === form.id));
  // Once per navigation: a success's reload, which turns Remove into Restore, does not open it again.
  const entry = location.state.__TSR_key ?? location.href;
  const handled = useRef<string>(undefined);
  useEffect(() => {
    if (!named || handled.current === entry) return;
    handled.current = entry;
    setShown({ form: named, open: true, path: location.pathname });
  }, [named, entry, location.pathname]);
  // Another page's (the router reuses the component from one post to the next) is not this one's.
  const here = shown?.path === location.pathname ? shown : null;
  return {
    shown: here,
    open: (form: ModForm) => setShown({ form, open: true, path: location.pathname }),
    // Closed, the address no longer names it, so the same link (a card's Ban again) opens it once more.
    close: () => {
      setShown((current) => current && { ...current, open: false });
      if (!named) return;
      const params = new URLSearchParams(location.searchStr);
      params.delete('modFor');
      params.delete('modError');
      const search = params.size ? `?${params}` : '';
      void router.navigate({ href: `${location.pathname}${search}`, replace: true, resetScroll: false });
    },
  };
}

/**
 * Each form in its centred dialog, one open at a time; all stay mounted, so a refusal in the address is read when
 * the page loads and focus goes back to what opened it. A closing dialog keeps the form it opened with: after a
 * removal the reload turns its form into Restore under the same id, or takes it away.
 */
export function ModDialogs({ forms, shown, onClose }: { forms: readonly ModForm[]; shown: ModDialogState | null; onClose: () => void }) {
  const kept = shown && !shown.open ? shown.form : null;
  const list = kept && !forms.some((form) => form.id === kept.id) ? [...forms, kept] : forms;
  const change = (open: boolean) => !open && onClose();
  return list.map((live) => {
    const form = kept?.id === live.id ? kept : live;
    return (
      <PanelDialog
        key={form.id}
        title={form.title}
        open={shown?.open === true && shown.form.id === form.id}
        onOpenChange={change}
        panel={form.panel}
        intent={form.intent}
        fields={form.fields}
        back={form.back}
        submit={form.submit}
      >
        {form.body}
      </PanelDialog>
    );
  });
}
