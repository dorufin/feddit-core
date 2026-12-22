import { expect, test } from 'vitest';
import { disallowedBy, patternProblem, patternShape, storedPattern } from './disallowed-names.ts';

const covers = (pattern: string, name: string) => disallowedBy(name, [pattern]) !== undefined;

test('each shape covers the names it says, in any case, with * for no characters too', () => {
  const table: [string, string[], string[]][] = [
    ['mayor', ['mayor', 'MAYOR'], ['mayors', 'themayor']],
    ['*Staff*', ['staff', 'our_staff', 'STAFFroom', 'the_Staff_1'], ['staf', 'st_aff']],
    ['town*', ['town', 'TownHall'], ['mytown', 'tow']],
    ['*crier', ['crier', 'town_Crier'], ['criers']],
    ['m*r', ['mr', 'mayor', 'M_R'], ['m', 'mayors', 'amr']],
    // The ends never share a character, and the parts between come in order.
    ['aba*ba', ['ababa'], ['aba', 'abba']],
    ['*ab*ba*', ['abba', 'xabxbax'], ['aba', 'baab']],
    ['a*b*c', ['abc', 'a_b_c'], ['acb', 'ac']],
  ];
  for (const [pattern, yes, no] of table) {
    for (const name of yes) expect(covers(pattern, name), `${pattern} ${name}`).toBe(true);
    for (const name of no) expect(covers(pattern, name), `${pattern} ${name}`).toBe(false);
  }
  expect(disallowedBy('townhall', ['mayor', 'town*', '*hall'])).toBe('town*');
  expect(disallowedBy('anybody', [])).toBeUndefined();
});

test('a full list of hostile patterns answers at once', () => {
  // The shape that sends a backtracking matcher into exponential time.
  const patterns = Array.from({ length: 500 }, () => `${'*a'.repeat(49)}*b`);
  const start = performance.now();
  expect(disallowedBy('a'.repeat(50), patterns)).toBeUndefined();
  expect(performance.now() - start).toBeLessThan(500);
});

test('a pattern is kept off the list for what is wrong with it', () => {
  for (const good of ['mayor', '*staff*', 'm*r', 'x'.repeat(50), `*${'x'.repeat(50)}*`]) expect(patternProblem(good), good).toBeNull();
  expect(patternProblem('**')).toEqual({ kind: 'every' });
  expect(patternProblem('town crier')).toEqual({ kind: 'space' });
  expect(patternProblem(`*${'x'.repeat(51)}`)).toEqual({ kind: 'long' });
  expect(patternProblem('town-crier')).toEqual({ kind: 'character', character: '-' });
});

test('a pattern is stored trimmed, in lower case, with one * for a run of them', () => {
  expect(storedPattern('  **Staff* ')).toBe('*staff*');
});

test('a shape is told with the text as written', () => {
  expect(['Mayor', '*Staff*', 'town*', '*crier', 'm*r', '*m*r'].map(patternShape)).toEqual([
    { kind: 'whole', text: 'Mayor' },
    { kind: 'contains', text: 'Staff' },
    { kind: 'starts', text: 'town' },
    { kind: 'ends', text: 'crier' },
    { kind: 'matches', text: 'm*r' },
    { kind: 'matches', text: '*m*r' },
  ]);
});
