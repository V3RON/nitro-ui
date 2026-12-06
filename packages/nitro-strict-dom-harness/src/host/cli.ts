#!/usr/bin/env bun
// nsd-parity: runs the parity harness. `bun src/host/cli.ts help` lists the commands.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { resolve } from 'node:path'
import { compareFrames } from '../compare'
import { allFixtures } from '../fixtures'
import type { Platform } from '../fixture'
import type { FixtureRow } from '../expectations'
import { mergeSupport, type SupportFile } from '../support'
import { runBrowsers } from './browser-run'
import { parseSets, runDevice } from './device-run'
import { repoRoot, packageRoot } from './paths'
import { runPerf } from './perf-run'
import { runReleaseBench } from './release-bench'
import { buildReport } from './report'
import { expectationsPath, judgeLog, loadDeviceLog, loadExpectations, loadExpected, type DeviceLog } from './results'
import { seedExpectations } from './seed'

const argv = process.argv.slice(2)
const command = argv[0] ?? 'help'

function option(name: string, fallback?: string): string | undefined {
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : fallback
}
const flag = (name: string) => argv.includes(`--${name}`)

const defaultOut = resolve(packageRoot, 'runs', 'latest')
const outDir = resolve(option('out', defaultOut)!)
const generatedSupport = resolve(packageRoot, 'generated', 'support.generated.json')

function git(...args: string[]): string {
  const result = Bun.spawnSync(['git', ...args], { cwd: repoRoot })
  return result.stdout.toString().trim()
}

function header(extra: string[] = []): string[] {
  const dirty = git('status', '--porcelain', '--', 'packages', 'apps').split('\n').filter(Boolean).length
  return [
    `Date: ${new Date().toISOString()}`,
    `Commit: ${git('rev-parse', '--short', 'HEAD')} (${dirty} uncommitted files under packages and apps)`,
    `Host load (1 min): ${loadavg()[0]!.toFixed(2)}`,
    `Fixtures: ${allFixtures.length}`,
    ...extra,
  ]
}

function logPathFor(platform: Platform): string {
  return resolve(option(platform === 'ios' ? 'ios-log' : 'android-log', resolve(outDir, `${platform}.log`))!)
}

function loadLogs(platforms: Platform[]) {
  const logs: Partial<Record<Platform, DeviceLog>> = {}
  for (const platform of platforms) {
    const path = logPathFor(platform)
    if (existsSync(path)) logs[platform] = loadDeviceLog(platform, path)
  }
  return logs
}

function readSupport(path: string): SupportFile | undefined {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as SupportFile) : undefined
}

/** Merges the generated entries into `packages/nitro-strict-dom/support.json` when milestone 01 has created it. */
function mergeIntoSupportJson(generated: SupportFile): string {
  // `--raise`: let measured `supported` replace a recorded `partial` (after a deliberate fix). Default: the worse status wins.
  const target = resolve(option('merge', resolve(repoRoot, 'packages/nitro-strict-dom/support.json'))!)
  const existing = readSupport(target)
  if (existing === undefined) return `support.json not found at ${target}: nothing merged. Generated file: ${generatedSupport}`
  writeFileSync(target, `${JSON.stringify(mergeSupport(existing, generated, { raise: flag('raise') }), null, 2)}\n`)
  return `Merged ${Object.keys(generated.entries).length} entries into ${target}`
}

function report(platforms: Platform[], extraHeader: string[] = []): boolean {
  const logs = loadLogs(platforms)
  const expectations = loadExpectations()
  const rows: Partial<Record<Platform, FixtureRow[]>> = {}
  for (const platform of platforms) {
    const log = logs[platform]
    if (log !== undefined) rows[platform] = judgeLog(log, expectations)
  }
  if (Object.keys(rows).length === 0) {
    console.error(`No device logs found (looked for ${platforms.map(logPathFor).join(', ')}). Run \`device --platform ios|android\` first.`)
    return false
  }
  const renderers = [...new Set(Object.values(logs).map((log) => log?.renderer))].join(', ')
  const result = buildReport({
    rows: rows,
    logs: logs,
    expectations: expectations,
    header: header([`Renderer: ${renderers}`, ...Object.values(logs).map((log) => `Log: ${log?.path} (${log?.lines.size} fixtures)`), ...extraHeader]),
    values: flag('values'),
    previousSupport: readSupport(generatedSupport),
  })
  mkdirSync(outDir, { recursive: true })
  writeFileSync(resolve(outDir, 'report.md'), result.text)
  // One record per fixture and platform, for tools that want numbers and not the table.
  const records = Object.entries(rows).flatMap(([platform, platformRows]) =>
    (platformRows ?? []).map((row) => ({ name: row.fixture.name, group: row.fixture.group, platform: platform, verdict: row.verdict, maxDelta: Number.isNaN(row.result.maxDelta) ? null : row.result.maxDelta, boundary: row.result.boundary })),
  )
  writeFileSync(resolve(outDir, 'results.json'), `${JSON.stringify(records)}\n`)
  console.log(result.text)
  mkdirSync(resolve(packageRoot, 'generated'), { recursive: true })
  writeFileSync(generatedSupport, `${JSON.stringify(result.support, null, 2)}\n`)
  writeFileSync(resolve(outDir, 'support.generated.json'), `${JSON.stringify(result.support, null, 2)}\n`)
  console.log(`Wrote ${resolve(outDir, 'report.md')} and ${generatedSupport}`)
  console.log(mergeIntoSupportJson(result.support))
  if (flag('update-expectations')) {
    const updated = seedExpectations(Object.values(rows).flat() as FixtureRow[], expectations, 'update')
    writeFileSync(expectationsPath, `${JSON.stringify(updated, null, 2)}\n`)
    console.log(`Updated ${expectationsPath}`)
  }
  return result.failed
}

/** Re-renders every fixture in both browsers and compares with the committed frames. Drift means the reset, the renderer or a browser changed. */
async function verifyBrowsers(): Promise<{ drift: string[]; lines: string[] }> {
  const files = await runBrowsers({ write: false })
  const drift: string[] = []
  const lines: string[] = []
  for (const file of files) {
    const committed = loadExpected(file.meta.dpr)
    let local = 0
    for (const [name, fresh] of Object.entries(file.fixtures)) {
      const old = committed.fixtures[name]
      const same = old !== undefined && compareFrames(old.chromium, fresh.chromium, 0.01).ok && compareFrames(old.webkit, fresh.webkit, 0.01).ok
      if (!same) {
        local++
        drift.push(`${name} @${file.meta.dpr}x`)
      }
    }
    lines.push(`web ${file.meta.dpr}x: ${file.meta.fixtureCount} fixtures in Chromium ${file.meta.chromium} and WebKit ${file.meta.webkit}, ${file.excluded.length} excluded (browsers disagree), ${local} differ from the committed frames`)
  }
  return { drift: drift, lines: lines }
}

async function withAndroidLock<T>(run: () => Promise<T>): Promise<T> {
  const lock = option('android-lock')
  if (lock === undefined) return run()
  const owner = option('lock-owner', '02-harness')!
  for (let waited = 0; ; waited++) {
    try {
      mkdirSync(lock)
      break
    } catch {
      if (waited === 0) console.log(`Waiting for the emulator lock ${lock}`)
      await new Promise((done) => setTimeout(done, 30000))
    }
  }
  writeFileSync(resolve(lock, 'owner'), `${owner}\n`)
  try {
    return await run()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

async function deviceLeg(platform: Platform): Promise<boolean> {
  const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', process.env.NSD_ANDROID_DEVICE ?? 'emulator-5554')
  if (device === undefined) throw new Error('Pass --ios-device <simulator UDID> or set NSD_IOS_DEVICE')
  const run = () => runDevice({ platform: platform, device: device, sets: parseSets(option('sets')), skipBuild: flag('skip-build'), outDir: outDir, testTimeout: Number(option('test-timeout', '20000')), verbose: flag('verbose') })
  const { logPath, exitCode } = await (platform === 'android' ? withAndroidLock(run) : run())
  console.log(`${platform}: log ${logPath}, nitro-ui exit code ${exitCode}`)
  return true
}

const platformsArg = () => (option('platforms', 'ios,android')!.split(',').filter((name) => name === 'ios' || name === 'android') as Platform[])

switch (command) {
  case 'browser': {
    const files = await runBrowsers({ shots: option('shots') })
    for (const file of files) console.log(`dpr ${file.meta.dpr}: ${file.meta.fixtureCount} fixtures, Chromium ${file.meta.chromium}, WebKit ${file.meta.webkit}, ${file.excluded.length} excluded where the browsers disagree: ${file.excluded.join(', ')}`)
    break
  }
  case 'device': {
    const platform = option('platform') as Platform | undefined
    if (platform !== 'ios' && platform !== 'android') throw new Error('Pass --platform ios|android')
    await deviceLeg(platform)
    break
  }
  case 'report': {
    process.exitCode = report(platformsArg()) ? 1 : 0
    break
  }
  case 'support': {
    const support = readSupport(generatedSupport)
    if (support === undefined) throw new Error(`No generated support file at ${generatedSupport}. Run \`report\` first.`)
    console.log(mergeIntoSupportJson(support))
    break
  }
  case 'expectations': {
    // Seeds expectations.json from the device logs: every fixture that differs becomes a known difference with the finding that findingOf() assigns.
    const logs = loadLogs(platformsArg())
    const rows = Object.values(logs).flatMap((log) => (log === undefined ? [] : judgeLog(log, { version: 1, known: {} })))
    const seeded = seedExpectations(rows, { version: 1, known: {} }, 'seed')
    writeFileSync(expectationsPath, `${JSON.stringify(seeded, null, 2)}\n`)
    console.log(`Wrote ${Object.keys(seeded.known).length} known differences to ${expectationsPath}`)
    break
  }
  case 'all': {
    const wanted = option('platforms', 'web,ios,android')!.split(',')
    let failed = false
    const extra: string[] = []
    if (wanted.includes('web') && !flag('skip-browser')) {
      const { drift, lines } = await verifyBrowsers()
      for (const line of lines) console.log(line)
      extra.push(...lines)
      if (drift.length > 0) {
        failed = true
        console.log(`WEB DRIFT: ${drift.length} fixtures differ from the committed browser frames: ${drift.slice(0, 20).join(', ')}`)
      }
    }
    const platforms = wanted.filter((name) => name === 'ios' || name === 'android') as Platform[]
    for (const platform of platforms) await deviceLeg(platform)
    failed = (platforms.length > 0 ? report(platforms, extra) : false) || failed
    process.exitCode = failed ? 1 : 0
    break
  }
  case 'perf': {
    // The paired mount comparison on a device: View against the renderer chosen in device/current.ts, A/A controls around it.
    const platform = option('platform', 'ios') as Platform
    const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', 'emulator-5554')
    if (device === undefined) throw new Error('Pass --ios-device or set NSD_IOS_DEVICE')
    if (flag('release')) {
      console.log(await runReleaseBench({ platform: platform, device: device, outDir: outDir, releaseLock: option('release-lock'), emulatorLock: option('android-lock'), owner: option('lock-owner', '02-harness')!, skipBuild: flag('skip-build'), timeoutSeconds: Number(option('timeout', '1200')) }))
      break
    }
    const run = () => runPerf({ platform: platform, device: device, outDir: outDir, skipBuild: flag('skip-build'), verbose: flag('verbose') })
    console.log(await (platform === 'android' ? withAndroidLock(run) : run()))
    break
  }
  case 'acceptance': {
    // Acceptance 2 of spec 02: a deliberately wrong default (flexDirection flipped in the device renderer) must fail the run.
    const platform = (option('platform', 'ios') as Platform)
    const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', 'emulator-5554')
    if (device === undefined) throw new Error('Pass --ios-device or set NSD_IOS_DEVICE')
    const run = () => runDevice({ platform: platform, device: device, sets: [], patterns: ['dom.parity.sabotage'], skipBuild: flag('skip-build'), outDir: outDir, logName: `${platform}-sabotage`, testTimeout: 20000, verbose: flag('verbose') })
    const { logPath } = await (platform === 'android' ? withAndroidLock(run) : run())
    const log = loadDeviceLog(platform, logPath)
    const rows = judgeLog(log, loadExpectations(), allFixtures.filter((fixture) => log.lines.has(fixture.name)))
    const regressions = rows.filter((row) => row.verdict === 'regression')
    console.log(`Sabotaged renderer (${log.renderer}): ${rows.length} fixtures measured, ${regressions.length} regressions reported`)
    for (const row of regressions.slice(0, 12)) console.log(`  REGRESSION ${row.fixture.name} (max ${Math.round(row.result.maxDelta * 1000) / 1000})`)
    if (rows.length === 0 || regressions.length === 0) {
      console.log('ACCEPTANCE 2 FAILED: the flipped default did not fail the run')
      process.exitCode = 1
    } else console.log('ACCEPTANCE 2 passed: the flipped default fails the run, as it must')
    break
  }
  default:
    console.log(`Usage: bun src/host/cli.ts <command> [options]
  browser                      Render all fixtures in Chromium and WebKit at 3x and 2.625x and write expected/dpr-<dpr>.json
  device --platform ios|android [--ios-device UDID] [--android-device serial] [--sets core,followup,finding20] [--skip-build] [--out dir]
  report [--platforms ios,android] [--values] [--update-expectations] [--ios-log f] [--android-log f]
  support [--merge path/to/support.json] [--raise]
  expectations [--platforms ios,android]   Seed expectations.json from the logs in --out (first-time or after a deliberate reset)
  all [--platforms web,ios,android] [--ios-device UDID] [--android-device serial] [--skip-build] [--skip-browser] [--android-lock dir]
  perf [--platform ios|android] [--release [--release-lock dir] [--android-lock dir]]   Paired mount comparison (View against the chosen renderer), raw samples to perf-[release-]<platform>.jsonl. Debug by default; --release builds and runs a Release app
  acceptance [--platform ios|android] [--android-lock dir]   Run a sabotaged renderer and require the report to fail
Logs and report go to --out (default runs/latest).`)
}
