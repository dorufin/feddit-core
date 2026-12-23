import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { UnreadIcon } from './unread-dot.tsx';

test('an unread icon carries a dot hidden from assistive technology; a read one none, in the same wrapper', () => {
  const dot = '<span class="pb-unread-dot" aria-hidden="true"></span>';
  expect(renderToStaticMarkup(<UnreadIcon unread>icon</UnreadIcon>)).toBe(`<span class="pb-unread-icon" data-unread="">icon${dot}</span>`);
  expect(renderToStaticMarkup(<UnreadIcon unread={false}>icon</UnreadIcon>)).toBe('<span class="pb-unread-icon">icon</span>');
});
