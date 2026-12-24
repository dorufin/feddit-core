import { describe, expect, test } from 'vitest';
import { emptyValues, problemsOf, readFormValues, toPatch, type FormValues } from './-form.ts';

const values = (extra: Partial<FormValues>): FormValues => ({ ...emptyValues, name: 'news', ...extra });

describe('the community form', () => {
  test('reads a posted form: languages and checkboxes by name, line breaks as LF', () => {
    const form = new FormData();
    form.set('name', ' news ');
    form.set('description', 'a\r\nb');
    form.set('lang.de', 'on');
    form.set('lang.xx', 'on');
    form.set('nsfl', 'on');
    form.set('indexable', 'on');
    expect(readFormValues(form)).toEqual({
      name: 'news',
      displayName: '',
      description: 'a\nb',
      languages: ['de'],
      sensitive: false,
      nsfl: true,
      restricted: false,
      discoverable: false,
      indexable: true,
    });
  });

  test('makes the patch core takes: empty text clears, NSFL implies NSFW', () => {
    expect(
      toPatch(
        values({
          displayName: '  ',
          description: ' Hello ',
          nsfl: true,
        }),
      ),
    ).toMatchObject({
      displayName: null,
      description: 'Hello',
      sensitive: true,
      nsfl: true,
    });
  });

  test('names the field that is wrong, the same way for the browser and the server', () => {
    expect(problemsOf(values({}), true)).toEqual({});
    expect(problemsOf(values({ name: 'bad name' }), true)).toEqual({ name: true });
    expect(problemsOf(values({ name: 'bad name' }), false)).toEqual({});
    expect(problemsOf(values({ displayName: 'x'.repeat(101) }), false)).toEqual({ displayName: true });
    expect(problemsOf(values({ description: 'x'.repeat(10_001) }), false)).toEqual({ description: true });
    // Text the database cannot store (U+0000), in any text field.
    expect(problemsOf(values({ displayName: 'a\u0000b' }), false)).toEqual({ displayName: true });
    expect(problemsOf(values({ description: '\u0000' }), false)).toEqual({ description: true });
  });
});
