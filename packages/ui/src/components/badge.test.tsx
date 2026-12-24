import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Badge } from './badge.tsx';

const labels = { admin: 'ADMIN', moderator: 'MOD', op: 'OP' };

test("a role badge takes its text from the labels, and its colour from a class on Mux's neutral badge", () => {
  const html = renderToStaticMarkup(<Badge kind="moderator" labels={labels} />);
  expect(html).toContain('class="muxui-badge pb-badge--moderator" data-muxui-tone="neutral" data-muxui-variant="soft"');
  expect(html).toContain('>MOD<');
  expect(renderToStaticMarkup(<Badge kind="you">You</Badge>)).toContain('pb-badge--op');
});

test("a named state gets its fixed tone, one of Mux's, and tone overrides it", () => {
  const danger = renderToStaticMarkup(<Badge kind="nsfw">NSFW</Badge>);
  expect(danger).toContain('class="muxui-badge" data-muxui-tone="error"');
  expect(renderToStaticMarkup(<Badge kind="pinned">Pinned</Badge>)).toContain('data-muxui-tone="brand"');
  expect(renderToStaticMarkup(<Badge kind="removed">Removed</Badge>)).toContain('data-muxui-tone="warning"');
  expect(
    renderToStaticMarkup(
      <Badge kind="locked" tone="success">
        Locked
      </Badge>,
    ),
  ).toContain('data-muxui-tone="success"');
  expect(renderToStaticMarkup(<Badge>Fixed</Badge>)).toContain('data-muxui-tone="neutral"');
});

test('a label is read in place of a count, and native attributes reach the span', () => {
  const html = renderToStaticMarkup(
    <Badge tone="brand" label="3 unread" id="b" data-testid="badge">
      3
    </Badge>,
  );
  expect(html).toMatch(/^<span id="b" data-testid="badge"/);
  expect(html).toContain('aria-hidden="true">3</span>');
  expect(html).toContain('>3 unread</span>');
});
