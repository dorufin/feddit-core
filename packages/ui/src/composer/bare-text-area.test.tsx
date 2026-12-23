import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import { alertsOf, controlTag, descriptionOf } from '../components/field-markup.testing.ts';
import { BareTextArea } from './bare-text-area.tsx';

const text = (props: { error?: string; description?: string } = {}) =>
  renderToString(<BareTextArea label="Title" name="title" look="title" value="A title" onChange={() => {}} {...props} />);

// A scripts-off refusal is in the first markup: the text is already named, invalid and described by it.
test('a text refused on the server is described by what is wrong and by its note', () => {
  const html = text({ error: 'Too long.', description: '201 / 200' });
  expect(controlTag(html, 'textarea')).toContain('aria-invalid="true"');
  expect(controlTag(html, 'textarea')).toContain('aria-label="Title"');
  expect(descriptionOf(html, 'textarea')).toEqual(['201 / 200', 'Too long.']);
  expect(alertsOf(html)).toEqual(['Too long.']);
});

test('one with nothing to say has neither', () => {
  const html = text();
  expect(controlTag(html, 'textarea')).not.toMatch(/aria-invalid|aria-describedby/);
  expect(alertsOf(html)).toEqual([]);
});
