# Mux UI

The app's components come from [Mux UI](https://www.npmjs.com/package/@muxui/react) (`@muxui/react`), pinned exactly in `packages/ui/package.json`. Only `packages/ui` imports it; everything else imports one wrapper module per component (`@feddit-core/ui/components/<name>`), so a route loads only what it uses.

## Tokens

Style with Mux tokens (`var(--muxui-...)`) or these aliases, which are themselves Mux tokens:

| Token             | Role             | Mux token                                       |
| ----------------- | ---------------- | ----------------------------------------------- |
| `--pb-up`         | up vote          | `--muxui-component-taggroup-orange-foreground`  |
| `--pb-down`       | down vote        | `--muxui-component-taggroup-indigo-foreground`  |
| `--pb-warn`       | warning          | `--muxui-component-taggroup-warning-foreground` |
| `--pb-error`      | danger and error | `--muxui-semantic-feedback-invalid`             |
| `--pb-ok`         | success          | `--muxui-component-taggroup-success-foreground` |
| `--pb-page-width` | the page column  | none: Mux has no width tokens                   |

No hex, rgb or hsl, and no hand-written radius, shadow or font. `pnpm lint:mux` (`scripts/mux-guard.ts`) enforces this.

## Brand packs

A brand pack (`packages/ui/src/brand/<id>/`, chosen by the `site.brand` setting) holds `theme.json`, a Mux UI theme document, and `theme.css`, the stylesheet Mux UI's theme compiler writes from it. Never edit `theme.css` by hand: the guard checks its header against the installed Mux UI and `theme.json`.

### Moving Mux UI

1. Set the new version exactly in `packages/ui/package.json`, run `pnpm install`, and check that the lockfile resolves it from the registry with an integrity hash.
2. Pin `lucide-react` to the version `@muxui/react` depends on, so one copy is installed.
3. Regenerate every pack's `theme.css` from a Mux UI checkout at the commit the release was built from (`gitHead` in `packages/ui/node_modules/@muxui/react/package.json`), with its dependencies installed. Format `theme.json` with Prettier first: the sheet's header records its hash.

   ```sh
   pnpm --filter @muxui/schema generate
   pnpm --filter @muxui/tokens theme:css <repo>/packages/ui/src/brand/<id>/theme.json --out <repo>/packages/ui/src/brand/<id>/theme.css
   ```

4. Re-measure each pack's `themeColour` in `pack.ts` (Mux's sidebar surface in both schemes).
5. Update the guard's pins in `scripts/mux-guard.test.ts` (token source, commit, token count) and the declaration count in `packages/web/src/mux-substrate-split.shape.test.ts`.
6. Run `pnpm lint:mux`, the UI tests and the payload budget (`pnpm e2e e2e/payload`).
