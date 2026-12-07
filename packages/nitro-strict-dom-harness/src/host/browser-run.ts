// Renders every fixture in Chromium and WebKit at each device pixel ratio and writes the frames to expected/dpr-<dpr>.json.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, webkit, type BrowserType } from 'playwright'
import { createServer } from 'vite'
import { compareFrames, browserDisagreement, type ReferenceFixture } from '../compare'
import { allFixtures } from '../fixtures'
import { browserDprs, defaultViewport, type Frames } from '../fixture'
import { packageRoot } from './paths'

export type ExpectedFile = {
  meta: { generatedAt: string; dpr: number; chromium: string; webkit: string; playwright: string; fixtureCount: number }
  /** Fixtures where Chromium and WebKit differ by more than {@link browserDisagreement}. They are left out of every parity count. */
  excluded: string[]
  fixtures: Record<string, ReferenceFixture>
}

export function expectedPath(dpr: number): string {
  return resolve(packageRoot, 'expected', `dpr-${dpr}.json`)
}

export async function runBrowser(type: BrowserType, url: string, dpr: number, names: string[], shots: string | undefined) {
  const browser = await type.launch()
  const context = await browser.newContext({ viewport: defaultViewport, deviceScaleFactor: dpr })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(`[${type.name()}] page error: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`[${type.name()}] console: ${message.text()}`)
  })
  await page.goto(url)
  await page.waitForFunction(() => (window as unknown as { __parity?: unknown }).__parity !== undefined)
  const frames: Record<string, Frames> = {}
  for (const name of names) {
    frames[name] = await page.evaluate((fixtureName) => (window as unknown as { __parity: { run(name: string): Frames } }).__parity.run(fixtureName), name)
    if (shots !== undefined) {
      mkdirSync(shots, { recursive: true })
      const fixture = allFixtures.find((candidate) => candidate.name === name)
      await page.screenshot({ path: `${shots}/${dpr}-${type.name()}-${name.replace(/[^a-z0-9_.-]+/gi, '_')}.png`, clip: { x: 0, y: 0, ...(fixture?.viewport ?? defaultViewport) } })
    }
  }
  const version = browser.version()
  await browser.close()
  return { frames: frames, version: version }
}

export async function runBrowsers(options: { dprs?: readonly number[]; shots?: string; write?: boolean } = {}): Promise<ExpectedFile[]> {
  const dprs = options.dprs ?? browserDprs
  const names = allFixtures.map((fixture) => fixture.name)
  if (new Set(names).size !== names.length) throw new Error('Fixture names must be unique')
  const server = await createServer({
    configFile: false,
    root: resolve(packageRoot, 'src/browser'),
    logLevel: 'warn',
    resolve: { alias: { 'parity-fixtures': resolve(packageRoot, 'src/browser/fixtures-entry.ts') } },
    server: { port: 0, fs: { strict: false } },
  })
  await server.listen()
  const address = server.httpServer!.address()
  const url = `http://localhost:${typeof address === 'object' && address !== null ? address.port : 5173}/index.html`
  const files: ExpectedFile[] = []
  try {
    const playwrightVersion = (await import('playwright/package.json', { with: { type: 'json' } })).default.version
    for (const dpr of dprs) {
      const chromiumRun = await runBrowser(chromium, url, dpr, names, options.shots)
      const webkitRun = await runBrowser(webkit, url, dpr, names, options.shots)
      const file: ExpectedFile = {
        meta: { generatedAt: new Date().toISOString(), dpr: dpr, chromium: chromiumRun.version, webkit: webkitRun.version, playwright: playwrightVersion, fixtureCount: names.length },
        excluded: [],
        fixtures: {},
      }
      for (const name of names) {
        const a = chromiumRun.frames[name]!
        const b = webkitRun.frames[name]!
        const comparison = compareFrames(a, b, 0)
        file.fixtures[name] = { chromium: a, webkit: b, browserMaxDelta: comparison.maxDelta }
        if (comparison.maxDelta > browserDisagreement) file.excluded.push(name)
      }
      files.push(file)
      if (options.write !== false) writeExpected(file)
    }
  } finally {
    await server.close()
  }
  return files
}

/** One fixture per line, so a diff of a regenerated file shows which fixtures moved. */
export function writeExpected(file: ExpectedFile) {
  mkdirSync(resolve(packageRoot, 'expected'), { recursive: true })
  const lines = Object.entries(file.fixtures).map(([name, fixture]) => `${JSON.stringify(name)}: ${JSON.stringify(fixture)}`)
  const text = `{\n"meta": ${JSON.stringify(file.meta)},\n"excluded": ${JSON.stringify(file.excluded)},\n"fixtures": {\n${lines.join(',\n')}\n}\n}\n`
  writeFileSync(expectedPath(file.meta.dpr), text)
}
