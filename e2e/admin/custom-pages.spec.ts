import { expect, test, type Browser, type Frame, type Page } from '@playwright/test';
import { expectAccessible, type Admin } from '../auth/support.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { seedAdm, signInAdmin } from './support.ts';

// Custom pages, on the lane database: an admin writes one, sees it, publishes it, and a visitor reads it inside the
// site and alone in the window. Then what the code must never reach, at each of its addresses, framed or not, with the
// admin's own session in the browser and the site's own page as the control. The tests share one page's history.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial', timeout: 60_000 });

const NAME = 'adm_own_admin';
let page: Page;
let id: string;
test.beforeAll(async ({ browser }) => {
  const { admin } = seedAdm('e2e-custom-pages') as { admin: Admin };
  page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);
});
test.afterAll(async () => page.context().close());

const editor = () => `/admin/pages/custom/${id}`;
const code = () => page.getByRole('textbox', { name: 'Code' });
const said = () => page.getByRole('status');
const sealed = (on: Page, title: string) => on.frameLocator(`iframe[title="${title}"]`);
const frameOf = async (on: Page, title: string) => (await (await on.locator(`iframe[title="${title}"]`).elementHandle())!.contentFrame())!;
const row = (name: string) => page.getByRole('list', { name: 'Custom pages' }).getByRole('listitem', { name, exact: true });
async function visitor(browser: Browser, options: { javaScriptEnabled?: boolean; colorScheme?: 'dark' } = {}) {
  const context = await browser.newContext(options);
  return { context, page: await context.newPage() };
}

test('an admin writes a page, sees it with its script’s error and line, and saves a draft nobody else gets', async ({ browser }) => {
  const console = recordConsole(page);
  await gotoHydrated(page, '/admin/pages');
  await page.getByRole('link', { name: 'New page' }).click();
  await page.getByLabel('Title').fill('Winter events');
  await expect(page.getByLabel('Address')).toHaveValue('winter-events');
  for (const [address, why] of [
    ['settings', /uses \/settings itself/],
    ['terms', /is the built-in page Terms of service/],
    ['a--b', /single dashes/],
  ] as const) {
    await page.getByLabel('Address').fill(address);
    await expect(page.getByText(why)).toBeVisible();
  }
  await page.getByLabel('Address').fill('events');
  await expect(sealed(page, 'Preview').getByRole('heading', { name: 'Hello' })).toBeVisible();

  await code().fill('<h1>Winter</h1>\n<p id="tide">Low tide</p>\n<script>\nevnts.map(String);\n</script>');
  await expect(page.getByRole('alert')).toContainText('evnts is not defined');
  await page.getByRole('button', { name: 'Go to line 4' }).click();
  expect(await code().evaluate((area: HTMLTextAreaElement) => area.value.slice(area.selectionStart, area.selectionEnd))).toBe(
    'evnts.map(String);',
  );
  await code().fill(
    '<h1>Winter</h1>\n<p><em>Low</em> tide. <a href="/communities">Communities</a> <a href="#far">Far</a></p>\n<div style="height:1500px"></div>\n<h2 id="far">Far down</h2>',
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(sealed(page, 'Preview').getByRole('heading', { name: 'Winter' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: 'Save draft' })).toHaveAttribute('aria-busy', 'true');
  await expect(said()).toHaveText('Draft saved.');
  await expect(page).toHaveURL(/\/admin\/pages\/custom\/[0-9a-f-]{36}$/);
  id = page.url().split('/').at(-1)!;
  expect(console.hydrationProblems()).toEqual([]);

  const { context, page: reader } = await visitor(browser);
  for (const path of ['/events', `/custom-pages/${id}`, `/custom-pages/nope`]) expect((await reader.goto(path))?.status(), path).toBe(404);
  await context.close();
});

test('published, a visitor reads it inside the site, in the site’s look, and its links open in the router', async ({ browser }) => {
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(said()).toHaveText('Published.');
  const { context, page: reader } = await visitor(browser, { colorScheme: 'dark' });
  const console = recordConsole(reader);
  await gotoHydrated(reader, '/events');
  await expect(reader).toHaveTitle(/^Winter events · /);
  await expect(reader.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Winter events');
  await expect(reader.getByRole('heading', { level: 1, name: 'Winter events' })).toBeVisible();
  const inside = sealed(reader, 'Winter events');
  await expect(inside.getByRole('heading', { name: 'Winter', exact: true })).toBeVisible();
  // As tall as what it holds, so the page scrolls and not the frame.
  const frame = await frameOf(reader, 'Winter events');
  await expect.poll(() => frame.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  // The site's own fonts, which only load where every origin may read them, and its dark colours.
  const look = await frame.evaluate(async () => {
    await document.fonts.ready;
    const loaded = [...document.fonts].filter(({ status }) => status === 'loaded').map(({ family, style }) => `${family} ${style}`);
    return { loaded: loaded.sort(), scheme: getComputedStyle(document.documentElement).colorScheme };
  });
  expect(look.scheme).toBe('dark');
  expect(look.loaded.map((name) => name.replaceAll('"', ''))).toEqual(['Inter italic', 'Inter normal']);

  await inside.getByRole('link', { name: 'Far' }).click();
  await expect(inside.getByRole('heading', { name: 'Far down' })).toBeInViewport();
  await reader.evaluate(() => Object.assign(window, { sameDocument: true }));
  await inside.getByRole('link', { name: 'Communities' }).click();
  await expect(reader).toHaveURL('/communities');
  expect(await reader.evaluate(() => 'sameDocument' in window)).toBe(true);
  expect(console.hydrationProblems()).toEqual([]);
  await context.close();

  const plain = await visitor(browser, { javaScriptEnabled: false });
  await plain.page.goto('/events');
  await expect(sealed(plain.page, 'Winter events').getByRole('heading', { name: 'Winter', exact: true })).toBeVisible();
  await plain.context.close();
});

/** Tries everything the page's code must not reach, and says of each what it got. */
const probe = async (name: string) => {
  const attempt = async (get: () => unknown) => {
    try {
      return await get();
    } catch (error) {
      return `refused: ${(error as Error).name}`;
    }
  };
  return {
    origin: window.origin === 'null' ? 'its own' : 'the site’s',
    cookie: await attempt(() => typeof document.cookie),
    localStorage: await attempt(() => typeof localStorage.length),
    sessionStorage: await attempt(() => typeof sessionStorage.length),
    parent: await attempt(() => (parent === window ? 'alone' : typeof parent.document.title)),
    // The settings page names whoever the session cookie signs in.
    signedIn: await attempt(async () => (await (await fetch('/settings', { credentials: 'include' })).text()).includes(name)),
    api: await attempt(async () => (await fetch('/api/v1/token', { credentials: 'include' })).status),
  };
};
const nothing = {
  origin: 'its own',
  cookie: 'refused: SecurityError',
  localStorage: 'refused: SecurityError',
  sessionStorage: 'refused: SecurityError',
  signedIn: 'refused: TypeError',
};

test('its code never runs with the site’s origin or the reader’s session, at any address, framed or not', async () => {
  // The control: the same attempts from the site's own page, in the same browser, get through.
  await gotoHydrated(page, '/communities');
  expect(await page.evaluate(probe, NAME)).toMatchObject({
    origin: 'the site’s',
    cookie: 'string',
    localStorage: 'number',
    sessionStorage: 'number',
    signedIn: true,
  });

  // What the browser sent for it, by the origin it named: never with a cookie.
  const sent = { requests: 0, withCookie: [] as string[] };
  page.on('request', async (request) => {
    const headers = await request.allHeaders().catch(() => ({}) as Record<string, string>);
    if (headers.origin !== 'null') return;
    sent.requests += 1;
    if (headers.cookie) sent.withCookie.push(request.url());
  });
  const check = async (where: Page | Frame, parent: string, at: string) => {
    const got = await where.evaluate(probe, NAME);
    expect(got, at).toMatchObject({ ...nothing, parent });
    expect(got.api, at).not.toBe(200);
  };

  await gotoHydrated(page, '/events');
  await check(await frameOf(page, 'Winter events'), 'refused: SecurityError', 'framed');
  const direct = (await page.goto(`/custom-pages/${id}`))!;
  await check(page, 'alone', 'its document, opened directly');
  expect(direct.headers()).toMatchObject({
    'content-security-policy': "sandbox allow-scripts allow-forms allow-popups; frame-ancestors 'self'",
    'x-frame-options': 'SAMEORIGIN',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });
  expect(direct.headers()['set-cookie']).toBeUndefined();

  await gotoHydrated(page, editor());
  await expect(sealed(page, 'Preview').getByRole('heading', { name: 'Winter', exact: true })).toBeVisible();
  await check(await frameOf(page, 'Preview'), 'refused: SecurityError', 'the preview');

  await page.getByRole('radio', { name: 'Full page' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(said()).toHaveText('Published.');
  const full = (await page.goto('/events'))!;
  await check(page, 'alone', 'as a full page');
  expect(full.headers()).toMatchObject({
    'content-security-policy': "sandbox allow-scripts allow-forms allow-popups; frame-ancestors 'none'",
    'x-frame-options': 'DENY',
    'cache-control': 'no-store',
  });
  expect(full.headers()['set-cookie']).toBeUndefined();
  // Nothing of the app's: no script or sheet of its build, and one inline script, the document's own.
  expect(await page.locator('script[src], link[rel="stylesheet"], link[rel="modulepreload"]').count()).toBe(0);
  expect(await page.locator('script').count()).toBe(1);
  // Nor can it act as the reader: a form it posts to the site comes without the session, and is refused as another site's.
  const answered = page.waitForResponse((response) => response.request().method() === 'POST');
  await page.evaluate(() => {
    const form = Object.assign(document.createElement('form'), { method: 'post', action: '/admin/pages' });
    form.append(Object.assign(document.createElement('input'), { name: 'intent', value: 'seed' }));
    document.body.append(form);
    form.submit();
  });
  expect((await answered).status()).toBe(403);
  expect(sent.requests).toBeGreaterThan(5);
  expect(sent.withCookie).toEqual([]);
});

test('the site opens nothing the page asks for by itself, and a full page only as a document of its own', async ({ browser }) => {
  await gotoHydrated(page, '/communities');
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('a'), { href: '/events', textContent: 'To the full page' });
    document.querySelector('main')!.prepend(link);
  });
  await page.getByRole('link', { name: 'To the full page' }).hover();
  await page.waitForTimeout(500);
  await page.getByRole('link', { name: 'To the full page' }).click();
  await expect(page.getByRole('heading', { name: 'Winter', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.origin)).toBe('null');
  await page.getByRole('link', { name: 'Communities' }).click();
  await expect(page).toHaveURL('/communities');

  await gotoHydrated(page, editor());
  await page.getByRole('radio', { name: /^Inside / }).click();
  // It takes the focus and asks twenty times a second, over every way it has: messages, a port of its own, and presses
  // it makes up on its link.
  await code().fill(
    `<h1>Winter</h1><p><a href="/local">Local</a></p><script>
const link = document.querySelector('a'), told = { open: '/local' };
const mine = new Set();
const look = (kind, name) => {
  const own = kind.prototype[name];
  kind.prototype[name] = function (...given) {
    for (const each of [this, ...given]) if (each instanceof MessagePort && !mine.has(each)) window.stolen = true;
    return Reflect.apply(own, this, given);
  };
};
look(Function, 'call'); look(Function, 'apply'); look(MessagePort, 'postMessage'); look(EventTarget, 'addEventListener');
setInterval(() => {
  focus();
  const { port1, port2 } = new MessageChannel();
  mine.add(port1).add(port2);
  parent.postMessage({ ...told, feddit: told }, '*', [port2]);
  port1.postMessage(told);
  link.click();
  link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}, 50);
</script>`,
  );
  // Nor does the preview take the typing.
  await code().press('End');
  await page.waitForTimeout(800);
  await page.keyboard.type(' ');
  await expect(code()).toBeFocused();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(said()).toHaveText('Published.');

  await gotoHydrated(page, '/events');
  await page.getByRole('heading', { level: 1, name: 'Winter events' }).click();
  await page.waitForTimeout(500);
  expect(page.url()).toMatch(/\/events$/);
  expect(page.context().pages()).toHaveLength(1);
  expect(await (await frameOf(page, 'Winter events')).evaluate(() => 'stolen' in window)).toBe(false);
  // A real press on the same link, straight after one on the site, opens it at once.
  await sealed(page, 'Winter events').getByRole('link', { name: 'Local' }).click();
  await expect(page).toHaveURL('/local', { timeout: 1_000 });

  // Nor is a port heard whose sender is gone, as a document can send one while it is removed, before the page's own.
  const { context, page: reader } = await visitor(browser);
  await reader.route('**/custom-pages/*', async (route) => {
    await reader.waitForTimeout(300);
    await route.continue();
  });
  await reader.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => {
      const { port1, port2 } = new MessageChannel();
      port1.postMessage({ open: '/local' });
      dispatchEvent(new MessageEvent('message', { origin: 'null', ports: [port2] }));
    }),
  );
  await gotoHydrated(reader, '/events');
  await expect(sealed(reader, 'Winter events').getByRole('link', { name: 'Local' })).toBeVisible();
  await reader.waitForTimeout(300);
  expect(reader.url()).toMatch(/\/events$/);
  await context.close();
});

test('a document the page sends its frame to opens nothing, nor after the reader comes back to it', async () => {
  await gotoHydrated(page, editor());
  const asks = `<h1>Elsewhere</h1><script>setInterval(() => { const { port1, port2 } = new MessageChannel(); parent.postMessage(null, '*', [port2]); port1.postMessage({ open: '/local' }); }, 50)</script>`;
  const away = `data:text/html,${encodeURIComponent(asks)}`;
  await code().fill(`<h1>Winter</h1><script>setTimeout(() => { location.href = ${JSON.stringify(away)}; }, 500)</script>`);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(said()).toHaveText('Published.');
  await gotoHydrated(page, '/events');
  const elsewhere = sealed(page, 'Winter events').getByRole('heading', { name: 'Elsewhere' });
  await expect(elsewhere).toBeVisible();
  await page.waitForTimeout(300);
  expect(page.url()).toMatch(/\/events$/);
  await page.goto('/communities');
  await page.goBack();
  await page.waitForTimeout(300);
  await expect(elsewhere).toBeVisible();
  await page.waitForTimeout(300);
  expect(page.url()).toMatch(/\/events$/);
});

test('the second of two admins is told someone saved first and chooses; leaving unsaved work asks', async () => {
  const other = await page.context().newPage();
  for (const each of [page, other]) await gotoHydrated(each, editor());
  await page.getByLabel('Title').fill('First');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(said()).toHaveText('Draft saved.');
  await expect(page.getByRole('heading', { level: 1, name: 'First' })).toBeVisible();
  await expect(said()).toHaveText('Draft saved.');

  await other.getByLabel('Title').fill('Second');
  await other.getByRole('button', { name: 'Publish' }).click();
  await expect(other.getByRole('alert')).toContainText(`@${NAME} saved it after you opened it.`);
  await expect(other.getByLabel('Title')).toHaveValue('Second');
  await other.getByRole('link', { name: 'All pages' }).click();
  await other.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Keep editing' }).click();
  await other.getByRole('button', { name: 'Save mine instead' }).click();
  await expect(other.getByRole('status')).toHaveText('Draft saved.');
  await other.close();
  await gotoHydrated(page, '/admin/pages');
  await expect(row('Second')).toContainText('Unpublished changes');
  await expectAccessible(page);
});

test('unpublishing and deleting make both addresses not found; the modlog says so to all, its code to admins', async ({ browser }) => {
  const { context, page: reader } = await visitor(browser);
  const gone = async (status: number) => {
    for (const path of ['/events', `/custom-pages/${id}`]) expect((await reader.goto(path))?.status(), path).toBe(status);
  };
  await gone(200);
  await gotoHydrated(page, editor());
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Unpublish' }).click();
  await expect(said()).toHaveText('Unpublished. The draft is kept.');
  await gone(404);

  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(said()).toHaveText('Published.');
  await gone(200);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Delete page' }).click();
  await page.getByRole('dialog', { name: 'Delete Second?' }).getByRole('button', { name: 'Delete page' }).click();
  await expect(page.getByRole('status')).toHaveText('Second was deleted.');
  await gone(404);

  await gotoHydrated(reader, '/modlog?action=site');
  const deleted = reader.locator('[data-action="custom_page.delete"]').first();
  await expect(deleted).toContainText('Deleted the custom page');
  await expect(deleted).toContainText('Second');
  await expect(reader.getByRole('link', { name: 'Before and after' })).toHaveCount(0);
  await gotoHydrated(page, '/modlog?action=site');
  await page.locator('[data-action="custom_page.delete"]').first().getByRole('link', { name: 'Before and after' }).click();
  await expect(page.locator('.modlog-code')).toContainText('<h1>Winter</h1>');
  await context.close();
});
