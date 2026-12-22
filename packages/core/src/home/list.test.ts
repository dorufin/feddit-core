import { expect, test } from 'vitest';
import { parseList } from './list.ts';

const addresses = (text: string) => parseList(text).map(({ address, host }) => [address, host]);

test('a pasted list keeps each address once and ignores bullets, numbers and what follows an address', () => {
  expect(
    addresses(
      [
        '- letterpress@workbench.example (Letterpress): 38',
        '* !Tides@Shore.example, a good one',
        '3. https://harbour.example/c/deals 17',
        '',
        '  <@kilntalk@potters.example>',
        'LETTERPRESS@workbench.example',
        'https://harbour.example/c/deals/#about',
      ].join('\r\n'),
    ),
  ).toEqual([
    ['letterpress@workbench.example', 'workbench.example'],
    ['!Tides@Shore.example', 'shore.example'],
    ['https://harbour.example/c/deals', 'harbour.example'],
    ['@kilntalk@potters.example', 'potters.example'],
  ]);
});

test('a line that starts with no address stays, whole and with no host', () => {
  expect(addresses('My communities:\nhttp://plain.example/c/a\nletterpress\u0000')).toEqual([
    ['My communities:', ''],
    ['http://plain.example/c/a', ''],
    ['letterpress', ''],
  ]);
  expect(parseList(' \n\n')).toEqual([]);
});
