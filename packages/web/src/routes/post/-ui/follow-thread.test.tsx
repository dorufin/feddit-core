import { renderToString } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

// The bell's server markup, as a browser without scripts (or before hydration) gets it: a form that posts,
// a busy state that keeps its icon, and no press mark, so a followed thread does not ring as it loads.
vi.mock('../../../i18n/use-translate.ts', () => ({ useTranslate: () => ({ locale: 'en', t: (_area: string, key: string) => key }) }));

const { FollowBellButton } = await import('./follow-thread.tsx');
const postId = '00000000-0000-7000-8000-000000000100';
const button = (html: string) => /<button[^>]*>/.exec(html)?.[0] ?? '';

test('a followed bell loads pressed and still: no press mark to ring it', () => {
  const html = renderToString(<FollowBellButton postId={postId} on pending={false} />);
  expect(html).toContain(`action="/notifications?intent=unwatch&amp;post=${postId}"`);
  expect(button(html)).toContain('aria-pressed="true"');
  expect(button(html)).toContain('data-state="on"');
  expect(button(html)).not.toContain('data-changed');
});

test('a press marks the bell with what it asked for', () => {
  expect(button(renderToString(<FollowBellButton postId={postId} on pending changed />))).toContain('data-changed="on"');
  expect(button(renderToString(<FollowBellButton postId={postId} on={false} pending changed={false} />))).toContain('data-changed="off"');
});

test('on its way the bell is busy and keeps its icon, with no spinner', () => {
  const html = renderToString(<FollowBellButton postId={postId} on pending />);
  expect(button(html)).toContain('aria-busy="true"');
  expect(html).not.toContain('muxui-button__spinner');
  expect(html).toContain('lucide-bell-ring');
});
