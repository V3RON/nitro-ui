// The web column: every fixture rendered through the web target of nitro-strict-dom (html.div, css.create compiled by StyleX,
// react-dom), in Chromium and WebKit at each device pixel ratio, compared with the plain-DOM frames of `browser-run.ts`.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, webkit } from 'playwright'
import { build, preview, type PluginOption } from 'vite'
import dom from 'nitro-strict-dom/vite'
import { compareFrames, formatDiffs, type Comparison } from '../compare'
import { allFixtures } from '../fixtures'
import { browserDprs, type Frames } from '../fixture'
import { runBrowser } from './browser-run'
import type { RunSource } from './freshness'
import { loadExpected } from './results'
import { packageRoot } from './paths'
import { writeStyleModules } from './styles'

export const webStylesDir = resolve(packageRoot, 'generated', 'styles')
const webDist = resolve(packageRoot, 'generated', 'web-dist')

/** Frames of the web target may differ from plain DOM by this much (CSS px) before a fixture counts as different. Identical output gives 0. */
export const webTolerance = 0.01

export type WebFixtureResult = {
  /** The frames equal the plain-DOM frames in Chromium and in WebKit, at every pixel ratio. */
  ok: boolean
  /** Largest difference to plain DOM over browsers, pixel ratios and nodes. */
  maxDelta: number
  /** One line per difference, for the report. Empty when `ok`. */
  differences: string[]
}

export type WebRunFile = {
  /** `commit` and `uncommitted` say which code was rendered (`freshness.ts`): `report` fails when it is not the code at hand. */
  meta: { generatedAt: string; dprs: number[]; chromium: string; webkit: string; fixtureCount: number; commit?: string; uncommitted?: number }
  /** The renderer these frames come from. The `support` step writes the `web` column from this file only. */
  renderer: 'nitro-strict-dom-web'
  fixtures: Record<string, WebFixtureResult>
}

/** Builds the web page with the plugin an app uses (`dom()`), the way `vite build` does. */
/** `plugins` are extra Vite plugins after `dom()`: the control test of the harness uses one to break the reset. */
export async function buildWebPage(plugins: PluginOption[] = []): Promise<string> {
  writeStyleModules(webStylesDir, false)
  rmSync(webDist, { recursive: true, force: true })
  await build({
    configFile: false,
    root: resolve(packageRoot, 'src/browser/web'),
    logLevel: 'warn',
    // The plugin of the web target: validation, the layer statement, StyleX. The page needs no React plugin.
    plugins: [dom({ root: packageRoot }), ...plugins],
    resolve: { alias: { 'parity-fixtures': resolve(packageRoot, 'src/browser/fixtures-entry.ts'), 'parity-styles': resolve(webStylesDir, 'table.ts') } },
    server: { fs: { strict: false } },
    build: { outDir: webDist, emptyOutDir: true, minify: false },
  })
  return webDist
}

function compareBrowser(reference: Record<string, Frames>, frames: Record<string, Frames>, browser: string, dpr: number): { maxDelta: number; differences: string[]; byName: Record<string, { maxDelta: number; differences: string[] }> } {
  const byName: Record<string, { maxDelta: number; differences: string[] }> = {}
  let maxDelta = 0
  for (const name of Object.keys(reference)) {
    const comparison: Comparison = compareFrames(reference[name]!, frames[name] ?? {}, webTolerance)
    byName[name] = { maxDelta: comparison.maxDelta, differences: comparison.ok ? [] : formatDiffs(`${browser} @${dpr}x`, comparison).split('\n') }
    maxDelta = Math.max(maxDelta, comparison.maxDelta)
  }
  return { maxDelta: maxDelta, differences: [], byName: byName }
}

export async function runWeb(options: { dprs?: readonly number[]; shots?: string; source?: RunSource; plugins?: PluginOption[] } = {}): Promise<WebRunFile> {
  const dprs = options.dprs ?? browserDprs
  const names = allFixtures.map((fixture) => fixture.name)
  await buildWebPage(options.plugins)
  const server = await preview({ configFile: false, root: resolve(packageRoot, 'src/browser/web'), logLevel: 'warn', build: { outDir: webDist }, preview: { port: 0, host: '127.0.0.1' } })
  const url = server.resolvedUrls?.local[0]
  if (url === undefined) throw new Error('the preview server of the web page has no URL')
  const fixtures: Record<string, WebFixtureResult> = Object.fromEntries(names.map((name) => [name, { ok: true, maxDelta: 0, differences: [] }]))
  let chromiumVersion = ''
  let webkitVersion = ''
  try {
    for (const dpr of dprs) {
      const plain = loadExpected(dpr)
      const chromiumRun = await runBrowser(chromium, url, dpr, names, options.shots === undefined ? undefined : `${options.shots}/web`)
      const webkitRun = await runBrowser(webkit, url, dpr, names, options.shots === undefined ? undefined : `${options.shots}/web`)
      chromiumVersion = chromiumRun.version
      webkitVersion = webkitRun.version
      const reference = (browser: 'chromium' | 'webkit') => Object.fromEntries(names.map((name) => [name, plain.fixtures[name]?.[browser] ?? {}]))
      for (const [browser, run] of [['chromium', chromiumRun], ['webkit', webkitRun]] as const) {
        const result = compareBrowser(reference(browser), run.frames, browser, dpr)
        for (const name of names) {
          const entry = result.byName[name]!
          const target = fixtures[name]!
          target.maxDelta = Math.max(target.maxDelta, entry.maxDelta)
          if (entry.differences.length > 0) {
            target.ok = false
            target.differences.push(...entry.differences)
          }
        }
      }
    }
  } finally {
    await new Promise<void>((done) => server.httpServer.close(() => done()))
  }
  return {
    meta: { generatedAt: new Date().toISOString(), dprs: [...dprs], chromium: chromiumVersion, webkit: webkitVersion, fixtureCount: names.length, ...options.source },
    renderer: 'nitro-strict-dom-web',
    fixtures: fixtures,
  }
}

export function writeWebRun(path: string, file: WebRunFile): void {
  mkdirSync(resolve(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(file)}\n`)
}
