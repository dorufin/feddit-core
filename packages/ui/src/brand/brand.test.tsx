import { expect, test } from 'vitest';
import { logoSize } from './brand.tsx';

test('a logo is at most 32px high and 200px wide, in proportion, and never larger than itself', () => {
  const size = (width: number, height: number) => logoSize({ src: '/logo', width, height });
  expect(size(400, 64)).toEqual({ width: 200, height: 32 });
  expect(size(96, 160)).toEqual({ width: 19, height: 32 }); // tall: the height decides
  expect(size(1000, 50)).toEqual({ width: 200, height: 10 }); // wide: the width decides
  expect(size(90, 20)).toEqual({ width: 90, height: 20 });
  expect(size(3000, 2)).toEqual({ width: 200, height: 1 });
});
