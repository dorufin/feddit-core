import { expect, test } from 'vitest';
import { pastedIn, pictureAmong } from './pasted.ts';

const file = (name: string, type: string) => new File(['x'], name, { type });
const clipboard = (text: string, files: File[] = []) => ({ getData: () => text, files: files as unknown as FileList });

test('one whole address is a link; an address among words is text', () => {
  expect(pastedIn(clipboard('  https://news.test/a?b=1 \n'))).toEqual({ kind: 'link', url: 'https://news.test/a?b=1' });
  expect(pastedIn(clipboard('Read https://news.test/a'))).toBeNull();
  expect(pastedIn(clipboard('news.test'))).toBeNull();
  expect(pastedIn(clipboard(''))).toBeNull();
});

test('a picture is taken, unless it is a picture of the text pasted with it', () => {
  const png = file('a.png', 'image/png');
  expect(pastedIn(clipboard('', [png]))).toEqual({ kind: 'picture', file: png });
  expect(pastedIn(clipboard('A\tB', [png]))).toBeNull();
});

test('of several files the first a post takes is the one, and files it does not take are told from none', () => {
  const [text, svg, jpeg] = [file('n.txt', 'text/plain'), file('d.svg', 'image/svg+xml'), file('p.jpg', 'image/jpeg')];
  expect(pictureAmong([text, svg, jpeg])).toEqual({ kind: 'picture', file: jpeg });
  expect(pictureAmong([text, svg])).toEqual({ kind: 'unsupported' });
  expect(pictureAmong([])).toBeNull();
});
