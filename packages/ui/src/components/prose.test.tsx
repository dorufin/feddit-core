import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Prose } from './prose.tsx';

test("the footnote back link's arrow becomes one the Latin font slice holds, and only there", () => {
  const html = renderToStaticMarkup(
    <Prose html={'<p>Text ↩ stays.</p><ol><li><p>Note <a href="#fnref1" class="footnote-backref">↩︎</a></p></li></ol>'} />,
  );
  expect(html).toContain('<a href="#fnref1" class="footnote-backref">↑</a>');
  expect(html).toContain('Text ↩ stays.');
});

test('pictures and spoilers are plain on the server: what makes them buttons is added once mounted', () => {
  const body =
    '<p><img src="/media/a.png" alt="A cat" loading="lazy"> <span class="spoiler"><img src="/media/b.png" alt="" loading="lazy"></span></p>';
  expect(renderToStaticMarkup(<Prose html={body} />)).toBe(`<div class="pb-prose">${body}</div>`);
});
