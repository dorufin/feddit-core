import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LeadIn } from './lead-in.tsx';

test('the lead-in as its own muted paragraph, then the button', () => {
  const html = renderToStaticMarkup(
    <LeadIn text="No account?">
      <a href="/auth/sign-up">Sign up with an invite</a>
    </LeadIn>,
  );
  expect(html).toBe(
    '<div class="pb-lead-in"><p class="muxui-text muxui-text--body-sm muxui-text--muted">No account?</p><a href="/auth/sign-up">Sign up with an invite</a></div>',
  );
});
