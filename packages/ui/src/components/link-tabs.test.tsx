import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LinkTabs } from './link-tabs.tsx';

const items = [
  { to: '/admin', label: 'Reports', active: true },
  { to: '/admin/bans', label: 'Bans' },
];

test('a labelled Mux TabNav of links, the active one current', () => {
  const html = renderToStaticMarkup(<LinkTabs aria-label="Admin" variant="segment" items={items} />);
  expect(html).toMatch(/^<nav class="muxui-tab-nav muxui-tabs pb-link-tabs" aria-label="Admin"/);
  expect(html).toContain('data-muxui-tabs-variant="segment"');
  const links = html.match(/<a [^>]*>/g) ?? [];
  expect(links).toHaveLength(2);
  expect(links[0]).toContain('href="/admin"');
  expect(links[0]).toContain('aria-current="page"');
  expect(links[1]).toContain('href="/admin/bans"');
  expect(links[1]).not.toContain('aria-current');
});

test('no active item leaves every link not current', () => {
  const html = renderToStaticMarkup(<LinkTabs aria-label="Admin" items={items.map(({ to, label }) => ({ to, label }))} />);
  expect(html).not.toContain('aria-current');
});

test('a key tells apart two items with the same address', () => {
  const html = renderToStaticMarkup(
    <LinkTabs
      aria-label="Sort"
      variant="segment"
      orientation="vertical"
      className="extra"
      items={[
        { to: '/', key: 'new', label: 'New' },
        { to: '/', key: 'top', label: 'Top', active: true },
      ]}
    />,
  );
  expect(html).toContain('class="muxui-tab-nav muxui-tabs pb-link-tabs extra"');
  expect(html).toContain('data-muxui-tabs-variant="segment"');
  expect(html).toContain('data-muxui-state-orientation="vertical"');
  const links = html.match(/<a [^>]*>/g) ?? [];
  expect(links.map((link) => link.includes('aria-current="page"'))).toEqual([false, true]);
});

test('a horizontal underline row is an underline nav for wide screens and an overflow nav for a phone', () => {
  const html = renderToStaticMarkup(<LinkTabs aria-label="Admin" className="extra" items={items} />);
  const navs = html.match(/<nav [^>]*>/g) ?? [];
  expect(navs).toHaveLength(2);
  expect(navs[0]).toContain('class="muxui-tab-nav muxui-tabs pb-link-tabs pb-link-tabs--wide extra"');
  expect(navs[0]).toContain('data-muxui-variant="underline"');
  expect(navs[1]).toContain('class="muxui-tab-nav muxui-tabs pb-link-tabs pb-link-tabs--phone extra"');
  expect(navs[1]).toContain('data-muxui-variant="overflow"');
  for (const nav of navs) expect(nav).toContain('aria-label="Admin"');
  // Each nav marks the same link current.
  const current = (html.match(/<a [^>]*>/g) ?? []).map((link) => link.includes('aria-current="page"'));
  expect(current).toEqual([true, false, true, false]);
});

test('align="center" marks both rows for centring (link-tabs.css); the default leaves them at the start', () => {
  const navs = (html: string) => html.match(/<nav [^>]*>/g) ?? [];
  const centred = navs(renderToStaticMarkup(<LinkTabs aria-label="Filter" align="center" items={items} />));
  expect(centred).toHaveLength(2);
  for (const nav of centred) expect(nav).toContain('pb-link-tabs--center');
  for (const nav of navs(renderToStaticMarkup(<LinkTabs aria-label="Filter" items={items} />)))
    expect(nav).not.toContain('pb-link-tabs--center');
});

test('a segment row is an overflow nav on a phone only where it asks for one', () => {
  const html = renderToStaticMarkup(<LinkTabs aria-label="Shown" variant="segment" phoneOverflow items={items} />);
  const navs = html.match(/<nav [^>]*>/g) ?? [];
  expect(navs.map((nav) => /data-muxui-variant="(\w+)"/.exec(nav)?.[1])).toEqual(['segment', 'overflow']);
});
