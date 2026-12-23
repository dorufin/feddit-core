import { type } from 'arktype';

// The remove and restore forms of a community (remove.tsx, removed.tsx) and the forms of the admins' Communities
// tab, once hydrated: posted by fetch to the address the plain form has.

const Answer = type({ 'ok?': 'boolean', 'redirect?': 'string', 'error?': 'string' });

/** `redirect` is where the plain form would have gone. */
type Posted = { ok: true; redirect?: string } | { ok: false; error: string };

/** How long a press shows it is pending at least: a quicker answer would only flicker it. */
const MIN_PENDING_MS = 1000;

export function postForm(form: HTMLFormElement): Promise<Posted> {
  const body = new URLSearchParams();
  for (const [name, value] of new FormData(form)) if (typeof value === 'string') body.append(name, value);
  return postFields(form.action, body);
}

/** The same with no form of its own on the page: a menu's item, or a chosen file (multipart, as FormData). */
export async function postFields(action: string, body: URLSearchParams | FormData): Promise<Posted> {
  const held = new Promise((resolve) => setTimeout(resolve, MIN_PENDING_MS));
  try {
    const response = await fetch(action, { method: 'POST', body, headers: { accept: 'application/json' } });
    const answer = Answer(await response.json());
    await held;
    return !(answer instanceof type.errors) && answer.ok
      ? { ok: true, ...(answer.redirect && { redirect: answer.redirect }) }
      : { ok: false, error: (!(answer instanceof type.errors) && answer.error) || 'generic' };
  } catch {
    await held;
    return { ok: false, error: 'generic' };
  }
}

/**
 * Focus for what took the pressed control's place (`selector`), once it is drawn: the pressed one is gone, so the
 * browser has focus on nothing. Waits five seconds at most (a slow page), and leaves focus alone where a person has moved it.
 */
export function focusSoon(selector: string, until = Date.now() + 5000) {
  const { activeElement } = document;
  const target = document.querySelector<HTMLElement>(selector);
  if (target && (!activeElement || activeElement === document.body)) target.focus();
  if (document.activeElement !== target && Date.now() < until) requestAnimationFrame(() => focusSoon(selector, until));
}
