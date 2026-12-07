// The precedence fixtures (`src/precedence/cases.ts`) on the web: every case rendered through the web target of nitro-strict-dom,
// driven with real input in Chromium and WebKit, one computed value per check.
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, webkit, type BrowserType, type Page } from 'playwright'
import { build, preview } from 'vite'
import dom from 'nitro-strict-dom/vite'
import { precedenceCases, type PrecedenceCase, type PrecedenceCheck, type PrecedenceState } from '../precedence/cases'
import { writePrecedenceModules } from './precedence-modules'
import { packageRoot } from './paths'

const generated = resolve(packageRoot, 'generated', 'precedence')
const dist = resolve(packageRoot, 'generated', 'precedence-dist')

export type PrecedenceResult = {
  browser: string
  case: string
  group: string
  property: string
  state: PrecedenceState
  expected: string
  actual: string
  ok: boolean
  why?: string
}

export type PrecedenceRun = {
  meta: { generatedAt: string; chromium: string; webkit: string; cases: number; checks: number }
  results: PrecedenceResult[]
  failures: PrecedenceResult[]
}

export async function buildPrecedencePage(): Promise<string> {
  writePrecedenceModules(generated)
  rmSync(dist, { recursive: true, force: true })
  await build({
    configFile: false,
    root: resolve(packageRoot, 'src/browser/precedence'),
    logLevel: 'warn',
    plugins: [dom({ root: packageRoot })],
    resolve: { alias: { 'parity-precedence': resolve(generated, 'cases.ts') } },
    server: { fs: { strict: false } },
    build: { outDir: dist, emptyOutDir: true, minify: false },
  })
  return dist
}

const probe = (name: string) => `[data-case="${name}"] [data-probe="${name}"]`

/** What the page is in, so that a check changes only what differs from the last one (resizing and emulating are slow). */
type Held = { width: number; scheme: string; pointerDown: boolean; moved: boolean }

/** Puts the page in `state`, the way a person would: size the window, set the scheme, press and focus with the mouse and the keyboard. */
async function applyState(page: Page, held: Held, item: PrecedenceCase, state: PrecedenceState): Promise<void> {
  // Release whatever the last check left.
  if (held.pointerDown) await page.mouse.up()
  held.pointerDown = false
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  if (held.moved) await page.mouse.move(0, 0)
  held.moved = false
  const width = state.width ?? 800
  if (width !== held.width) await page.setViewportSize({ width: width, height: 600 })
  held.width = width
  const scheme = state.scheme ?? 'light'
  if (scheme !== held.scheme) await page.emulateMedia({ colorScheme: scheme })
  held.scheme = scheme
  const target = page.locator(probe(item.name))
  if (state.focus === 'keyboard') {
    // A Tab first: browsers show :focus-visible for a script focus that follows keyboard use (a modifier key alone is not enough in WebKit).
    await page.keyboard.press('Tab')
    const field = item.child === undefined ? target : page.locator(`[data-field="${item.name}"]`)
    await field.focus()
  }
  if (state.focus === 'pointer') {
    await target.click()
    held.moved = true
  }
  if (state.pointer === 'hover' || state.pointer === 'down') {
    await target.hover()
    held.moved = true
  }
  if (state.pointer === 'down') {
    await page.mouse.down()
    held.pointerDown = true
  }
}

async function checkCase(page: Page, held: Held, browser: string, item: PrecedenceCase): Promise<PrecedenceResult[]> {
  const results: PrecedenceResult[] = []
  for (const check of item.checks) {
    await applyState(page, held, item, check.when)
    const actual = await page.locator(probe(item.name)).evaluate((element, property) => getComputedStyle(element).getPropertyValue(property), check.property)
    results.push(toResult(browser, item, check, actual))
  }
  if (held.pointerDown) await page.mouse.up()
  held.pointerDown = false
  return results
}

function toResult(browser: string, item: PrecedenceCase, check: PrecedenceCheck, actual: string): PrecedenceResult {
  return { browser: browser, case: item.name, group: item.group, property: check.property, state: check.when, expected: check.expect, actual: actual, ok: actual === check.expect, ...(check.why === undefined ? {} : { why: check.why }) }
}

async function runBrowser(type: BrowserType, url: string): Promise<{ results: PrecedenceResult[]; version: string }> {
  const browser = await type.launch()
  const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage()
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') pageErrors.push(message.text())
  })
  await page.goto(url)
  await page.waitForFunction(() => (window as unknown as { __precedence?: { ready: boolean } }).__precedence?.ready === true)
  const results: PrecedenceResult[] = []
  const held: Held = { width: 800, scheme: 'light', pointerDown: false, moved: false }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
  for (const item of precedenceCases) results.push(...(await checkCase(page, held, type.name(), item)))
  const version = browser.version()
  await browser.close()
  if (pageErrors.length > 0) throw new Error(`the precedence page logged problems in ${type.name()}: ${pageErrors.slice(0, 5).join(' | ')}`)
  return { results: results, version: version }
}

export async function runPrecedence(): Promise<PrecedenceRun> {
  await buildPrecedencePage()
  const server = await preview({ configFile: false, root: resolve(packageRoot, 'src/browser/precedence'), logLevel: 'warn', build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
  const url = server.resolvedUrls?.local[0]
  if (url === undefined) throw new Error('the preview server of the precedence page has no URL')
  try {
    const chromiumRun = await runBrowser(chromium, url)
    const webkitRun = await runBrowser(webkit, url)
    const results = [...chromiumRun.results, ...webkitRun.results]
    return {
      meta: { generatedAt: new Date().toISOString(), chromium: chromiumRun.version, webkit: webkitRun.version, cases: precedenceCases.length, checks: precedenceCases.reduce((sum, item) => sum + item.checks.length, 0) },
      results: results,
      failures: results.filter((result) => !result.ok),
    }
  } finally {
    await new Promise<void>((done) => server.httpServer.close(() => done()))
  }
}

/** One line per failing check, for the console and the report. */
export function describeFailure(result: PrecedenceResult): string {
  const state = Object.entries(result.state).map(([key, value]) => `${key}=${String(value)}`).join(' ') || 'default'
  return `${result.browser}: ${result.case} [${state}] ${result.property}: expected ${result.expected}, got ${result.actual}${result.why === undefined ? '' : ` (${result.why})`}`
}
