import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { CompactMarkdownEditor, type MarkdownHelp } from '../composer/compact-markdown-editor.tsx';
import { useHydrated } from '../composer/use-hydrated.ts';
import { tellFrame, watchKeyboard } from '../composer/use-keyboard-room.ts';
import { reducedMotion } from '../motion/core.ts';
import { ButtonLink } from './button-link.tsx';
import { Button } from './button.tsx';

/** The most characters (code points) a comment may have, and what the field says of a draft past it, given by how many. */
export interface DraftLimit {
  max: number;
  over: (count: number) => string;
}

/**
 * What every form a comment is written in does alike (the box below, the docked reply): Ctrl or Command with Enter sends,
 * Escape leaves, a blank text is not sent, and one past the limit is not either: from that press until the next one the
 * field says by how much, as it is typed.
 */
export function useCommentForm({
  body,
  limit,
  error,
  pending = false,
  onSend,
  onEscape,
}: {
  body: string;
  limit?: DraftLimit | undefined;
  error?: string | undefined;
  pending?: boolean | undefined;
  /** Without it the browser posts the form. */
  onSend?: ((body: string) => void) | undefined;
  onEscape?: (() => void) | undefined;
}) {
  const hydrated = useHydrated();
  const [measured, setMeasured] = useState(false);
  const over = limit ? [...body].length - limit.max : 0;
  const problem = (measured && over > 0 && limit?.over(over)) || error;
  return {
    problem,
    form: {
      // A refusal marks the field invalid (React Aria sets a custom validity), which would hold the retry back before
      // `submit` runs: while one shows, the browser's check is off and `submit` refuses an empty text itself. Otherwise,
      // and before hydration or without scripts, the browser checks the form as before.
      noValidate: hydrated && onSend !== undefined && problem !== undefined,
      onSubmit(event: FormEvent<HTMLFormElement>) {
        if (!onSend) return;
        event.preventDefault();
        if (pending || body.trim() === '') return;
        setMeasured(over > 0);
        if (over <= 0) onSend(body);
      },
      onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
        if (!(event.target instanceof HTMLTextAreaElement) || event.nativeEvent.isComposing) return;
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        } else if (event.key === 'Escape' && onEscape && !pending) {
          event.preventDefault();
          onEscape();
        }
      },
    },
  };
}

/** Scrolls the page only as far as brings all of `box` into view, clear of the frame's bars and a phone's keyboard (the root's scroll padding). */
export const bringIntoSight = (box: HTMLElement, behavior: ScrollBehavior = reducedMotion(box) ? 'instant' : 'smooth') =>
  box.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior });

// A phone's keyboard does not make the page longer, so the last comment's box could not rise over it: the thread has that
// room at its end. It stays until the writing is over: a tap elsewhere puts the keyboard away, and the page would move under it.
let keyboardRoom = 0;
function setKeyboardRoom(height: number) {
  keyboardRoom = height;
  tellFrame('--pb-room', height);
}
/** For whoever closes the last box, as they do. */
export const dropKeyboardRoom = () => setKeyboardRoom(0);

export interface CommentBoxProps {
  /** The field's name for assistive technology, and the form's. */
  label: string;
  placeholder?: string;
  /** What the field starts with, asked for each time the box is drawn: a fold takes it away and brings it back. */
  text: () => string;
  onText: (body: string) => void;
  markdown: MarkdownHelp;
  /** The buttons: Save or Reply, and Cancel. */
  submit: string;
  cancel: string;
  onSend: (body: string) => void;
  /** Cancel, and Escape in the text. */
  onCancel: () => void;
  /** Without scripts: where the form posts, and the page Cancel leads back to. */
  action: string;
  cancelHref: string;
  /** It is being sent: the field keeps its text and focus but takes no typing. */
  pending: boolean;
  /** Why it was refused, said at the field. */
  error?: string | undefined;
  limit?: DraftLimit;
}

/**
 * The box a comment is written in where it stands in the thread: the author's edit, in place of the text, and a reply, under
 * the comment it answers. The page opens it, keeps what is written (`onText`) and closes it; the box keeps itself in view
 * as it grows and as a phone's keyboard comes. A plain form, which posts without scripts.
 */
export function CommentBox({
  label,
  placeholder,
  text,
  onText,
  markdown,
  submit,
  cancel,
  onSend,
  onCancel,
  action,
  cancelHref,
  pending,
  error,
  limit,
}: CommentBoxProps) {
  const hydrated = useHydrated();
  const [body, setBody] = useState(text);
  const { problem, form } = useCommentForm({ body, limit, error, pending, onSend, onEscape: onCancel });
  const root = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    let height = box.offsetHeight;
    const sized = new ResizeObserver(() => {
      const grown = box.offsetHeight > height;
      height = box.offsetHeight;
      if (grown && box.contains(document.activeElement)) bringIntoSight(box, 'instant');
    });
    sized.observe(box);
    const unwatch = watchKeyboard((keyboard, coming) => {
      if (!coming) return;
      setKeyboardRoom(Math.max(keyboardRoom, keyboard));
      if (box.contains(document.activeElement)) bringIntoSight(box);
    });
    return () => {
      sized.disconnect();
      unwatch();
      // Gone by a fold, or with its comment to another sort or page. Not when another box takes its place, which is there by then.
      queueMicrotask(() => {
        if (!document.querySelector('.pb-comment-box')) dropKeyboardRoom();
      });
    };
  }, []);

  return (
    <form ref={root} className="pb-comment-box" method="post" action={action} aria-label={label} aria-busy={pending || undefined} {...form}>
      <CompactMarkdownEditor
        {...markdown}
        name="body"
        label={label}
        placeholder={placeholder}
        value={body}
        onChange={(next) => {
          setBody(next);
          onText(next);
        }}
        // Not disabled while it is sent: a disabled field would drop the focus it holds.
        readOnly={pending}
        required
        invalid={problem !== undefined}
        errorMessage={problem}
        actions={
          <>
            {hydrated ? (
              <Button variant="ghost" size="sm" disabled={pending} onActivate={onCancel}>
                {cancel}
              </Button>
            ) : (
              <ButtonLink href={cancelHref} variant="ghost" size="sm">
                {cancel}
              </ButtonLink>
            )}
            <Button type="submit" variant="primary" size="sm" pending={pending} showTextWhileLoading aria-busy={pending || undefined}>
              {submit}
            </Button>
          </>
        }
      />
    </form>
  );
}
