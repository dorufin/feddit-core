import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { FeedRowActions, type FeedRowSave } from './feed-row-actions.tsx';

const save: FeedRowSave = {
  label: 'Save',
  saved: false,
  onSave: () => undefined,
  form: { action: '/saved', fields: { intent: 'save', postId: 'p1', back: '/local?sort=new&cursor=abc' }, label: 'Save Tea' },
};
const row = (disabled: boolean) =>
  renderToStaticMarkup(
    <FeedRowActions
      labels={{ more: 'More actions for Tea', list: 'Post actions', copy: 'Copy link' }}
      onCopy={() => undefined}
      status=""
      disabled={disabled}
      save={save}
    />,
  );

// Until the page has hydrated (and with scripts off) the menu cannot open: Save is a plain form in its place.
test('before hydration a row’s Save is a plain form that comes back to its address; after, the menu', () => {
  const before = row(true);
  expect(before).toContain('<form action="/saved" method="post">');
  expect(before).toContain('<input type="hidden" name="back" value="/local?sort=new&amp;cursor=abc"/>');
  expect(before).toMatch(/<button[^>]*aria-label="Save Tea"[^>]*type="submit"/);
  expect(before).not.toContain('More actions for Tea');
  const after = row(false);
  expect(after).not.toContain('<form');
  expect(after).toContain('aria-label="More actions for Tea"');
});

// After a save the trigger shows the bookmark (filled, and marked for the confirm motion) and the polite,
// screen-reader-only status says what changed; a refusal plays nothing and says nothing there.
test('a save’s answer: the trigger’s bookmark and a polite status; Saved is named for what a choice does', () => {
  const answered = (mark: FeedRowSave['mark'], said: string) =>
    renderToStaticMarkup(
      <FeedRowActions
        labels={{ more: 'More actions for Tea', list: 'Post actions', copy: 'Copy link' }}
        onCopy={() => undefined}
        status=""
        save={{ ...save, label: 'Saved', saved: true, name: 'Saved, Unsave', mark, said }}
      />,
    );
  const html = answered({ saved: true }, 'Saved.');
  const trigger = /<button[^>]*aria-label="More actions for Tea"[^>]*>.*?<\/button>/.exec(html)?.[0] ?? '';
  expect(trigger).toContain('data-confirm="on"');
  expect(trigger).toMatch(/lucide-bookmark/);
  expect(trigger).toMatch(/fill="currentColor"/);
  expect(trigger).not.toMatch(/lucide-ellipsis/);
  const said = /<span([^>]*)>Saved\.<\/span>/.exec(html)?.[1] ?? '';
  expect(said).toContain('role="status"');
  expect(said).toMatch(/class="[^"]*\bpb-sr\b/);

  const refused = answered(null, '');
  expect(refused).toMatch(/lucide-ellipsis/);
  expect(refused).not.toContain('data-confirm');
});

// A report dialog on its way or a block in flight makes the trigger busy, as a save does.
test('busy makes the trigger busy without a save', () => {
  const html = renderToStaticMarkup(
    <FeedRowActions
      labels={{ more: 'More actions for Tea', list: 'Post actions', copy: 'Copy link' }}
      onCopy={() => undefined}
      status=""
      report={{ label: 'Report', run: () => undefined }}
      block={{ label: 'Block', run: () => undefined }}
      busy
    />,
  );
  expect(/<button[^>]*aria-label="More actions for Tea"[^>]*>/.exec(html)?.[0]).toContain('aria-busy="true"');
});
