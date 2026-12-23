import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { FeedRowActions, PostSourceItem, type FeedRowSave } from './feed-row-actions.tsx';
import { Menu } from './menu.tsx';

const save: FeedRowSave = {
  label: 'Save',
  saved: false,
  onSave: () => undefined,
  form: { action: '/saved', fields: { intent: 'save', postId: 'p1', back: '/local?sort=new&cursor=abc' }, label: 'Save Tea' },
};
const row = (disabled: boolean) =>
  renderToStaticMarkup(<FeedRowActions labels={{ more: 'More actions for Tea', list: 'Post actions' }} disabled={disabled} save={save} />);

// The server sends the menu's trigger, disabled, and Save as a plain form for a browser without scripts, which
// feed-menus.css shows only there.
test('before hydration a row has the disabled menu and, for no scripts, a Save form that comes back to its address; after, the menu alone', () => {
  const before = row(true);
  expect(before).toContain('<form class="pb-save-form" action="/saved" method="post">');
  expect(before).toContain('<input type="hidden" name="back" value="/local?sort=new&amp;cursor=abc"/>');
  expect(before).toMatch(/<button[^>]*aria-label="Save Tea"[^>]*type="submit"/);
  expect(/<button[^>]*aria-label="More actions for Tea"[^>]*>/.exec(before)?.[0]).toContain('disabled=""');
  const after = row(false);
  expect(after).not.toContain('<form');
  expect(/<button[^>]*aria-label="More actions for Tea"[^>]*>/.exec(after)?.[0]).not.toContain('disabled=""');
});

// After a save the trigger shows the bookmark (filled, and marked for the confirm motion) and the polite,
// screen-reader-only status says what changed; a refusal plays nothing and says nothing there.
test('a save’s answer: the trigger’s bookmark and a polite status; Saved is named for what a choice does', () => {
  const answered = (mark: FeedRowSave['mark'], said: string) =>
    renderToStaticMarkup(
      <FeedRowActions
        labels={{ more: 'More actions for Tea', list: 'Post actions' }}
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

// Mux's types leave `href` out of Menu.Item: this fails if it stops drawing an anchor for one.
test('Open at source is a link in the menu', () => {
  const html = renderToStaticMarkup(
    <Menu aria-label="Post actions">
      <PostSourceItem label="Open at source" href="https://lemmy.test/post/7" />
    </Menu>,
  );
  const item = /<a[^>]*role="menuitem"[^>]*>/.exec(html)?.[0] ?? '';
  expect(item).toContain('href="https://lemmy.test/post/7"');
  expect(item).toContain('rel="noopener noreferrer nofollow ugc"');
});

// A row's Share button holds the link, so with nothing else to do there is no More; in Compact the button is still sent,
// for post-row.css to draw on a phone, where the row has no Share.
test('a row with nothing but its link has no menu, or one marked for a phone alone', () => {
  const labels = { more: 'More actions for Tea', list: 'Post actions' };
  const link = { copy: { label: 'Copy post link', run: () => undefined } };
  expect(renderToStaticMarkup(<FeedRowActions labels={labels} linkHidden />)).toBe('');
  expect(renderToStaticMarkup(<FeedRowActions labels={labels} link={link} linkHidden />)).toContain('pb-post__link-menu');
  expect(renderToStaticMarkup(<FeedRowActions labels={labels} link={link} linkHidden save={save} />)).not.toContain('pb-post__link-menu');
});

// A report dialog on its way or a block in flight makes the trigger busy, as a save does.
test('busy makes the trigger busy without a save', () => {
  const html = renderToStaticMarkup(
    <FeedRowActions
      labels={{ more: 'More actions for Tea', list: 'Post actions' }}
      report={{ label: 'Report', run: () => undefined }}
      block={{ label: 'Block', run: () => undefined }}
      busy
    />,
  );
  expect(/<button[^>]*aria-label="More actions for Tea"[^>]*>/.exec(html)?.[0]).toContain('aria-busy="true"');
});
