// Usage: node hmr.mjs <root> <chromium|webkit>
// Dev server, page open; edits src/App.tsx (a style value, then a token file value) and reports whether the new value is applied,
// how long it took, and whether the page reloaded (a marker on `window` survives a hot update and not a reload).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

const [root, browserName] = process.argv.slice(2)
const server = await createServer({ root: root, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } })
await server.listen()
const browser = await (browserName === 'webkit' ? webkit : chromium).launch({ timeout: 40_000 })
const page = await browser.newPage()
const messages = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) messages.push(m.text()) })
page.on('pageerror', (e) => messages.push(e.message))
await page.goto(server.resolvedUrls.local[0])
await page.waitForSelector('[data-testid="target"]')
await page.evaluate(() => { window.__marker = 'alive' })
const read = () => page.$eval('[data-testid="target"]', (el) => { const s = getComputedStyle(el); return { color: s.color, padding: s.paddingTop } })
const waitFor = async (predicate) => {
  const start = Date.now()
  while (Date.now() - start < 8000) {
    const value = await read()
    if (predicate(value)) return { ms: Date.now() - start, value }
    await page.waitForTimeout(50)
  }
  return { ms: null, value: await read() }
}
const out = { before: await read() }
const app = join(root, 'src/App.tsx')
const original = readFileSync(app, 'utf8')
writeFileSync(app, original.replace("color: 'red'", "color: 'blue'"))
out.styleEdit = await waitFor((v) => v.color === 'rgb(0, 0, 255)')
out.markerAfterStyleEdit = await page.evaluate(() => window.__marker ?? null)
const tokens = join(root, 'src/tokens.css.ts')
const originalTokens = readFileSync(tokens, 'utf8')
writeFileSync(tokens, originalTokens.replace("pad: '8px'", "pad: '20px'"))
out.tokenEdit = await waitFor((v) => v.padding === '20px')
out.markerAfterTokenEdit = await page.evaluate(() => window.__marker ?? null)
out.messages = messages
console.log(JSON.stringify(out))
await browser.close()
await server.close()
process.exit(0)
