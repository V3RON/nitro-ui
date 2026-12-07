// Usage: node drive.mjs <root> <build|dev> <chromium|webkit> <steps.json>
// Serves the sample project with the vite.config.ts in it (a production build behind `vite preview`, or the dev server),
// opens it in a browser and runs the steps. Prints { results, messages } as one JSON line.
// Steps: { op, ... } with op in goto, viewport, scheme, hover, unhover, mousedown, mouseup, click, focus, press, type, wait,
// computed (selector, props, as), eval (expr, as), count (selector, as).
import { readFileSync } from 'node:fs'
import { build, createServer, preview } from 'vite'
import { chromium, webkit } from 'playwright'

const [root, mode, browserName, stepsFile] = process.argv.slice(2)
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'))

let server
let url
if (mode === 'build') {
  await build({ root: root, logLevel: 'silent' })
  server = await preview({ root: root, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' } })
  url = server.resolvedUrls.local[0]
} else {
  server = await createServer({ root: root, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } })
  await server.listen()
  url = server.resolvedUrls.local[0]
}

const browser = await (browserName === 'webkit' ? webkit : chromium).launch({ timeout: 40_000 })
const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
const messages = []
page.on('console', (message) => messages.push({ type: message.type(), text: message.text() }))
page.on('pageerror', (error) => messages.push({ type: 'pageerror', text: error.message }))
page.on('requestfailed', (request) => messages.push({ type: 'requestfailed', text: request.url() }))
page.on('response', (response) => {
  if (response.status() >= 400) messages.push({ type: 'http', text: `${response.status()} ${response.url()}` })
})

const results = {}
try {
  await page.goto(url, { waitUntil: 'load' })
  for (const step of steps) {
    switch (step.op) {
      case 'goto': await page.goto(new URL(step.path ?? '/', url).href, { waitUntil: 'load' }); break
      case 'viewport': await page.setViewportSize({ width: step.width, height: step.height ?? 600 }); break
      case 'scheme': await page.emulateMedia({ colorScheme: step.value }); break
      case 'hover': await page.hover(step.selector); break
      case 'unhover': await page.mouse.move(0, 0); break
      case 'mousedown': await page.hover(step.selector); await page.mouse.down(); break
      case 'mouseup': await page.mouse.up(); break
      case 'click': await page.click(step.selector); break
      case 'focus': await page.focus(step.selector); break
      case 'press': await page.keyboard.press(step.key); break
      case 'type': await page.fill(step.selector, ''); await page.type(step.selector, step.text); break
      case 'wait': await page.waitForTimeout(step.ms); break
      case 'computed':
        results[step.as] = await page.$eval(step.selector, (element, props) => {
          const style = getComputedStyle(element)
          return Object.fromEntries(props.map((prop) => [prop, style.getPropertyValue(prop)]))
        }, step.props)
        break
      case 'eval': results[step.as ?? 'eval'] = await page.evaluate(step.expr); break
      case 'count': results[step.as] = await page.locator(step.selector).count(); break
      default: throw new Error(`unknown step ${step.op}`)
    }
  }
} catch (error) {
  messages.push({ type: 'driver-error', text: String(error?.message ?? error) })
}
console.log(JSON.stringify({ results, messages }))
await browser.close()
await (mode === 'build' ? new Promise((done) => server.httpServer.close(done)) : server.close())
process.exit(0)
