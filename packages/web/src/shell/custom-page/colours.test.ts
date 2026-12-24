import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { colours, tokens } from './colours.ts';

// colours.ts holds each site look's colours as plain values, since a sealed page cannot carry Mux UI's sheet. This works
// them out again from the sheets the site links, so a Mux UI upgrade or a new theme that changes one fails here, and
// the received side is what to write in colours.ts.

const ui = join(import.meta.dirname, '../../../../ui');
const mux = readFileSync(join(ui, 'node_modules/@muxui/react/generated/styles.css'), 'utf8');
const feddit = readFileSync(join(ui, 'src/brand/feddit/theme.css'), 'utf8');

/** The custom properties the first rule of `sheet` starting with `selector` sets. */
function rule(sheet: string, selector: string): [string, string][] {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  return [...sheet.slice(at, sheet.indexOf('}', at)).matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, name, value]) => [name!, value!]);
}

type Rgba = [r: number, g: number, b: number, a: number];
const parse = (hex: string): Rgba => {
  const [r, g, b, a = 255] = hex.match(/[0-9a-f]{2}/gi)!.map((part) => parseInt(part, 16));
  return [r!, g!, b!, a / 255];
};

/** A token's colour: its var()s followed, and color-mix(in srgb, …) mixed as CSS does, premultiplied. */
function resolve(values: Map<string, string>, text: string): Rgba {
  const value = text.trim();
  if (value.startsWith('#')) return parse(value);
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (name) return resolve(values, values.get(name) ?? `${name} is not set`);
  const [, first, share, second] = /^color-mix\(in srgb, (.+?) ([\d.]+)%, (.+)\)$/.exec(value) ?? [];
  if (!first || !share || !second) throw new Error(`not a colour this test reads: ${value}`);
  const [a, b, p] = [resolve(values, first), resolve(values, second), Number(share) / 100];
  const alpha = a[3] * p + b[3] * (1 - p);
  const mix = (i: 0 | 1 | 2) => (alpha === 0 ? 0 : (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha);
  return [mix(0), mix(1), mix(2), alpha];
}
const hex = ([r, g, b, a]: Rgba) =>
  `#${[r, g, b, ...(a < 1 ? [a * 255] : [])].map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

const themes = {
  '': { light: [], dark: [] },
  feddit: {
    light: rule(feddit, "[data-muxui-theme='feddit']:where(:not([data-muxui-color-scheme='dark'])):not([data-muxui-contrast='more'])"),
    dark: rule(feddit, "[data-muxui-theme='feddit']:where(:scope, :not([data-muxui-color-scheme])):not([data-muxui-contrast='more'])"),
  },
} as const;

test('each look’s colours are its theme’s, light and dark', () => {
  const worked = Object.fromEntries(
    Object.entries(themes).map(([brand, theme]) => [
      brand,
      Object.fromEntries(
        (['light', 'dark'] as const).map((scheme) => {
          const values = new Map([...rule(mux, ':root'), ...rule(mux, `[data-muxui-color-scheme='${scheme}']`), ...theme[scheme]]);
          return [
            scheme,
            Object.fromEntries(
              Object.entries(tokens).map(([name, token]) => [name, hex(resolve(values, `var(--muxui-semantic-${token})`))]),
            ),
          ];
        }),
      ),
    ]),
  );
  expect(colours).toEqual(worked);
});
