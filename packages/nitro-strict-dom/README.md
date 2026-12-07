# nitro-strict-dom

Web-shaped `html.*` elements and `css.*` styles that render with react-dom on the web and natively on iOS and Android through NitroUI. Private for now.

- `src/index.ts`: the types entry. `src/native/` is the `nitro-ui` condition, `src/web/` the default one.
- `src/shared/`: the contract between the style compiler, the runtime, the web target and the harness. Start with the doc comment of `format.ts` (value encodings) and `properties.ts` (the slot table, append only).
- `src/types/`: the public types. The element, prop and event types are written by hand (`test/types/surface.test-d.ts` checks them against the tables); the style property types are derived from the slot table.
- `support.json` and `support.schema.json`: the support table. `src/web/reset.css` is generated from `src/shared/defaults.ts`. Run `bun run generate` after changing a table.
- `src/compiler/`: the style compiler (milestone 03). `values.ts`, `style.ts` and `definitions.ts` are the normalizer and validator that the native plugin, the web validator (`nitro-strict-dom/validator`) and the runtime fallback share; `evaluate.ts` and `transform-module.ts` are the build-time part; `plugin.ts` is `nitro-strict-dom/bundler-plugin`. `bun scripts/build.ts` builds the entries Node loads into `dist/` (git-ignored). Documented in `docs/content/docs/strict-dom/style-compiler.mdx`.
- `test/fixtures/`: `slot-ids.json` and `contract-tables.json` pin every number and index of compiled output. If `contract-tables.test.ts` fails you changed the format: read the comment of `scripts/contract-tables.ts`, then `bun scripts/update-contract-tables.ts`.
- Tests: `bun run test` (runtime and resolution checks) and `bun run typecheck` (includes the `*.test-d.ts` type tests; an unused `@ts-expect-error` fails the build).

- `src/web/` (milestone 06): the web target. `elements.tsx` is `html.*` over react-dom, `css.ts` the uncompiled `css` (StyleX compiles the calls), `dev.ts` the development check of props, `reset.css` the generated reset. `src/vite.ts` is `nitro-strict-dom/vite` (`dom()`), built to `dist/vite.js` like the other Node entries. Documented in `docs/content/docs/strict-dom/web-target.mdx`.
- Web tests (`test/web*.test.*`, `example.test.ts`, `test/web/`): markup, the production build and the dev server in Chromium and WebKit through Playwright. The Vite and Playwright scripts run in Node (`test/web/scripts/*.mjs`), the runtime a Vite config is loaded by; samples are scratch projects under the package (`.web-sample-*`, git-ignored).

In `html.*` on native the stubs throw "not implemented yet in nitro-strict-dom (milestone NN)" when called. Importing never throws.
