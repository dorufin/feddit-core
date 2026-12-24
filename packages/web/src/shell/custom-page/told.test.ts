import { expect, test } from 'vitest';
import { customPageDocument, sandbox } from './document.ts';
import { pressed, told } from './told.ts';

const here = 'https://feddit.test/events';
const open = (address: string, more: object = {}) => pressed({ open: address, ...more }, here);

test('a link is a page of this site or an https address elsewhere, and nothing else', () => {
  expect(open('https://feddit.test/c/tidepools?sort=new#top')).toEqual({ kind: 'page', href: '/c/tidepools?sort=new#top', newTab: false });
  expect(open('/c/tidepools', { newTab: true })).toEqual({ kind: 'page', href: '/c/tidepools', newTab: true });
  expect(open('https://elsewhere.test/a')).toEqual({ kind: 'site', href: 'https://elsewhere.test/a' });
  expect(open('https://feddit.test/events#dates', { at: 120 })).toEqual({ kind: 'place', top: 120 });
  for (const address of [
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'data:text/html,x',
    'blob:https://feddit.test/1',
    'http://elsewhere.test/',
    'http://feddit.test/',
    'mailto:a@b.test',
    'file:///etc/hosts',
    'https://',
    'https://feddit.test//evil.example/login',
    'https://feddit.test/\\evil.example',
    '/.//evil.example',
    '/%2Fevil.example',
    '/%5Cevil.example',
  ])
    expect(open(address), address).toBeNull();
});

test('a height is a number within bounds; an error’s line is the code’s own; anything else is nothing', () => {
  expect(told({ feddit: { height: 812 } })).toEqual({ kind: 'height', height: 812 });
  expect(told({ feddit: { height: 9e9 } })).toEqual({ kind: 'height', height: 20_000 });
  expect(told({ feddit: { height: -5 } })).toEqual({ kind: 'height', height: 0 });
  expect(told({ feddit: { error: 'evnts is not defined', line: 12 } })).toEqual({
    kind: 'error',
    message: 'evnts is not defined',
    line: 11,
  });
  expect(told({ feddit: { error: 'x', line: 0 } })).toEqual({ kind: 'error', message: 'x', line: null });
  for (const data of [
    null,
    'x',
    4,
    {},
    { feddit: null },
    { feddit: 'x' },
    { feddit: { height: '9' } },
    { feddit: { height: NaN } },
    { feddit: { open: 'https://elsewhere.test/' } },
    { feddit: { pressed: true } },
  ])
    expect(told(data)).toBeNull();
  for (const data of [null, 'x', {}, { open: 4 }, { pressed: 'x' }, { feddit: { open: '/local' } }]) expect(pressed(data, here)).toBeNull();
  expect(pressed({ pressed: true }, here)).toEqual({ kind: 'press' });
});

test('the document never unseals itself, starts the code on its second line, and escapes the title', () => {
  expect(sandbox).not.toContain('allow-same-origin');
  const page = customPageDocument({
    title: '</title><script>"a"\n&',
    address: 'events',
    code: '<h1>One</h1>',
    siteName: 'Site',
    brand: '',
    scheme: 'dark',
  });
  expect(page.split('\n')[1]).toBe('<h1>One</h1>');
  expect(page).toContain('<title>&lt;/title>&lt;script>&quot;a&quot; &amp; · Site</title>');
  expect(page).toContain('<html lang="en" data-scheme="dark">');
  expect(page).toContain('<base href="/events">');
});
