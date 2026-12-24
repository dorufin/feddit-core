import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ButtonLink, IconLink, type ButtonLinkLinkProps } from './button-link.tsx';
import { Button } from './button.tsx';
import { IconButton } from './icon-button.tsx';

/** The opening tag of the first element, its attributes as a set (order is React's business). */
const attributes = (html: string) => new Set(/^<\w+ ([^>]*)>/.exec(html)?.[1]?.match(/[\w-]+="[^"]*"/g));

test('a Mux link with Mux Button’s class, variant, size and label wrapper', () => {
  const html = renderToString(<ButtonLink href="/submit">Create post</ButtonLink>);
  expect(html).toMatch(/^<a /);
  const own = attributes(html);
  expect(own).toContain('href="/submit"');
  expect(own).toContain('class="muxui-link muxui-button pb-button-link"');
  expect(own).toContain('data-muxui-variant="primary"');
  expect(own).toContain('data-muxui-size="md"');
  expect(html).toContain('<span class="muxui-button__label">Create post</span></a>');
  // The same attributes Mux's Button puts on its button, which its stylesheet keys on.
  const button = attributes(renderToString(<Button>Create post</Button>));
  for (const name of ['data-muxui-variant="primary"', 'data-muxui-size="md"']) expect(button).toContain(name);
});

test('variant, size, aria-current and native attributes reach the link', () => {
  const html = renderToString(
    <ButtonLink href="/auth/sign-up" variant="ghost" size="sm" aria-current="page" id="up" target="_blank" rel="noopener" data-testid="cta">
      Sign up
    </ButtonLink>,
  );
  const own = attributes(html);
  for (const name of [
    'data-muxui-variant="ghost"',
    'data-muxui-size="sm"',
    'aria-current="page"',
    'id="up"',
    'target="_blank"',
    'rel="noopener"',
    'data-testid="cta"',
  ])
    expect(own).toContain(name);
  expect(attributes(renderToString(<ButtonLink href="/x">X</ButtonLink>))).not.toContain('aria-current="page"');
});

test('a custom link component gets to, the classes, the state attributes and the rest', () => {
  const RouterLink = ({ to, children, ...rest }: ButtonLinkLinkProps) => (
    <a data-router="" href={to} {...rest}>
      {children}
    </a>
  );
  const html = renderToString(
    <ButtonLink link={RouterLink} href="/submit" variant="neutral" size="sm" aria-current="page" className="pb-create" id="create">
      Create post
    </ButtonLink>,
  );
  expect(html).toBe(
    '<a data-router="" href="/submit" id="create" class="muxui-button pb-button-link pb-create" aria-current="page" data-muxui-variant="neutral" data-muxui-size="sm"><span class="muxui-button__label">Create post</span></a>',
  );
});

test('a destructive link takes Mux Button’s danger-neutral and danger-ghost variants', () => {
  for (const variant of ['danger-neutral', 'danger-ghost'] as const) {
    const own = attributes(
      renderToString(
        <ButtonLink href="/x" variant={variant} size="sm">
          Remove
        </ButtonLink>,
      ),
    );
    expect(own).toContain(`data-muxui-variant="${variant}"`);
    expect(own).toContain('class="muxui-link muxui-button pb-button-link"');
    // The same variant attribute Mux's Button puts on its button, which its danger styling keys on.
    expect(attributes(renderToString(<Button variant={variant}>Remove</Button>))).toContain(`data-muxui-variant="${variant}"`);
  }
});

test("an icon link has Mux IconButton's class, attribute and icon box, and its name and attributes", () => {
  const html = renderToString(
    <IconLink href="/communities" aria-label="Find" aria-haspopup="dialog" className="pb-up">
      <svg />
    </IconLink>,
  );
  const own = attributes(html);
  expect(own).toContain('class="muxui-link muxui-button pb-button-link muxui-icon-button pb-up"');
  for (const name of ['href="/communities"', 'aria-label="Find"', 'aria-haspopup="dialog"']) expect(own).toContain(name);
  const button = renderToString(
    <IconButton aria-label="Find">
      <svg />
    </IconButton>,
  );
  for (const name of ['data-muxui-icon-button=""', 'data-muxui-variant="ghost"', 'data-muxui-size="md"']) {
    expect(own).toContain(name);
    expect(attributes(button)).toContain(name);
  }
  // The same box around the icon, inside the same label.
  const inside = /<span class="muxui-button__label">.*<\/span>/;
  expect(inside.exec(html)?.[0]).toBe(inside.exec(button)?.[0]);
});
