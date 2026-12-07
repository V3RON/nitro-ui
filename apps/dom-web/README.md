# dom-web

The web side of the Phase 1 example: `html.*` and `css.*` from `nitro-strict-dom` rendered by react-dom, from sources the native example can render (`apps/example/src/dom`). `Phase1Example.tsx` uses box elements only, which is what native renders today; `Example.tsx`, below it on the page, adds text and a button that counts.

```sh
source <root>/tools/env.sh
cd apps/dom-web
bunx vite          # dev server
bunx vite build    # production build in dist/
```

`vite.config.ts` is the whole setup (spec 06):

```ts
import react from '@vitejs/plugin-react'
import dom from 'nitro-strict-dom/vite'

export default { plugins: [dom(), react()] }
```

`package.json` lists neither StyleX nor a reset: both come with `nitro-strict-dom`. Resize the window across 640 px to see the `[bp.wide]` rule flip the page from a column to a row, hover a card, and switch the OS colour scheme to see the variables follow it.
