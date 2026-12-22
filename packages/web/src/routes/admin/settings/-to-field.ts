/** A form's fields as it would post them. A box that is off is not among them. */
export const fieldsOf = (form: HTMLFormElement) =>
  Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, typeof value === 'string' ? value : '']));

/**
 * Takes the person to a field the form refused: focus in it, with its label and its message in view. Call it once
 * the message is drawn.
 */
export function toField(form: HTMLFormElement, name: string): void {
  const named = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
  // A field that posts through a hidden input (Mux's ColorField) is focused at its visible one beside it.
  const control = named?.type === 'hidden' ? named.parentElement?.querySelector<HTMLElement>('input:not([type="hidden"])') : named;
  control?.focus({ preventScroll: true });
  control?.parentElement?.scrollIntoView({ block: 'center' });
}
