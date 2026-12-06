# nitro-strict-dom

Web-shaped `html.*` elements and `css.*` styles that render with react-dom on the web and natively on iOS and Android through NitroUI. Private for now.

- `src/index.ts`: the types entry. `src/native/` is the `nitro-ui` condition, `src/web/` the default one.
- `src/shared/`: the contract between the style compiler, the runtime, the web target and the harness. Start with the doc comment of `format.ts` (value encodings) and `properties.ts` (the slot table, append only).
- `src/types/`: the public types, written by hand. Style property types are derived from the slot table.
- `support.json` and `support.schema.json`: the support table. `src/web/reset.css` is generated from `src/shared/defaults.ts`. Run `bun run generate` after changing a table.
- Tests: `bun run test` (runtime and resolution checks) and `bun run typecheck` (includes the `*.test-d.ts` type tests; an unused `@ts-expect-error` fails the build).

In every stub, `html.*` and `css.*` throw "not implemented yet in nitro-strict-dom (milestone NN)" when called. Importing never throws.
