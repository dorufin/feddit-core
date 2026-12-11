---
title: UI rules
description: The rules the interface code follows.
sidebar:
  order: 4
---

The interface is built with one component library, Mux UI (`@muxui/react` on npm), and a guard script fails the lint when code steps outside it. Every element on a page is a Mux UI component, reached through the `@feddit-core/ui` package, or layout markup made only of Mux components and styled only with Mux tokens. This page covers what that means day to day. `packages/ui/MUX.md` is the full reference, with every wrapper and composed piece.

## Importing components

- Only `packages/ui` imports `@muxui/react`, React Aria and Lucide (the icon set Mux UI uses). Everywhere else, import one module per component from the facade: `import { Card } from '@feddit-core/ui/components/card'`. There is no barrel file, so a page loads only the components it uses. The boundary rule `mux-only-in-ui` enforces this.
- A wrapper in `packages/ui/src/components/` re-exports a component, its parts and its prop types and nothing else. If the one you need is missing, add `packages/ui/src/components/<kebab-name>.tsx` the same way.
- Icons come from `@feddit-core/ui/components/icons`, which wraps each Lucide glyph by name. Need another glyph? Add one line there.
- Use the shared pieces before composing your own: for example `badge`, `notice`, `link-tabs`, `pager`, `fact-list` and `empty-state`, `Time` for every date, and `ButtonLink` for a link that looks like a button. `MUX.md` lists them all with what each is for.

## Styling

- Style only with Mux tokens (`var(--muxui-...)`), or the few `--pb-*` aliases in `packages/ui/src/tokens/tokens.css`, which are themselves defined only from Mux tokens. Prefer the Mux token directly.
- No hex, `rgb()` or `hsl()` colours, and no hand-written radius, shadow, font family, font size, font weight, line height, letter spacing or spacing value.
- Surfaces, colours and component states belong to Mux UI: never set a Mux colour token, even to another token. Reading one with `var()` is fine.
- Layout (grid, flex, widths, gaps) is yours. A true layout measure that no token covers, such as a width, ends its line with `/* layout */`, which waives the spacing rule for that declaration only. Padding, gaps and margins a token fits never take it.
- Style by class, not by tag name, unless the element sits inside a Mux component's own class.
- No `!important`, no blur, no hand-written durations or easings, and no animation that runs forever.
- Light and dark mode are Mux UI's own schemes. Write no colour scheme of your own.

## Pages that work without JavaScript

Every page renders on the server, is readable without JavaScript and is interactive with it.

1. Render a control's trigger on the server as usual. Never branch markup on `typeof window`: that breaks hydration.
2. A form keeps a real `<form method="post">`, so it works before scripts load, even when its trigger sits in a menu that needs them.
3. A control that only works with scripts is disabled until hydration, with `useHydrated()` from `@feddit-core/ui/composer/use-hydrated.ts`.
4. Heavy code needed only after an action is split with `React.lazy` and rendered once the action has happened.

Every page must hydrate without warnings; the [browser suite](/contributing/testing/#accessibility-and-hydration) checks it.

## Strings

Every string a person reads comes from a catalogue: `packages/web/src/i18n/<area>.json`, keyed by language. Add each new string in English and in German.

## The guard

`scripts/mux-guard.ts` reads every script and stylesheet the build can import in `packages/*` and `tools/*`. It skips `node_modules`, build output, generated `*.gen.ts` files, tests, fixtures and pure wrapper modules. `pnpm lint:mux`, part of `pnpm lint`, runs it with `--enforce` and fails on any violation. Run it on its own to see the report:

```sh
node scripts/mux-guard.ts            # report; fails only when a file got worse than its baseline
node scripts/mux-guard.ts --enforce  # fail on any violation, as the lint does
```

Its rules come in two families.

**In markup** (JSX and `createElement`):

| Rule                            | What it catches                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `raw-element`                   | A raw control or structural element (`button`, `input`, `table`, `a`, `time`, `svg` and others) where a Mux component or a facade wrapper does the job |
| `text-element`                  | Raw text elements (`p`, headings, `strong`, `em`, `code`, `pre`, `blockquote`, `br`): use `Text` or `Quote`                                            |
| `bare-text`                     | Words straight inside a layout element                                                                                                                 |
| `widget-role`, `widget-handler` | A hand-made widget: an ARIA widget role, or click and key handlers, on a plain element                                                                 |
| `inline-style`                  | Colours, radii, shadows or fonts in a `style` prop, and CSS written through the DOM                                                                    |
| `raw-html`                      | `dangerouslySetInnerHTML`, `innerHTML` and the like                                                                                                    |
| `mux-import`                    | `@muxui/react` imported outside `packages/ui/src`                                                                                                      |

**In stylesheets:** `css-colour`, `css-radius`, `css-shadow`, `css-font-family`, `css-font-size`, `css-font-weight`, `css-line-height`, `css-letter-spacing` and `css-spacing` (a value that is not a token), `css-motion`, `css-infinite`, `css-important`, `css-blur`, `css-element-selector`, `css-unknown-token` (a `--muxui-*` name Mux does not define), `css-token-value`, `css-mux-colour-token`, `css-import`, and three rules for the special files: Mux's own stylesheet import, a brand pack's sheet and a brand pack's compiled theme.

### Exceptions

A violation that has a real reason stays only as an entry in `scripts/mux-guard.exceptions.json`: the `file`, the `rule`, the violation's text as `match`, optionally the `anchor` (the component or CSS rule around it), a `value`, a `condition` and a `count`, and a written `reason`. An entry that no longer matches exactly its count fails the guard, so a stale exception has to be removed. Prefer fixing the code: an exception is for a case the library cannot cover, such as rendering already-sanitised HTML.

## The gallery and state pages

The component gallery at `/kit` shows the components and the app's compositions, and only answers when the server runs with `FEDDIT_CORE_UI_KIT=1` (see [Development setup](/contributing/development-setup/#the-component-gallery)).

A composition can have a page of its states at `/kit/<key>`: add it to `compositions` in `packages/web/src/routes/kit/-states.tsx`, with one sample per state it takes as a prop (rest, selected, disabled, pending, invalid). To test it, call `galleryStates` from `e2e/support/states.ts` in a spec, as `e2e/ui-states/states.spec.ts` does. It drives each state and, in light and dark, under forced colours, with reduced motion and at a phone's width, runs axe and measures contrast, leftover motion and target size.
