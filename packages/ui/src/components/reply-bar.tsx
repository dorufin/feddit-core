import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CompactMarkdownEditor, loadTools, type MarkdownHelp } from '../composer/compact-markdown-editor.tsx';
import { useHydrated } from '../composer/use-hydrated.ts';
import { useOpening } from '../motion/open.ts';
import { Button } from './button.tsx';
import { ArrowUpIcon } from './icons.tsx';
import { Text } from './text.tsx';

export interface ReplyBarLabels {
  /** The bar's name for assistive technology: "Reply". */
  region: string;
  /** The text field's label (visually hidden). */
  field: string;
  placeholder: string;
  submit: string;
  /** "Replying to" before the comment's author. */
  replyingTo: string;
  /** Scrolls to the comment being answered; on a phone the button is its icon alone, with this name. */
  viewTarget: string;
  /** Switches the target from the comment to the post itself. */
  postInstead: string;
  cancel: string;
}

export interface ReplyBarProps {
  /** The comment being answered; null when the reply goes to the post itself. */
  target: { handle: string; excerpt: string } | null;
  labels: ReplyBarLabels;
  /** The Markdown editor's words, spoiler and preview. */
  markdown: MarkdownHelp;
  /** Called with the text when the form is submitted (the button, or Ctrl or Command with Enter). Without it the browser posts the form to `action`. */
  onSubmit?: (body: string) => void | Promise<void>;
  /** Where the form posts without JavaScript, with `fields` added to its query string (the parent id, the page it came from): the endpoint reads them there. */
  action?: string;
  fields?: Readonly<Record<string, string>>;
  /** Brings the comment being answered into view; the bar stays as it is. Given only while that comment is on the page. */
  onViewTarget?: () => void;
  /** Switches the reply to the post. Shown only while `target` is set. */
  onPostInstead?: () => void;
  /** The bar is closed with nothing written: the target may go. With a draft both stay, for when it opens again. */
  onCancel?: () => void;
  /** A reply is being sent: the field keeps its text and focus but takes no typing, and Reply shows it is busy. */
  pending?: boolean;
  /** Error text for the field, such as a refusal's message. */
  error?: string;
  /** Open from the start, for a gallery of its states. */
  defaultOpen?: boolean;
  /** Sticks to the bottom of the screen (the default). False lays it out in the page, for a gallery or a test. */
  docked?: boolean;
  /** The most characters (code points) a reply may have, and what the field says of a draft past it, given by how many. */
  limit?: { max: number; over: (count: number) => string };
}

/** `action` with `fields` in its query string. */
function withFields(action: string | undefined, fields: Readonly<Record<string, string>> | undefined) {
  if (!fields || Object.keys(fields).length === 0) return action;
  const base = action ?? '';
  return `${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams(fields)}`;
}

/**
 * The thread's docked reply (Commons): the last thing in the comments, sticky to the bottom of the window
 * on the page's own opaque surface under a hairline, so it stays in view while the comments run on below
 * and comes to rest under the last one. It rests closed to one quiet line, and opens on a press, focus,
 * typing or a comment's Reply (which focuses its text): who is being answered, with "View comment" and
 * "Reply to post instead", then the compact Markdown editor with Cancel and Reply. Cancel and Escape close
 * it and keep what was written.
 * It opens and closes in place (motion/open.ts), and is written in from the first frame.
 * A plain form, so it posts without JavaScript when given an `action`, open from the start there; once
 * hydrated it calls `onSubmit` instead. Closed by CSS alone (reply-bar.css), so a text typed before the page
 * hydrates stays where it is.
 */
export function ReplyBar({
  target,
  labels,
  markdown,
  onSubmit,
  action,
  fields,
  onViewTarget,
  onPostInstead,
  onCancel,
  pending,
  error,
  defaultOpen = false,
  docked = true,
  limit,
}: ReplyBarProps) {
  const [body, setBody] = useState('');
  // A draft past the limit is not sent: from that press until the next one the field says by how much, as it is typed.
  const [measured, setMeasured] = useState(false);
  const over = limit ? [...body].length - limit.max : 0;
  const problem = (measured && over > 0 && limit?.over(over)) || error;
  // A refusal marks the field invalid (React Aria sets a custom validity), which would hold the retry back
  // before `submit` runs: while one shows, the browser's check is off and `submit` refuses an empty reply
  // itself. Otherwise, and before hydration or without scripts, the browser checks the form as before.
  const hydrated = useHydrated();
  const checksItself = hydrated && onSubmit !== undefined && problem !== undefined;
  // `idle` is the server's: closed while the text is empty and without focus. `closed` holds a draft closed too.
  const [state, setState] = useState<'idle' | 'open' | 'closed'>(defaultOpen ? 'open' : 'idle');
  const open = state === 'open';
  const form = useRef<HTMLFormElement>(null);
  const field = () => form.current?.querySelector('textarea') ?? null;
  /** The comment's Reply the bar was opened by, which has focus back once it closes. */
  const opener = useRef<HTMLElement | null>(null);
  /** Focus put back in the closed line, which does not open it. */
  const quietly = useRef(false);
  /** The page still follows the comment being answered as the box opens, until the reader goes elsewhere. */
  const led = useRef(false);
  const view = useRef<HTMLButtonElement>(null);
  const box = useOpening(form, open, '.muxui-text-area__error, .pb-md__foot', 'textarea');
  // The line that says who is being answered comes and goes with the box, and by itself while the box is open.
  const to = useOpening(form, open && target !== null, '.pb-reply__to');
  // What it says while it goes, once there is no target.
  const [lastTarget, setLastTarget] = useState(target);
  if (target && target !== lastTarget) setLastTarget(target);
  const [viewable, setViewable] = useState(onViewTarget !== undefined);
  if (target && viewable !== (onViewTarget !== undefined)) setViewable(!viewable);
  const answered = target ?? (to.there ? lastTarget : null);

  // Written in or focused before the page hydrated: open from then on, as it is drawn already (reply-bar.css).
  useLayoutEffect(() => {
    const text = field();
    if (!text || (text.value === '' && text !== document.activeElement)) return;
    box.skip();
    if (target) to.skip();
    // What the person did to the server's markup is only known here.
    // oxlint-disable-next-line react/set-state-in-effect
    setState('open');
    // Only what the page started with.
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  // The tools' script, once the page has nothing better to do (Safari has no idle callback).
  useEffect(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => void loadTools());
    else setTimeout(() => void loadTools(), 1000);
  }, []);

  function close(back: HTMLElement | null) {
    setState('closed');
    const text = field();
    if (text) text.scrollTop = 0;
    if (back) return back.focus({ preventScroll: true });
    quietly.current = true;
    text?.focus({ preventScroll: true });
    quietly.current = false;
  }

  function cancel() {
    close(opener.current?.isConnected ? opener.current : null);
    if (body.trim() === '') onCancel?.();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!onSubmit) return;
    event.preventDefault();
    if (pending || body.trim() === '') return;
    setMeasured(over > 0);
    if (over > 0) return;
    try {
      await onSubmit(body);
      opener.current = null;
      // Closing before it is emptied, so the field sets out from the height it has. A reader who went on elsewhere
      // meanwhile keeps their place.
      const here = form.current?.contains(document.activeElement) || document.activeElement === document.body;
      flushSync(() => (here ? close(null) : setState('closed')));
      setBody('');
    } catch {
      // The caller shows the refusal (the `error` prop) under the text, which stays: a bar closed meanwhile opens on it.
      setState('open');
    }
  }

  // Chrome scrolls a stuck bar's control, focused by Tab or Shift+Tab, to where the bar would rest at the
  // thread's end, carrying the reader away from where they are. It scrolls before the focus event, whose
  // scroll event comes after it, so the place the window last settled at is the one before that jump: the
  // bar is in view where it sticks, so the page goes back there, unless that would leave the control out of
  // view (a bar resting below the window, or under an on-screen keyboard: the visual viewport is what shows), so
  // a scroll that brought it into view stands. Only after a Tab: a press that focuses a control must land where
  // it was aimed, whatever the page scrolled just before. The tab order is the document's, as before.
  const settled = useRef<{ x: number; y: number }>(null);
  const tabbed = useRef(false);
  useEffect(() => {
    if (!docked) return;
    const note = () => {
      settled.current = { x: window.scrollX, y: window.scrollY };
    };
    const key = (event: globalThis.KeyboardEvent) => {
      tabbed.current = event.key === 'Tab';
    };
    const press = () => {
      tabbed.current = false;
    };
    note();
    window.addEventListener('scroll', note, { passive: true });
    window.addEventListener('keydown', key, { capture: true });
    window.addEventListener('pointerdown', press, { capture: true });
    return () => {
      window.removeEventListener('scroll', note);
      window.removeEventListener('keydown', key, { capture: true });
      window.removeEventListener('pointerdown', press, { capture: true });
    };
  }, [docked]);
  function keepPlace(event: FocusEvent<HTMLFormElement>) {
    const was = settled.current;
    if (!docked || !was || !tabbed.current) return;
    const moved = { x: window.scrollX, y: window.scrollY };
    if (moved.x === was.x && moved.y === was.y) return;
    window.scrollTo(was.x, was.y);
    const box = event.target.getBoundingClientRect();
    const shown = window.visualViewport;
    const top = shown?.offsetTop ?? 0;
    const bottom = shown ? shown.offsetTop + shown.height : window.innerHeight;
    if (box.top < top || box.bottom > bottom) window.scrollTo(moved.x, moved.y);
  }

  // Open, the bar is taller than the line it was, and a phone's keyboard covers the window's foot without making the window
  // smaller: the bar stands on the keyboard, its height is told to the frame, and the page moves only as far as brings the
  // whole bar into view (near the thread's start it cannot rise further) and, as it opens, the comment being answered.
  useLayoutEffect(() => {
    const bar = form.current;
    if (!docked || !open || !bar) return;
    // Told to the frame, which keeps what has focus clear of them (web/src/shell/shell.css).
    const tell = (name: '--pb-keyboard' | '--pb-reply-height', size: number) =>
      document.documentElement.style.setProperty(name, `${Math.round(size)}px`);
    const shown = window.visualViewport;
    const opened = performance.now();
    let covered = 0;
    let told: ReturnType<typeof setTimeout>;
    // A reader who scrolls as it opens is no longer brought to the comment.
    led.current = true;
    const scrolls = () => {
      led.current = false;
    };
    // A phone's address bar changes the window too, as the reader scrolls, and they may go up to read the post again: the
    // page moves only as the box opens or grows and as the keyboard comes up, which covers far more than that bar.
    const settle = (grown: boolean) => {
      // A pinch zoom makes the visual viewport smaller too, and is no keyboard.
      const keyboard = shown && shown.scale === 1 ? Math.max(0, window.innerHeight - shown.height - shown.offsetTop) : 0;
      tell('--pb-keyboard', keyboard);
      // Once it is at rest: on the root it has the whole page's styles read again, too much for each frame of an opening.
      clearTimeout(told);
      told = setTimeout(() => tell('--pb-reply-height', bar.offsetHeight), 100);
      const box = bar.getBoundingClientRect();
      const below = box.bottom - (window.innerHeight - parseFloat(getComputedStyle(bar).insetBlockEnd));
      const opening = performance.now() - opened < 800;
      // Whole pixels, as it is followed frame by frame: the last part of one would stay under the bar.
      const covering =
        led.current && opening && opener.current?.isConnected ? Math.ceil(opener.current.getBoundingClientRect().bottom - box.top) : 0;
      const moves = grown || opening || keyboard - covered > 100;
      covered = moves ? keyboard : Math.min(covered, keyboard);
      if (moves && (below > 1 || covering > 0)) window.scrollBy(0, Math.max(below, covering));
    };
    const viewed = () => settle(false);
    const sized = new ResizeObserver(() => settle(true));
    sized.observe(bar);
    window.addEventListener('wheel', scrolls, { passive: true });
    window.addEventListener('touchmove', scrolls, { passive: true });
    // A phone with its keyboard up also pans what it shows, without changing its size.
    shown?.addEventListener('resize', viewed);
    shown?.addEventListener('scroll', viewed);
    return () => {
      sized.disconnect();
      clearTimeout(told);
      window.removeEventListener('wheel', scrolls);
      window.removeEventListener('touchmove', scrolls);
      shown?.removeEventListener('resize', viewed);
      shown?.removeEventListener('scroll', viewed);
      tell('--pb-keyboard', 0);
      tell('--pb-reply-height', 0);
    };
  }, [docked, open]);

  function focused(event: FocusEvent<HTMLFormElement>) {
    void loadTools();
    keepPlace(event);
    if (quietly.current || !(event.target instanceof HTMLTextAreaElement)) return;
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && from.closest('.pb-comment')) opener.current = from;
    setState('open');
  }

  function keys(event: KeyboardEvent<HTMLFormElement>) {
    if (!(event.target instanceof HTMLTextAreaElement) || event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    } else if (event.key === 'Escape' && open && !pending) {
      event.preventDefault();
      cancel();
    }
  }

  return (
    <form
      ref={form}
      className={docked ? 'pb-reply' : 'pb-reply pb-reply--inline'}
      data-state={box.there ? 'open' : state}
      method="post"
      action={withFields(action, fields)}
      aria-label={labels.region}
      aria-busy={pending || undefined}
      noValidate={checksItself}
      onSubmit={submit}
      onFocus={focused}
      onKeyDown={keys}
      // On its way to being pressed: the tools' script is asked for at once.
      onPointerEnter={() => void loadTools()}
      onTouchStart={() => void loadTools()}
      // The line may have focus already, after Cancel.
      onClick={(event) => event.target instanceof HTMLTextAreaElement && setState('open')}
    >
      {answered && (to.there || state === 'idle') && (
        <div className="pb-reply__to">
          <Text size="sm" truncate className="pb-reply__who">
            <Text size="sm" color="muted">
              {labels.replyingTo}
            </Text>{' '}
            <Text size="sm" variant="label">
              {answered.handle}
            </Text>
          </Text>{' '}
          <Text size="sm" color="muted" truncate className="pb-reply__excerpt">
            {answered.excerpt}
          </Text>
          {hydrated && (viewable || onPostInstead) && (
            <div className="pb-reply__target">
              {viewable && (
                <Button
                  ref={view}
                  variant="ghost"
                  size="sm"
                  aria-label={labels.viewTarget}
                  onActivate={() => {
                    led.current = false;
                    // Out of the field, also where a tap leaves focus in it: a phone's keyboard goes, and the comment can be read.
                    view.current?.focus({ preventScroll: true });
                    onViewTarget?.();
                  }}
                >
                  <ArrowUpIcon />
                  <span className="pb-reply__view-label">{labels.viewTarget}</span>
                </Button>
              )}
              {onPostInstead && (
                <Button
                  variant="ghost"
                  size="sm"
                  onActivate={() => {
                    opener.current = null;
                    onPostInstead();
                    field()?.focus({ preventScroll: true });
                  }}
                >
                  {labels.postInstead}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <CompactMarkdownEditor
        {...markdown}
        name="body"
        label={labels.field}
        placeholder={labels.placeholder}
        value={body}
        onChange={(next) => {
          setBody(next);
          setState('open');
        }}
        // Not disabled while sending: a disabled field would drop the focus it holds.
        readOnly={pending}
        required
        invalid={problem !== undefined}
        errorMessage={problem}
        open={box.there}
        closing={!open}
        settle={box.finish}
        actions={
          <>
            {hydrated && (
              <Button variant="ghost" size="sm" onActivate={cancel}>
                {labels.cancel}
              </Button>
            )}
            <Button type="submit" variant="primary" size="sm" pending={pending} showTextWhileLoading>
              {labels.submit}
            </Button>
          </>
        }
      />
    </form>
  );
}

/**
 * Says, where the docked reply would be, why there is none: the post is locked or closed, the reader must
 * sign in or verify their address first. `icon` goes before the words (a lock); `children` may hold a link.
 */
export function ReplyNotice({ icon, children, className }: { icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Text as="p" size="sm" color="muted" role="status" className={['pb-reply-notice', className].filter(Boolean).join(' ')}>
      {icon}
      <span>{children}</span>
    </Text>
  );
}
