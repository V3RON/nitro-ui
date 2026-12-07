// Usage: node ssr.mjs <root> <dev|build> <chromium|webkit>
// A sample with ssr.html (a <!--ssr-outlet--> in it), src/entry-server.tsx (exports render()) and src/client-hydrate.tsx.
// Serves the server-rendered page the way an app would, loads it in a browser and reports { html, console, computed }.
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { createServer as createHttp } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { build, createServer } from 'vite'

const [root, mode, browserName] = process.argv.slice(2)
let handler
let vite
let closeAll = async () => {}
if (mode === 'dev') {
  vite = await createServer({ root: root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  handler = async (req, res) => {
    await new Promise((done) => vite.middlewares(req, res, done))
    if (res.writableEnded) return
    const template = await vite.transformIndexHtml(req.url, readFileSync(resolve(root, 'ssr.html'), 'utf8'))
    const { render } = await vite.ssrLoadModule('/src/entry-server.tsx')
    res.setHeader('content-type', 'text/html').end(template.replace('<!--ssr-outlet-->', render()))
  }
  closeAll = () => vite.close()
} else {
  await build({ root: root, logLevel: 'silent', build: { outDir: 'dist-ssr/client', rollupOptions: { input: resolve(root, 'ssr.html') } } })
  await build({ root: root, logLevel: 'silent', build: { ssr: 'src/entry-server.tsx', outDir: 'dist-ssr/server' } })
  const { render } = await import(pathToFileURL(resolve(root, 'dist-ssr/server/entry-server.js')).href)
  const html = readFileSync(resolve(root, 'dist-ssr/client/ssr.html'), 'utf8')
  handler = async (req, res) => {
    const file = resolve(root, 'dist-ssr/client' + req.url)
    if (req.url !== '/' && existsSync(file)) {
      res.setHeader('content-type', file.endsWith('.css') ? 'text/css' : 'text/javascript')
      return createReadStream(file).pipe(res)
    }
    res.setHeader('content-type', 'text/html').end(html.replace('<!--ssr-outlet-->', render()))
  }
}
const http = createHttp((req, res) => handler(req, res).catch((error) => { res.statusCode = 500; res.end(String(error?.stack ?? error)) }))
await new Promise((done) => http.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${http.address().port}`
const browser = await (browserName === 'webkit' ? webkit : chromium).launch({ timeout: 40_000 })
const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
const messages = []
page.on('console', (message) => messages.push({ type: message.type(), text: message.text() }))
page.on('pageerror', (error) => messages.push({ type: 'pageerror', text: error.message }))
page.on('response', (response) => { if (response.status() >= 400 && !response.url().includes('favicon')) messages.push({ type: 'http', text: `${response.status()} ${response.url()}` }) })
const served = await (await fetch(base + '/')).text()
await page.goto(base + '/')
await page.waitForSelector('[data-probe]')
await page.waitForTimeout(1200)
const computed = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-probe]')].map((element) => {
  const style = getComputedStyle(element)
  return [element.getAttribute('data-probe'), { color: style.color, display: style.display, padding: style.paddingTop, flexDirection: style.flexDirection }]
})))
console.log(JSON.stringify({ served, messages, computed }))
await browser.close()
http.close()
await closeAll()
process.exit(0)
