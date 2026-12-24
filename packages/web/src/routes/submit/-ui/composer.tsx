import { insertSpoiler } from '@feddit-core/core/markdown/toolbar';
import { normalizeTitle, postTitleMaxLength } from '@feddit-core/core/posts/input';
import { markdownMaxLength } from '@feddit-core/schema/markdown';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink, IconLink } from '@feddit-core/ui/components/button-link';
import { CloseIcon, TypeIcon } from '@feddit-core/ui/components/icons';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { ToggleButton } from '@feddit-core/ui/components/toggle-button-group';
import { BareTextArea } from '@feddit-core/ui/composer/bare-text-area';
import { PreviewText, useMarkdownText } from '@feddit-core/ui/composer/markdown-text';
import { MarkdownBar, MarkdownViews } from '@feddit-core/ui/composer/markdown-tools';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useKeyboardRoom } from '@feddit-core/ui/composer/use-keyboard-room.ts';
import { useBlocker, useCanGoBack, useRouter } from '@tanstack/react-router';
import { type } from 'arktype';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { openInRouter } from '../../../shell/client-links.ts';
import { forgetKept } from '../../../shell/kept-pages.ts';
import { directoryPaths, postPath } from '../../../shell/paths.ts';
import { RailInfo } from '../../../shell/rail-info.tsx';
import { Rail } from '../../../shell/rail.tsx';
import { altTextMaxLength, problemsOf, wholeAddress } from '../-fields.ts';
import { loadCommunityPanel, previewBody } from '../-load.ts';
import {
  asComposerError,
  errorField,
  type CommunityPanel,
  type ComposerData,
  type ComposerError,
  type ErrorField,
  type PostType,
} from '../-types.ts';
import { AlreadyNotice } from './already.tsx';
import { AttachButtons, LinkAttached, LinkField, PictureAttached } from './attachment.tsx';
import { CommunityPill, type Chosen } from './community-pill.tsx';
import { CommunityAbout } from './community-about.tsx';
import { DraftsMenu } from './drafts-menu.tsx';
import {
  forgetDraft,
  openDraft,
  saveDraft,
  stillHeld,
  takeOverOldDrafts,
  takeReopened,
  type Draft,
  type DraftPost,
  type Held,
} from './drafts.ts';
import { ErrorText } from './error-text.tsx';
import { useEditorLabels } from './labels.ts';
import { Leaving, type Keeps } from './leaving.tsx';
import { pastedIn, pictureAmong, type Found } from './pasted.ts';
import { PlainAttachments, PlainCommunity, PlainNsfw } from './plain.tsx';
import { useAlready } from './use-already.ts';
import { useLinkCard } from './use-link-card.ts';

const Answer = type({ 'redirect?': 'string', 'error?': 'string', 'minutes?': 'number' });

/**
 * Posts the form as fetch would, through XMLHttpRequest because only it reports how much of the
 * body has gone (the picture's progress bar). Resolves with the answer's text; rejects when the
 * connection fails.
 */
function send(action: string, body: FormData, onProgress: (percent: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', action);
    request.setRequestHeader('accept', 'application/json');
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener('load', () => resolve(request.responseText));
    request.addEventListener('error', () => reject(new Error('network')));
    request.addEventListener('abort', () => reject(new Error('network')));
    request.send(body);
  });
}

const parseAnswer = (text: string) => {
  try {
    return Answer(JSON.parse(text));
  } catch {
    return undefined;
  }
};

/** From here on the title says how much of its room is used. */
const titleCountFrom = postTitleMaxLength - 40;

export type ReadyData = Extract<ComposerData, { status: 'ready' }>;

export interface ComposerProps {
  data: ReadyData;
  /** The page's bar on a computer (shell/view-header.tsx). */
  header: ReactNode;
  /** The refusal the page was reached by, without JavaScript. */
  error?: ComposerError;
  /** With a post limit refusal: the minutes until the next post can be made. */
  minutes?: number | undefined;
}

interface Form {
  community: Chosen | null;
  title: string;
  body: string;
  /** The attached link; one of this, `linking` and `picture`. */
  link: string | null;
  /** What stands in the Link field; null while it is not open. */
  linking: string | null;
  picture: { file: File; src: string } | null;
  alt: string;
  nsfw: boolean;
}

/** There is something for a draft to keep. */
const hasWords = ({ title, body, link, linking }: Form) => Boolean(title.trim() || body.trim() || link || linking?.trim());
/** Something was written or attached: a community or NSFW alone is nothing to lose. */
const started = (form: Form) => hasWords(form) || form.picture !== null;
/** What a draft would keep of it. */
const keeping = (form: Form): Keeps => (form.picture === null ? 'all' : hasWords(form) ? 'words' : 'picture');

const draftOf = ({ community, title, body, link, linking, nsfw }: Form): DraftPost => ({
  community: community && { id: community.id, name: community.name },
  title,
  url: link ?? linking?.trim() ?? '',
  body,
  nsfw,
});

/** An address as the form holds it: attached when it is whole, else still in the Link field. */
const linked = (url: string): Pick<Form, 'link' | 'linking'> => {
  const whole = wholeAddress(url);
  return { link: whole, linking: whole === null && url !== '' ? url : null };
};

/** What the form starts with: the post being edited or nothing, under what was typed before a refusal without JavaScript or a post to cross-post. */
function startingForm({ edit, kept, selected, panel, communities }: ReadyData): Form {
  const row = communities.find(({ id }) => id === selected);
  const community = row ? { ...row, picture: panel?.picture ?? null } : panel && { ...panel, name: panel.title };
  const typed = kept ?? {
    title: edit?.title ?? '',
    url: edit?.url ?? '',
    body: edit?.bodyMd ?? '',
    alt: '',
    nsfw: edit?.sensitive ?? false,
  };
  const { link, linking } = linked(typed.url);
  return {
    community,
    title: typed.title,
    body: typed.body,
    link,
    // An edited link post always has a link to give.
    linking: edit?.url && link === null ? typed.url : linking,
    picture: null,
    alt: typed.alt,
    nsfw: typed.nsfw,
  };
}

/**
 * Create post, and with `data.edit` the author's edit (composer-page): one pill for the community, then the post as it
 * will read. There is no type to choose: a post is a link post or a picture post by what is attached, by hand or by
 * pasting and dropping, and a text post otherwise. A plain form underneath: without JavaScript, or sent before the page
 * hydrates, it posts to /submit with every field in sight (plain.tsx); hydrated, it posts by fetch and keeps what was
 * written through a refusal, and by itself as a draft when the page is left. One layout, by CSS alone, for a computer
 * and for a phone, where it fills the window (submit.css), so nothing is built again as it hydrates.
 */
export function Composer({ data, header, error: initialError, minutes: initialMinutes }: ComposerProps) {
  const { t } = useTranslate();
  const labels = { ...useEditorLabels(), link: t('composer', 'editor.textLink') };
  const { edit, actorId, kept, communities } = data;
  const [form, setForm] = useState(() => startingForm(data));
  const [panel, setPanel] = useState<CommunityPanel | null>(data.panel);
  const [panelFailed, setPanelFailed] = useState(false);
  const [errors, setErrors] = useState<readonly ComposerError[]>(initialError ? [initialError] : []);
  const [minutes, setMinutes] = useState(initialMinutes);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [formatting, setFormatting] = useState(false);
  const [dropping, setDropping] = useState(false);
  /** The way out that waits for an answer about what was written. */
  const [leaving, setLeaving] = useState<{
    keeps: Keeps;
    /** Where to, once it is saved or let go. */
    out: () => void;
    /** Saved for the next Create post (Browse all communities). */
    reopen?: boolean;
    /** The way out is another draft, so this form's own stays in the list. */
    opening?: boolean;
  } | null>(null);
  const hydrated = useHydrated();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const toast = useToast();
  useKeyboardRoom();

  const formElement = useRef<HTMLFormElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const titleArea = useRef<HTMLTextAreaElement>(null);
  const attachButton = useRef<HTMLButtonElement>(null);
  const latest = useRef(form);
  const sending = useRef(false);
  /** Saved, discarded or kept: there is nothing more to keep as the page goes, until something is written again. */
  const finished = useRef(false);
  /** Posted: nothing is kept from here on. */
  const posted = useRef(false);
  const shown = useRef(true);
  const panelRequest = useRef(0);
  /** The draft this form was opened from or last kept as, and its words then. */
  const own = useRef<{ held: Held; words: string } | null>(null);
  /** The title the link's page gave, so taking the link off takes it along. */
  const givenTitle = useRef<string | null>(null);
  /** Addresses taken off their card: pasted again they stay text. */
  const refused = useRef(new Set<string>());
  /** Whether anything was typed: text typed before the page hydrated reaches change() before the effect below runs. */
  const typed = useRef(false);

  const editsPicture = edit?.image ?? null;

  function change(patch: Partial<Form>) {
    typed.current = true;
    // The page can still be there: Back from Create post opened on Create post, or a slow next page.
    finished.current = false;
    const about = Object.keys(patch);
    // What is said of the changed field goes, and what the server said of the whole post; the others' stay.
    setErrors((now) => now.filter((code) => !fieldsOf(about).includes(errorField(code))));
    setForm((current) => ({ ...current, ...patch }));
  }

  const card = useLinkCard(editsPicture ? null : form.link, {
    asks: data.previews,
    given: edit?.url ? { url: edit.url, picture: edit.thumbnail } : null,
    onTitle: (title) => {
      // Never over a title the person has begun.
      if (latest.current.title.trim() !== '') return;
      givenTitle.current = title;
      change({ title });
    },
  });
  // An edit's own community has its link: that is the post itself.
  const already = useAlready(edit ? null : form.link, kept && data.already && { url: kept.url.trim(), found: data.already });
  const text = useMarkdownText({
    value: form.body,
    onChange: (body) => change({ body }),
    labels,
    renderPreview: async (source) => {
      const rendered = await previewBody({ data: { source, ...(edit && { postId: edit.id }) } });
      if (!rendered) throw new Error('preview refused');
      return rendered.html;
    },
    onSubmitShortcut: () => formElement.current?.requestSubmit(),
  });

  useEffect(() => {
    latest.current = form;
  });
  const src = form.picture?.src;
  useEffect(() => (src === undefined ? undefined : () => URL.revokeObjectURL(src)), [src]);

  // ---------- the community ----------

  function loadPanel(id: string | null) {
    const request = ++panelRequest.current;
    setPanel(null);
    setPanelFailed(false);
    if (id === null) return;
    void loadCommunityPanel({ data: { id } }).then(
      ({ panel: next }) => {
        if (request !== panelRequest.current) return;
        setPanel(next);
        setForm((current) =>
          current.community?.id !== id
            ? current
            : // Gone since the list was made (removed, deleted): it is not a choice any more.
              {
                ...current,
                community: next && { id, handle: next.handle, name: next.title, initial: next.initial, picture: next.picture },
              },
        );
      },
      () => request === panelRequest.current && setPanelFailed(true),
    );
  }

  // ---------- drafts ----------

  /** A cross-post as it was opened: the words are the other post's, so there is nothing of the person's to keep. */
  const untouched = () => data.crossPosted && !typed.current;

  /** Whether everything written is already in this form's own draft, as it stands in the browser now. */
  const isKept = (last: Form) =>
    last.picture === null &&
    own.current !== null &&
    own.current.words === JSON.stringify(draftOf(last)) &&
    stillHeld(actorId, own.current.held);

  function keep(last: Form, reopen = false): boolean {
    const post = draftOf(last);
    const held = saveDraft(actorId, post, { over: own.current?.held, reopen });
    if (held) own.current = { held, words: JSON.stringify(post) };
    return held !== null;
  }
  const said = (last: Form) => t('composer', last.picture ? 'draft.saved.words' : 'draft.saved');

  /**
   * On the way out: what is written becomes a draft by itself. 'lost' when the browser would not keep it, 'picture'
   * when there is only a picture, which no draft keeps, null when there is nothing to lose.
   */
  function keepLeaving(): 'kept' | 'lost' | 'picture' | null {
    const last = latest.current;
    if (edit || posted.current || finished.current || untouched()) return null;
    if (!hasWords(last)) return last.picture && 'picture';
    if (isKept(last)) return null;
    if (!keep(last)) return 'lost';
    finished.current = true;
    return 'kept';
  }

  /** Lays a draft over the form. `into` is the community asked for in the address, which wins over the draft's. */
  function lay({ draft, held }: { draft: Draft; held: Held }, into: Chosen | null) {
    const { community, title, body, url, nsfw } = draft;
    const row = communities.find(({ id }) => id === community?.id);
    const next: Form = {
      community:
        into ??
        (row
          ? { ...row, picture: panel?.id === row.id ? panel.picture : null }
          : community && { id: community.id, handle: '', name: community.name ?? '', initial: '', picture: null }),
      title,
      body,
      ...linked(url),
      picture: null,
      alt: '',
      nsfw,
    };
    own.current = { held, words: JSON.stringify(draftOf(next)) };
    givenTitle.current = null;
    text.setView('write');
    setErrors([]);
    setForm(next);
    if (!next.community || next.community.id !== panel?.id) loadPanel(next.community?.id ?? null);
  }

  // On arrival with nothing typed: what Browse all communities carried is back. Every other draft waits in its menu.
  useEffect(() => {
    if (edit) return;
    takeOverOldDrafts(actorId, (id) => communities.find((row) => row.id === id)?.name ?? null);
    if (kept || typed.current) return;
    const left = takeReopened(actorId);
    if (left) lay(left, form.community);
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  // Leaving by Back or a link keeps it before the page goes, so a browser that will not keep it can ask first (below);
  // closing the window asks in the browser's own words.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      // Create post pressed on Create post, or a `#` link: the form stays.
      if (next.pathname === current.pathname) return false;
      const outcome = keepLeaving();
      if (outcome === 'kept') toast.add(said(latest.current));
      return outcome === 'lost' || outcome === 'picture';
    },
    enableBeforeUnload: () => ['lost', 'picture'].includes(keepLeaving() ?? ''),
    withResolver: true,
  });

  // However else it goes (another person signing in, another post to edit, a window closed without a word), it stays too.
  useEffect(() => {
    // Set again for a second mount (Strict Mode).
    shown.current = true;
    const closed = () => void keepLeaving();
    window.addEventListener('pagehide', closed);
    return () => {
      window.removeEventListener('pagehide', closed);
      shown.current = false;
      const outcome = keepLeaving();
      if (outcome === 'kept') toast.add(said(latest.current));
      if (outcome === 'lost') toast.add(t('composer', 'draft.notSaved'), { variant: 'danger' });
    };
    // It reads refs; the person and the post are the form's key (index.tsx).
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  function openFromMenu(id: string) {
    // The form is still the post on its way: its draft goes when that arrives.
    if (sending.current) return;
    const last = latest.current;
    if (keeping(last) === 'picture') return setLeaving({ keeps: 'picture', out: () => layStored(id), opening: true });
    // What is being written makes room for it, kept.
    if (hasWords(last) && !isKept(last)) {
      if (!keep(last)) return toast.add(t('composer', 'draft.notSaved'), { variant: 'danger' });
      toast.add(said(last));
    }
    layStored(id);
  }
  function layStored(id: string) {
    const found = openDraft(actorId, id);
    if (found) lay(found, null);
  }

  // ---------- leaving ----------

  /** To `to`, or back to where the person came from. */
  function move(to: string | null) {
    if (to !== null) openInRouter(router, to);
    else if (canGoBack) router.history.back();
    else void router.navigate({ to: '/' });
  }
  /** Out of the page, with nothing more to keep. */
  function go(to: string | null) {
    finished.current = true;
    move(to);
  }

  const ask = () => setLeaving({ keeps: keeping(form), out: () => go(null) });

  function close(event: MouseEvent) {
    // A plain link underneath, for a page without scripts and for a new tab.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // On its way: like Back, it is kept in case the post is refused.
    if (sending.current) move(null);
    else if (started(form) && !isKept(form) && !untouched()) ask();
    else go(null);
  }

  /** Discarded: gone from the form as well, which can still be there after Back (Create post opened on Create post). */
  function letGo() {
    finished.current = true;
    own.current = null;
    givenTitle.current = null;
    setLeaving(null);
    setForm((current) => ({ ...current, title: '', body: '', link: null, linking: null, picture: null, alt: '' }));
  }

  /** Off to the directory, with what was written waiting for the next Create post. */
  function browse() {
    const out = () => go(directoryPaths.browse);
    if (!started(form)) return out();
    if (form.picture) return setLeaving({ keeps: keeping(form), out, reopen: true });
    if (keep(form, true)) out();
    else setLeaving({ keeps: 'nothing', out });
  }

  // ---------- the link and the picture ----------

  const taken = form.link !== null || form.picture !== null;
  const attachLink = (url: string) => change({ link: url, linking: null });
  function attach(found: Found | null): boolean {
    if (found === null || edit) return false;
    if (found.kind === 'link') {
      if (taken || refused.current.has(found.url)) return false;
      attachLink(found.url);
      return true;
    }
    // Another picture takes the first one's place; a link keeps it.
    if (!data.uploads || form.link !== null) return false;
    if (found.kind === 'unsupported') setErrors(['media.unsupported_type']);
    // The alt text describes the picture it was written for.
    else change({ picture: { file: found.file, src: URL.createObjectURL(found.file) }, linking: null, ...(form.picture && { alt: '' }) });
    return true;
  }
  function detach() {
    if (form.link !== null) refused.current.add(form.link);
    const given = form.title === givenTitle.current;
    givenTitle.current = null;
    // An edited link post keeps a link: its field opens for another.
    change({ link: null, linking: edit ? '' : null, picture: null, alt: '', ...(given && { title: '' }) });
    if (!edit) requestAnimationFrame(() => attachButton.current?.focus());
  }

  // Pasting anywhere on the page that is not another field, and dropping a file anywhere in the window: the browser would
  // open a file dropped beside the form in the form's place.
  const catching = useRef(attach);
  useEffect(() => {
    catching.current = attach;
  });
  useEffect(() => {
    const words = (target: EventTarget | null) => target instanceof HTMLTextAreaElement && formElement.current?.contains(target);
    const onPaste = (event: ClipboardEvent) => {
      const { target, clipboardData } = event;
      if (event.defaultPrevented || !clipboardData) return;
      if (!words(target) && target instanceof Element && target.closest('input, textarea, select, [contenteditable], [role$="dialog"]'))
        return;
      const found = pastedIn(clipboardData);
      if (catching.current(found)) event.preventDefault();
    };
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;
    const onDragOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setDropping(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDropping(false);
    };
    const onDrop = (event: DragEvent) => {
      setDropping(false);
      if (!carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      catching.current(pictureAmong(event.dataTransfer.files));
    };
    document.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // ---------- sending ----------

  /** The link is a cross-posted picture, whose alt text came with it. */
  const describes = Boolean(kept?.alt) && form.link !== null && form.link === kept?.url.trim();
  const kind: PostType = form.picture ? 'image' : form.link !== null || form.linking !== null || edit?.url ? 'link' : 'text';
  const url = form.link ?? form.linking?.trim() ?? '';

  /** Shows what is wrong, each at its field, and goes to the first of it. */
  function refuse(codes: readonly ComposerError[], left?: number) {
    setErrors(codes);
    setMinutes(left);
    if (codes.includes('body.too_long')) text.setView('write');
    // Once it is drawn: the message, and the field a message can open.
    requestAnimationFrame(() => {
      const first = codes[0] === undefined ? null : errorField(codes[0]);
      const named = (field: string) => formElement.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
      const at: Record<ErrorField, HTMLElement | null | undefined> = {
        community: pill.current,
        title: titleArea.current,
        url: named('url'),
        image: named('alt') ?? attachButton.current,
        alt: named('alt'),
        body: text.textArea.current,
      };
      if (first === null) formElement.current?.querySelector('.cmp__said')?.scrollIntoView({ block: 'center' });
      else at[first]?.focus();
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The shortcut submits past a busy button.
    if (sending.current || closed) return;
    const found = problemsOf({
      creating: !edit,
      community: form.community?.id ?? null,
      type: kind,
      title: form.title,
      url,
      body: form.body,
      alt: form.alt,
      hasImage: form.picture !== null,
    });
    if (found.length > 0) return refuse(found);
    const body = new FormData();
    if (form.community && !edit) body.set('community', form.community.id);
    body.set('type', kind);
    body.set('title', form.title);
    if (kind === 'link') body.set('url', url);
    body.set('body', form.body);
    if (form.nsfw || panel?.sensitive) body.set('nsfw', 'on');
    if (describes) body.set('alt', form.alt);
    if (form.picture) {
      body.set('alt', form.alt);
      body.set('image', form.picture.file);
    }
    /** The form's draft as it is sent, and its words: one kept since with other words is not this post's. */
    const before = own.current;
    const words = JSON.stringify(draftOf(form));
    sending.current = true;
    setBusy(true);
    setErrors([]);
    if (form.picture) setProgress(0);
    try {
      const answer = parseAnswer(await send(action, body, (percent) => form.picture && setProgress(percent)));
      // Not JSON at all (a proxy's error page): the server did not decide this, and nothing is wrong with the connection.
      if (!answer || answer instanceof type.errors) return refuse(['generic']);
      if (answer.redirect === undefined) return refuse([asComposerError(answer.error) ?? 'generic'], answer.minutes);
      posted.current = true;
      // Its own draft, also the one kept as the person went on elsewhere while it was sending.
      const kept = own.current;
      if (kept && (kept === before || kept.words === words)) forgetDraft(actorId, kept.held);
      // Sent by XMLHttpRequest, which the fetch seam does not see: the post and the feeds are read again.
      forgetKept(router);
      // In the form's place in the history, so Back goes to where the person came from.
      if (shown.current) void router.navigate({ href: answer.redirect, replace: true });
    } catch {
      refuse(['network']);
    } finally {
      sending.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  // ---------- what is said ----------

  const says = (field: ErrorField | null): ReactNode => {
    const code = errors.find((each) => errorField(each) === field);
    return code && <ErrorText code={code} minutes={minutes} />;
  };
  const titleLength = [...normalizeTitle(form.title)].length;
  const titleError = says('title') ?? (titleLength > postTitleMaxLength && t('composer', 'error.title.too_long'));
  const bodyError = says('body') ?? (form.body.length > markdownMaxLength && t('composer', 'error.body.too_long'));
  const altError = says('alt') ?? (form.alt.length > altTextMaxLength && t('composer', 'error.alt.too_long'));
  const closed = panel?.closed ?? communities.find(({ id }) => id === form.community?.id)?.closed ?? null;
  const without = form.community === null ? 'choose' : panelFailed ? 'failed' : 'loading';
  const forced = panel?.sensitive === true;
  // An edit names its post in the address the form posts to (-submit.ts reads it there).
  const action = edit ? `/submit?${new URLSearchParams({ edit: edit.id })}` : '/submit';
  const name = t('composer', edit ? 'title.edit' : 'title.create');
  const out = edit ? postPath(edit.id) : '/';
  const sendLabel = t('composer', edit ? 'actions.save' : 'actions.post');
  // Without scripts another community can be chosen that takes the post: the server says no to this one.
  const sendButton = (
    <Button type="submit" variant="primary" size="sm" pending={busy} disabled={hydrated && closed !== null}>
      {sendLabel}
    </Button>
  );
  const nsfwNote = forced && (
    <Text as="p" size="sm" color="muted" className="cmp__flat">
      {t('composer', 'nsfw.forced')}
    </Text>
  );

  return (
    <>
      <main className="pb-page cmp-page">
        {header}
        <form
          ref={formElement}
          className="cmp"
          method="post"
          action={action}
          encType="multipart/form-data"
          noValidate
          aria-busy={busy}
          onSubmit={(event) => void submit(event)}
        >
          <div className="cmp__bar">
            <IconLink
              href={out}
              className="cmp__close"
              aria-label={t('composer', edit ? 'actions.cancel' : 'close')}
              onClick={edit ? undefined : close}
            >
              <CloseIcon />
            </IconLink>
            <Text as="h1" variant="label" className="cmp__name">
              {name}
            </Text>
            <span className="cmp__send">{sendButton}</span>
          </div>

          <div className="cmp__page">
            <div className="cmp__top">
              {edit ? (
                <Text as="p" size="sm" className="cmp__flat cmp__editing">
                  {t('composer', 'edit.in', { community: panel ? `!${panel.handle}` : '' })}
                </Text>
              ) : (
                <>
                  <CommunityPill
                    ref={pill}
                    communities={communities}
                    truncated={data.pickerTruncated}
                    chosen={form.community}
                    disabled={busy}
                    error={says('community')}
                    onChoose={(community) => {
                      change({ community });
                      loadPanel(community.id);
                    }}
                    onBrowse={browse}
                    already={already}
                  />
                  {!hydrated && (
                    <PlainCommunity
                      communities={communities}
                      truncated={data.pickerTruncated}
                      value={form.community?.id ?? null}
                      already={already}
                      error={says('community')}
                    />
                  )}
                </>
              )}
              {form.community && (
                <span className="cmp__info cmp-scripted">
                  <RailInfo label={t('composer', 'panel.label')} className="cm-rail">
                    <CommunityAbout panel={panel} without={without} idPrefix="info-" />
                  </RailInfo>
                </span>
              )}
              <span className="cmp__gap cmp-scripted" />
              {!edit && (
                <DraftsMenu
                  actorId={actorId}
                  disabled={busy}
                  onOpen={openFromMenu}
                  onDeleted={(id) => {
                    if (own.current?.held.id === id) own.current = null;
                  }}
                />
              )}
            </div>

            {closed ? (
              <Notice tone="danger" role="alert" className="cmp__said">
                <ErrorText code={closed === 'banned' ? 'community.banned' : 'community.posting_restricted'} />
              </Notice>
            ) : (
              says(null) && (
                <Notice tone="danger" role="alert" className="cmp__said">
                  {says(null)}
                </Notice>
              )
            )}

            {!closed && <AlreadyNotice community={form.community?.id} already={already} />}

            <div className="cmp__writing">
              <BareTextArea
                ref={titleArea}
                look="title"
                name="title"
                rows={1}
                label={t('composer', 'title.label')}
                placeholder={t('composer', form.link !== null && !edit ? 'title.optional' : 'title.label')}
                value={form.title}
                onChange={(title) => change({ title: title.replace(/\s*\n\s*/g, ' ') })}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  // One line, however it wraps.
                  event.preventDefault();
                  if (event.metaKey || event.ctrlKey) formElement.current?.requestSubmit();
                }}
                description={titleLength > titleCountFrom && t('composer', 'title.count', { count: titleLength, max: postTitleMaxLength })}
                error={titleError}
              />
              {editsPicture ? (
                <PictureAttached src={editsPicture} alt="" />
              ) : form.picture ? (
                <PictureAttached
                  src={form.picture.src}
                  alt={form.alt}
                  altError={altError}
                  error={
                    says('image') && (
                      <Text as="p" size="sm" role="alert" className="cmp__wrong">
                        {says('image')}
                      </Text>
                    )
                  }
                  progress={progress}
                  onAlt={(alt) => change({ alt })}
                  onRemove={detach}
                />
              ) : (
                <div className="cmp__attachment cmp-scripted">
                  {form.link !== null && (
                    <LinkAttached
                      url={form.link}
                      {...card}
                      alt={describes ? { value: form.alt, error: altError, onChange: (alt) => change({ alt }) } : undefined}
                      onRemove={detach}
                    />
                  )}
                  {form.linking !== null && (
                    <LinkField
                      value={form.linking}
                      error={says('url')}
                      onChange={(linking) => change({ linking })}
                      onAttach={attachLink}
                      onWrong={() => refuse([form.linking?.trim() ? 'url.invalid' : 'url.required'])}
                      onCancel={edit ? undefined : () => change({ linking: null })}
                    />
                  )}
                  {form.link !== null && says('url') && (
                    <Text as="p" size="sm" role="alert" className="cmp__wrong">
                      {says('url')}
                    </Text>
                  )}
                  {says('image') && (
                    <Text as="p" size="sm" role="alert" className="cmp__wrong">
                      {says('image')}
                    </Text>
                  )}
                </div>
              )}
              {!hydrated && (
                <PlainAttachments
                  url={kept?.url ?? edit?.url ?? ''}
                  alt={kept?.alt ?? ''}
                  editing={edit !== null}
                  picture={editsPicture !== null}
                  text={edit !== null && edit.url === null}
                  uploads={data.uploads}
                  urlError={says('url')}
                  imageError={says('image')}
                  altError={says('alt')}
                />
              )}
              {/* It stays mounted while previewing, so its text and its undo do. */}
              <div hidden={text.view === 'preview'}>
                <BareTextArea
                  ref={text.textArea}
                  look="text"
                  name="body"
                  className="cmp__body"
                  label={t('composer', 'body.label')}
                  placeholder={t('composer', 'body.placeholder')}
                  value={form.body}
                  onChange={(body) => change({ body })}
                  onKeyDown={text.onKeyDown}
                  error={bodyError}
                />
              </div>
              {text.view === 'preview' && (
                <div className="cmp__body cmp__preview" role="region" aria-label={labels.preview} aria-live="polite">
                  <PreviewText preview={text.preview} labels={labels} size="sm" />
                </div>
              )}
              {dropping && !edit && data.uploads && form.link === null && (
                <div className="cmp__drop" aria-hidden="true">
                  <Text variant="label">{t('composer', 'picture.drop')}</Text>
                </div>
              )}
            </div>
            {!hydrated && <PlainNsfw checked={form.nsfw || forced} forced={forced} />}
            <span className="cmp__phone cmp-scripted">{nsfwNote}</span>
          </div>

          <div className="cmp__foot">
            {!edit && !data.uploads && (
              <Text as="p" size="sm" color="muted" className="cmp__flat cmp__off cmp-scripted">
                {t('composer', 'picture.off')}
              </Text>
            )}
            <div className="cmp__tools cmp-scripted" data-formatting={formatting || undefined}>
              {!edit && (
                <AttachButtons
                  ref={attachButton}
                  taken={taken}
                  linking={form.linking !== null}
                  uploads={data.uploads}
                  disabled={!hydrated}
                  onLink={() => change({ linking: '' })}
                  onPicture={(files) => attach(pictureAmong(files))}
                />
              )}
              <span className="cmp__phone">
                <ToggleButton size="sm" aria-label={labels.toolbar} selected={formatting} onChange={setFormatting} disabled={!hydrated}>
                  <TypeIcon />
                </ToggleButton>
              </span>
              <MarkdownBar
                labels={labels}
                insertSpoiler={(value, start, end) => insertSpoiler(value, start, end, t('composer', 'editor.spoilerTitle'))}
                view={text.view}
                apply={text.apply}
                disabled={!hydrated}
                readOnly={false}
                heading
                plain
                className="cmp__format"
              />
              <span className="cmp__views">
                <MarkdownViews labels={labels} view={text.view} onView={(view) => void text.show(view)} disabled={!hydrated} />
              </span>
            </div>
            <div className="cmp__end">
              <span className="cmp__nsfw cmp-scripted">
                <ToggleButton size="sm" selected={form.nsfw || forced} disabled={!hydrated || forced} onChange={(nsfw) => change({ nsfw })}>
                  {t('composer', 'nsfw.label')}
                </ToggleButton>
              </span>
              <span className="cmp__wide cmp-scripted">{nsfwNote}</span>
              <span className="cmp__gap" />
              <span className="cmp__wide">
                {edit ? (
                  <ButtonLink href={out} variant="neutral" size="sm">
                    {t('composer', 'actions.cancel')}
                  </ButtonLink>
                ) : (
                  <>
                    <Button
                      variant="danger-ghost"
                      size="sm"
                      className="cmp-scripted"
                      disabled={!hydrated || !started(form) || busy}
                      onActivate={ask}
                    >
                      {t('composer', 'actions.discard')}
                    </Button>
                    <Button
                      variant="neutral"
                      size="sm"
                      className="cmp-scripted"
                      disabled={!hydrated || !hasWords(form)}
                      onActivate={() =>
                        keep(form) ? toast.add(said(form)) : toast.add(t('composer', 'draft.notSaved'), { variant: 'danger' })
                      }
                    >
                      {t('composer', 'actions.draft')}
                    </Button>
                  </>
                )}
                {sendButton}
              </span>
            </div>
          </div>
          {!hydrated && (
            <div className="cmp-plain">
              {/* The rail holds it where it is shown; its info button needs scripts. */}
              <aside className="pb-without-rail" aria-label={t('composer', 'panel.label')}>
                <div className="pb-panels cm-rail">
                  <CommunityAbout panel={panel} without={without} idPrefix="plain-" />
                </div>
              </aside>
            </div>
          )}
        </form>
        {leaving && (
          <Leaving
            keeps={leaving.keeps}
            onStay={() => setLeaving(null)}
            onDiscard={() => {
              // A draft already in the list stays there when the words since could not be kept.
              if (own.current && leaving.keeps !== 'nothing' && !leaving.opening) forgetDraft(actorId, own.current.held);
              letGo();
              leaving.out();
            }}
            onSave={() => {
              if (!keep(form, leaving.reopen)) return setLeaving({ ...leaving, keeps: 'nothing' });
              setLeaving(null);
              toast.add(said(form));
              leaving.out();
            }}
          />
        )}
        {blocker.status === 'blocked' && !leaving && (
          <Leaving
            keeps={keeping(form) === 'picture' ? 'picture' : 'nothing'}
            onStay={blocker.reset}
            onDiscard={() => {
              letGo();
              blocker.proceed();
            }}
            onSave={blocker.reset}
          />
        )}
      </main>
      {/* The community beside the form; where the rail gives way, the info button by the pill has it. */}
      <Rail label={t('composer', 'panel.label')} className="cm-rail">
        <CommunityAbout panel={panel} without={without} idPrefix="rail-" />
      </Rail>
    </>
  );
}

/** The error fields a change of these parts of the form speaks to; `null` is what the server said of the whole post. */
function fieldsOf(parts: readonly string[]): (ErrorField | null)[] {
  const fields: (ErrorField | null)[] = [null];
  if (parts.includes('community')) fields.push('community');
  if (parts.includes('title')) fields.push('title');
  if (parts.includes('body')) fields.push('body');
  if (parts.includes('alt')) fields.push('alt');
  // A link lets the title be left out, and takes the picture's place.
  if (parts.some((part) => part === 'link' || part === 'linking' || part === 'picture')) fields.push('url', 'image', 'title');
  return fields;
}
