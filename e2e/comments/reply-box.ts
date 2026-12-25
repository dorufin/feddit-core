import type { Page } from '@playwright/test';

/** Comment `id`'s Reply, and the box it opens under the comment (packages/ui/src/components/comment-box.tsx). */
export function replyTo(page: Page, id: string) {
  const main = page.locator(`#comment-${id} > .pb-comment__main`);
  const box = main.locator('> .pb-comment__answer').getByRole('form');
  return {
    button: main.locator('> .pb-comment__actions > .pb-comment__reply'),
    box,
    field: box.getByRole('textbox'),
    send: box.getByRole('button', { name: 'Reply', exact: true }),
    cancel: box.getByRole('button', { name: 'Cancel' }),
  };
}
