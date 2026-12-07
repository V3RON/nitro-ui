// Usage: node race.mjs <root> <with|without> <order>   order: comma list of html,client,app,css,tokens (served one after the other),
// or "random:<seed>": app, tokens and css requested together with random delays.
// The dev server race of spec 06 (open question 4): StyleX learns a `defineConsts` value only when it transforms the token file. If the
// dev stylesheet is requested after the component that uses `[bp.wide]` as a media key was transformed and before the token file was,
// StyleX writes an invalid selector and the stylesheet request fails. Prints { steps, css } as one JSON line.
import react from '@vitejs/plugin-react'
import { createDomPlugins } from 'nitro-strict-dom/vite'
import { createServer } from 'vite'

const [root, hook, orderArg] = process.argv.slice(2)
const server = await createServer({
  root: root,
  configFile: false,
  logLevel: 'silent',
  plugins: [createDomPlugins({ raceWorkarounds: hook === 'with' }), react()],
  // Vite pre-transforms the static imports of a module it served, which is a second racer: off, so the request order is the only variable.
  server: { port: 0, host: '127.0.0.1', preTransformRequests: false },
})
await server.listen()
const base = server.resolvedUrls.local[0]
const paths = { html: '/', client: '/src/client.tsx', app: '/src/App.tsx', tokens: '/src/tokens.css.ts', css: () => `/virtual:stylex.css?t=${Date.now()}` }
const get = async (name) => {
  const path = typeof paths[name] === 'function' ? paths[name]() : paths[name]
  const response = await fetch(new URL(path, base))
  return { name, status: response.status, text: await response.text() }
}
const steps = []
let css = ''
const record = (result) => {
  const entry = { step: result.name, status: result.status }
  if (result.name === 'css') {
    entry.invalid = /var\(--x[0-9a-z]+\)\s*\{/.test(result.text)
    if (result.status === 200) css = result.text
    else entry.error = result.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 600)
  }
  steps.push(entry)
}
if (orderArg.startsWith('random:')) {
  let seed = Number(orderArg.slice(7)) || 1
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  record(await get('html'))
  record(await get('client'))
  await Promise.all(['app', 'tokens', 'css'].map(async (name) => {
    await new Promise((done) => setTimeout(done, Math.floor(random() * 25)))
    record(await get(name))
  }))
  record(await get('css'))
} else {
  for (const name of orderArg.split(',')) record(await get(name))
}
console.log(JSON.stringify({ steps, css: css.slice(0, 3000) }))
await server.close()
process.exit(0)
