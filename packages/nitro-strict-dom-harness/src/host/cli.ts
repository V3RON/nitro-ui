#!/usr/bin/env bun
// nsd-parity: runs the parity harness. `bun src/host/cli.ts help` lists the commands.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { resolve } from 'node:path'
import { compareFrames } from '../compare'
import { defaultRendererName, isRendererName, rendererNames, supportRendererName } from '../device/names'
import { checkExclusions, type FixtureRow } from '../expectations'
import { allFixtures } from '../fixtures'
import { browserDprs, platformDpr, type Platform } from '../fixture'
import { emptyWritten, mergeSupport, type SupportFile, type WrittenFile } from '../support'
import { runBrowsers } from './browser-run'
import { devicePixelRatio } from './device-info'
import { parseSets, runDevice } from './device-run'
import { staleReasons, treeState, webRunReasons, type RunSource } from './freshness'
import { packageRoot, repoRoot } from './paths'
import { runPerf } from './perf-run'
import { runReleaseBench } from './release-bench'
import { buildReport } from './report'
import { dprKey, expectationsPath, judgeLog, loadDeviceLog, loadExpectations, loadExpected, logProblems } from './results'
import { loadRuns as loadRunsOf } from './runs'
import { pinExclusions, seedExpectations } from './seed'
import { runSabotage } from './sabotage-logs'
import { writeStyleModules } from './styles'
import { describeFailure, runPrecedence } from './precedence-run'
import { runWeb, writeWebRun, type WebRunFile } from './web-run'

const argv = process.argv.slice(2)
const command = argv[0] ?? 'help'

function option(name: string, fallback?: string): string | undefined {
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : fallback
}
/** Every value of an option that may be repeated or comma separated. */
function optionList(name: string): string[] {
  const values: string[] = []
  argv.forEach((arg, index) => {
    if (arg === `--${name}` && argv[index + 1] !== undefined) values.push(...argv[index + 1]!.split(',').filter(Boolean))
  })
  return values
}
const flag = (name: string) => argv.includes(`--${name}`)

const defaultOut = resolve(packageRoot, 'runs', 'latest')
const outDir = resolve(option('out', defaultOut)!)
const supportWrittenPath = resolve(packageRoot, 'support.written.json')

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

/** The renderers a run is about: `--renderers a,b` or `--expect-renderer a,b`, default the one `device/names.ts` names (the one `current.ts` exports). */
function renderersArg(): string[] {
  const asked = [...optionList('renderers'), ...optionList('expect-renderer')]
  const names = asked.length === 0 ? [defaultRendererName] : [...new Set(asked)]
  for (const name of names) if (!isRendererName(name)) throw new Error(`Unknown renderer "${name}". Renderers: ${rendererNames.join(', ')}`)
  return names
}

const platformsArg = (name = 'platforms', fallback = 'ios,android') => option(name, fallback)!.split(',').filter((value) => value === 'ios' || value === 'android') as Platform[]

function logPathFor(platform: Platform, renderer: string, many: boolean): string {
  const explicit = option(platform === 'ios' ? 'ios-log' : 'android-log')
  if (explicit !== undefined) {
    if (many) throw new Error(`--${platform}-log names one log; with several renderers use the default names ${outDir}/${platform}.<renderer>.log`)
    return resolve(explicit)
  }
  return resolve(outDir, `${platform}.${renderer}.log`)
}

const webRunPath = resolve(outDir, 'web.json')

/** The web column of this run: `parity web` writes `web.json` next to the device logs. */
function readWeb(): WebRunFile | undefined {
  return existsSync(webRunPath) ? (JSON.parse(readFileSync(webRunPath, 'utf8')) as WebRunFile) : undefined
}

/** The code a run starting now is made from, as it is recorded in the run's file. */
function runSource(): Required<RunSource> {
  const tree = treeState()
  return { commit: tree.commit, uncommitted: tree.uncommitted.length }
}

function readSupport(path: string): SupportFile | undefined {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as SupportFile) : undefined
}

function writeJson(path: string, value: unknown) {
  mkdirSync(resolve(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function loadRuns(renderers: string[], platforms: Platform[]) {
  return loadRunsOf({ renderers: renderers, platforms: platforms, expectations: loadExpectations(), pathOf: (platform, renderer) => logPathFor(platform, renderer, renderers.length > 1) })
}

/** Judges the logs, writes the report and the run record into `--out` (nothing tracked), and says whether the run failed. */
function report(): boolean {
  const renderers = renderersArg()
  const platforms = platformsArg()
  const strict = flag('strict')
  const expectations = loadExpectations()
  const loaded = loadRuns(renderers, platforms)
  const web = flag('no-web') ? undefined : readWeb()
  const tree = treeState()
  const supportRenderer = renderers.includes(supportRendererName) ? supportRendererName : renderers[0]!
  const result = buildReport({
    runs: loaded.runs,
    expectations: expectations,
    header: header([`Renderers: ${renderers.join(', ')}`, `Platforms: ${platforms.join(', ')}`, ...loaded.runs.flatMap((run) => Object.values(run.logs).map((log) => `Log: ${log?.path} (${log?.lines.size} fixtures)`))]),
    values: flag('values'),
    strict: strict,
    supportRenderer: supportRenderer,
    problems: [...loaded.problems, ...(flag('no-web') ? [] : webRunReasons(web, tree, webRunPath))],
    fixtureCount: allFixtures.length,
    ...(web === undefined ? {} : { web: web }),
  })
  mkdirSync(outDir, { recursive: true })
  writeFileSync(resolve(outDir, 'report.md'), result.text)
  // One record per fixture, platform and renderer, for tools that want numbers and not the table.
  const records = loaded.runs.flatMap((run) =>
    Object.entries(run.rows).flatMap(([platform, platformRows]) =>
      (platformRows ?? []).map((row) => ({ renderer: run.renderer, name: row.fixture.name, group: row.fixture.group, platform: platform, verdict: row.verdict, maxDelta: Number.isFinite(row.result.maxDelta) ? row.result.maxDelta : null, boundary: row.result.boundary })),
    ),
  )
  writeFileSync(resolve(outDir, 'results.json'), `${JSON.stringify(records)}\n`)
  // The record the `support` step checks before it merges anything.
  writeJson(resolve(outDir, 'run.json'), { failed: result.failed, strict: strict, renderers: renderers, platforms: platforms, supportRenderer: supportRenderer, commit: tree.commit, uncommitted: tree.uncommitted.length, date: new Date().toISOString(), reasons: result.reasons })
  if (result.support !== undefined) writeJson(resolve(outDir, 'support.generated.json'), result.support)
  console.log(result.text)
  console.log(`Wrote ${resolve(outDir, 'report.md')}, results.json, run.json and support.generated.json. Nothing tracked was changed; run \`support\` to merge into support.json after a passing run.`)
  return result.failed
}

/** Merges the generated entries of a passing run into `packages/nitro-strict-dom/support.json`, and records which statuses the harness wrote. */
function support(): void {
  const runPath = resolve(outDir, 'run.json')
  const generatedPath = resolve(outDir, 'support.generated.json')
  if (!existsSync(runPath) || !existsSync(generatedPath)) throw new Error(`No report in ${outDir}. Run \`report\` first (same --out).`)
  const run = JSON.parse(readFileSync(runPath, 'utf8')) as RunSource & { failed: boolean; strict: boolean; platforms: Platform[]; reasons: string[] }
  if (run.failed) throw new Error(`The run in ${outDir} failed, so nothing is merged into support.json:\n- ${run.reasons.join('\n- ')}`)
  const stale = staleReasons(`The report in ${outDir}`, run, treeState(), '`report`')
  if (stale.length > 0) throw new Error(`Nothing is merged into support.json:\n- ${stale.join('\n- ')}`)
  const generated = JSON.parse(readFileSync(generatedPath, 'utf8')) as SupportFile
  const target = resolve(option('merge', resolve(repoRoot, 'packages/nitro-strict-dom/support.json'))!)
  const existing = readSupport(target)
  if (existing === undefined) throw new Error(`support.json not found at ${target}`)
  // `--written <file>` is read and written, so a dry run on copies (CI) starts from a copy of the tracked file and a second run is a no-op.
  const writtenPath = resolve(option('written', supportWrittenPath)!)
  const written = existsSync(writtenPath) ? (JSON.parse(readFileSync(writtenPath, 'utf8')) as WrittenFile) : emptyWritten()
  const result = mergeSupport(existing, generated, { raise: optionList('raise'), written: written })
  writeFileSync(target, `${JSON.stringify(result.support, null, 2)}\n`)
  writeJson(writtenPath, result.written)
  console.log(`Merged ${Object.keys(generated.entries).length} generated entries into ${target}: ${result.changed.length} changed${result.changed.length > 0 ? ` (${result.changed.slice(0, 20).join(', ')}${result.changed.length > 20 ? ', ...' : ''})` : ''}. Statuses written by the harness are tracked in ${writtenPath}.`)
}

/** Re-renders every fixture in both browsers and compares with the committed frames at 0.01 px. `meta.generatedAt` changes every run, so the files are not diffed as text. */
async function verifyBrowsers(): Promise<{ problems: string[]; lines: string[] }> {
  const files = await runBrowsers({ write: false })
  const problems: string[] = []
  const lines: string[] = []
  const excludedByDpr: Record<string, string[]> = {}
  for (const file of files) {
    const committed = loadExpected(file.meta.dpr)
    let local = 0
    for (const name of new Set([...Object.keys(file.fixtures), ...Object.keys(committed.fixtures)])) {
      const fresh = file.fixtures[name]
      const old = committed.fixtures[name]
      const same = old !== undefined && fresh !== undefined && compareFrames(old.chromium, fresh.chromium, 0.01).ok && compareFrames(old.webkit, fresh.webkit, 0.01).ok
      if (!same) {
        local++
        problems.push(`${name} @${file.meta.dpr}x differs from the committed browser frames (or is not committed)`)
      }
    }
    excludedByDpr[dprKey(file.meta.dpr)] = file.excluded
    lines.push(`web ${file.meta.dpr}x: ${file.meta.fixtureCount} fixtures in Chromium ${file.meta.chromium} and WebKit ${file.meta.webkit}, ${file.excluded.length} excluded (browsers disagree), ${local} differ from the committed frames`)
  }
  problems.push(...checkExclusions(loadExpectations(), excludedByDpr, allFixtures.length))
  return { problems: problems, lines: lines }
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

async function deviceLeg(platform: Platform, renderer: string, skipBuild: boolean): Promise<void> {
  const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', process.env.NSD_ANDROID_DEVICE ?? 'emulator-5554')
  if (device === undefined) throw new Error('Pass --ios-device <simulator UDID> or set NSD_IOS_DEVICE')
  const run = () => runDevice({ platform: platform, device: device, sets: parseSets(option('sets')), renderer: renderer, skipBuild: skipBuild, outDir: outDir, testTimeout: Number(option('test-timeout', '20000')), verbose: flag('verbose') })
  const { logPath, exitCode } = await (platform === 'android' ? withAndroidLock(run) : run())
  console.log(`${platform}: ${renderer}: log ${logPath}, nitro-ui exit code ${exitCode}`)
}

switch (command) {
  case 'browser': {
    if (flag('check')) {
      const { problems, lines } = await verifyBrowsers()
      for (const line of lines) console.log(line)
      if (problems.length > 0) {
        console.log(`BROWSER CHECK FAILED (${problems.length}):\n- ${problems.slice(0, 30).join('\n- ')}${problems.length > 30 ? '\n- ...' : ''}`)
        process.exitCode = 1
      } else console.log('Browser check passed: the committed frames match a fresh render within 0.01 px and every exclusion is pinned.')
      break
    }
    const files = await runBrowsers({ shots: option('shots') })
    for (const file of files) console.log(`dpr ${file.meta.dpr}: ${file.meta.fixtureCount} fixtures, Chromium ${file.meta.chromium}, WebKit ${file.meta.webkit}, ${file.excluded.length} excluded where the browsers disagree: ${file.excluded.join(', ')}`)
    const stale = checkExclusions(loadExpectations(), Object.fromEntries(files.map((file) => [dprKey(file.meta.dpr), file.excluded])), allFixtures.length)
    if (stale.length > 0) console.log(`Exclusions to review in expectations.json (\`expectations pin\`):\n- ${stale.join('\n- ')}`)
    break
  }
  case 'web': {
    // The web column: the fixtures through nitro-strict-dom's web target (react-dom, StyleX), compared with the plain-DOM frames.
    const file = await runWeb({ shots: option('shots'), source: runSource() })
    const different = Object.entries(file.fixtures).filter(([, result]) => !result.ok)
    writeWebRun(resolve(outDir, 'web.json'), file)
    console.log(`web target: ${file.meta.fixtureCount} fixtures in Chromium ${file.meta.chromium} and WebKit ${file.meta.webkit} at ${file.meta.dprs.join('x, ')}x: ${file.meta.fixtureCount - different.length} equal to plain DOM, ${different.length} differ (largest difference ${Math.max(...Object.values(file.fixtures).map((result) => result.maxDelta))} px). Wrote ${resolve(outDir, 'web.json')}`)
    for (const [name, result] of different.slice(0, 20)) console.log(`- ${name}: ${result.differences.slice(0, 3).join(' | ')}`)
    if (different.length > 0) process.exitCode = 1
    break
  }
  case 'precedence': {
    // The precedence fixtures on the web: conditions, combined conditions, merging, themes and tag defaults, in both browsers.
    const run = await runPrecedence()
    writeJson(resolve(outDir, 'precedence.json'), run)
    console.log(`precedence: ${run.meta.cases} cases, ${run.meta.checks} checks, in Chromium ${run.meta.chromium} and WebKit ${run.meta.webkit}: ${run.results.length - run.failures.length} of ${run.results.length} results as the specs say, ${run.failures.length} differ`)
    for (const failure of run.failures.slice(0, 40)) console.log(`- ${describeFailure(failure)}`)
    if (run.failures.length > 0) process.exitCode = 1
    break
  }
  case 'density': {
    // Checks that the device has the pixel ratio the browser frames of its platform were rendered at (Android 420 dpi = 2.625x, iOS 3x).
    const platform = option('platform') as Platform | undefined
    if (platform !== 'ios' && platform !== 'android') throw new Error('Pass --platform ios|android')
    const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', process.env.NSD_ANDROID_DEVICE ?? 'emulator-5554')
    if (device === undefined) throw new Error('Pass --ios-device or --android-device')
    const found = devicePixelRatio(platform, device)
    const ok = Math.abs(found.ratio - platformDpr[platform]) <= 0.001
    console.log(`${platform} ${device}: pixel ratio ${found.ratio} (${found.source}); the browser frames are for ${platformDpr[platform]}x: ${ok ? 'ok' : 'MISMATCH'}`)
    if (!ok) process.exitCode = 1
    break
  }
  case 'device': {
    const platform = option('platform') as Platform | undefined
    if (platform !== 'ios' && platform !== 'android') throw new Error('Pass --platform ios|android')
    let first = true
    for (const renderer of renderersArg()) {
      await deviceLeg(platform, renderer, flag('skip-build') || !first)
      first = false
    }
    break
  }
  case 'report': {
    process.exitCode = report() ? 1 : 0
    break
  }
  case 'support': {
    support()
    break
  }
  case 'expectations': {
    // `seed`: every fixture that differs becomes a known difference with its finding (first run, or a deliberate reset).
    // `update`: re-records the differences that changed and drops the ones that are gone. `pin`: pins the browsers' exclusions.
    // All three rewrite expectations.json, which is tracked and reviewed like code. Logs are read for the renderers and platforms given.
    const mode = argv[1] === 'seed' || argv[1] === 'update' || argv[1] === 'pin' ? argv[1] : undefined
    if (mode === undefined) throw new Error('Usage: expectations seed|update|pin [--renderers a,b] [--platforms ios,android]')
    const platforms = platformsArg()
    let expectations = mode === 'seed' ? { ...loadExpectations(), renderers: {} } : loadExpectations()
    if (mode !== 'pin') {
      const loaded = loadRuns(renderersArg(), platforms)
      if (loaded.problems.length > 0) throw new Error(`Cannot record expectations from logs that have problems:\n- ${loaded.problems.join('\n- ')}`)
      for (const run of loaded.runs) expectations = seedExpectations(Object.values(run.rows).flat() as FixtureRow[], run.renderer, expectations, mode)
    }
    const dprs = [...new Set(platforms.map((platform) => platformDpr[platform]))]
    expectations = pinExclusions(expectations, Object.fromEntries(dprs.map((dpr) => [dprKey(dpr), loadExpected(dpr).excluded])))
    writeJson(expectationsPath, expectations)
    console.log(`Wrote ${expectationsPath}: ${Object.entries(expectations.renderers).map(([name, value]) => `${name}: ${Object.keys(value.known).length} known differences`).join(', ')}; excluded ${Object.entries(expectations.excluded).map(([dpr, names]) => `${names.length} at ${dpr}x`).join(', ')}`)
    break
  }
  case 'all': {
    const wanted = option('platforms', 'web,ios,android')!.split(',')
    const renderers = renderersArg()
    let failed = false
    const extra: string[] = []
    if (wanted.includes('web') && !flag('skip-browser')) {
      const { problems, lines } = await verifyBrowsers()
      for (const line of lines) console.log(line)
      extra.push(...lines)
      if (problems.length > 0) {
        failed = true
        console.log(`WEB CHECK FAILED: ${problems.length} problems: ${problems.slice(0, 20).join('; ')}`)
      }
      // The web column: the fixtures through the web target of nitro-strict-dom, compared with the plain DOM frames just checked.
      const file = await runWeb({ source: runSource() })
      writeWebRun(resolve(outDir, 'web.json'), file)
      const different = Object.values(file.fixtures).filter((result) => !result.ok).length
      const line = `web target: ${file.meta.fixtureCount} fixtures through nitro-strict-dom in Chromium ${file.meta.chromium} and WebKit ${file.meta.webkit}: ${file.meta.fixtureCount - different} equal to plain DOM, ${different} differ`
      console.log(line)
      extra.push(line)
      if (different > 0) failed = true
      // The precedence fixtures (conditions, merging, themes, tag defaults) through the same web target.
      const precedence = await runPrecedence()
      writeJson(resolve(outDir, 'precedence.json'), precedence)
      const precedenceLine = `precedence: ${precedence.meta.checks} checks in ${precedence.meta.cases} cases, both browsers: ${precedence.results.length - precedence.failures.length} of ${precedence.results.length} as the specs say`
      console.log(precedenceLine)
      for (const failure of precedence.failures.slice(0, 20)) console.log(`- ${describeFailure(failure)}`)
      if (precedence.failures.length > 0) failed = true
    } else {
      // Do not judge a device run against the web run of an earlier run.
      argv.push('--no-web')
    }
    const platforms = wanted.filter((name) => name === 'ios' || name === 'android') as Platform[]
    for (const platform of platforms) {
      let first = true
      for (const renderer of renderers) {
        await deviceLeg(platform, renderer, flag('skip-build') || !first)
        first = false
      }
    }
    // `report` reads --platforms as device platforms only.
    if (platforms.length > 0) {
      const at = argv.indexOf('--platforms')
      if (at >= 0) argv.splice(at, 2, '--platforms', platforms.join(','))
      else argv.push('--platforms', platforms.join(','))
      failed = report() || failed
    }
    process.exitCode = failed ? 1 : 0
    break
  }
  case 'sabotage': {
    // Mutates the real logs in --out (empty frames, NaN, lost nodes, a shift, a garbage renderer, a missing log, ...) and requires the report to fail on each.
    const renderer = renderersArg()[0]!
    const results = runSabotage(outDir, renderer, loadExpectations())
    let bad = 0
    for (const [index, result] of results.entries()) {
      const mustFail = index > 0
      const wrong = result.failed !== mustFail
      if (wrong) bad++
      console.log(`${wrong ? 'WRONG' : 'ok   '} ${result.name}: run ${result.failed ? 'FAILED' : 'passed'} (${mustFail ? 'must fail' : 'must pass'}) [${result.counts}]${result.reasons.length > 0 ? ` ${result.reasons[0]!.slice(0, 120)}` : ''}`)
    }
    console.log(bad === 0 ? `All ${results.length} sabotage checks behave: the control passes and ${results.length - 1} sabotaged runs fail.` : `${bad} sabotage checks behave wrongly.`)
    process.exitCode = bad === 0 ? 0 : 1
    break
  }
  case 'styles': {
    // Prepared for milestone 04: one `css.create` module per fixture, so `html.*` can be tested through static rules.
    const target = resolve(option('to', resolve(packageRoot, 'generated', 'styles'))!)
    const count = writeStyleModules(target, flag('check'))
    console.log(`${flag('check') ? 'Checked' : 'Wrote'} ${count} style modules in ${target}`)
    break
  }
  case 'perf': {
    // The paired mount comparison on a device: View against the candidate renderer, A/A controls around it.
    const platform = option('platform', 'ios') as Platform
    const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', 'emulator-5554')
    if (device === undefined) throw new Error('Pass --ios-device or set NSD_IOS_DEVICE')
    if (flag('release')) {
      console.log(await runReleaseBench({ platform: platform, device: device, outDir: outDir, releaseLock: option('release-lock'), emulatorLock: option('android-lock'), owner: option('lock-owner', '02-harness')!, skipBuild: flag('skip-build'), timeoutSeconds: Number(option('timeout', '1200')), counts: option('counts') === undefined ? undefined : optionList('counts').map(Number), suite: option('scenario') === 'layout' ? 'layout' : ['runtime', 'weakrefs', 'stages'].includes(option('suite') ?? '') ? (option('suite') as 'runtime' | 'weakrefs' | 'stages') : undefined, rounds: option('rounds') === undefined ? undefined : Number(option('rounds')), warmup: option('warmup') === undefined ? undefined : Number(option('warmup')), settleMs: option('settle-ms') === undefined ? undefined : Number(option('settle-ms')), mounts: option('mounts') === undefined ? undefined : Number(option('mounts')), settleEvery: option('settle-every') === undefined ? undefined : Number(option('settle-every')), only: option('only') === undefined ? undefined : optionList('only'), weakVariant: option('weak-variant') === 'harness' ? 'harness' : undefined, settleRounds: option('settle-rounds') === undefined ? undefined : Number(option('settle-rounds')), forceGc: option('force-gc') === 'trim' ? 'trim' : option('force-gc') === 'observe' ? 'observe' : 'none' }))
      break
    }
    const run = () => runPerf({ platform: platform, device: device, outDir: outDir, skipBuild: flag('skip-build'), verbose: flag('verbose') })
    console.log(await (platform === 'android' ? withAndroidLock(run) : run()))
    break
  }
  case 'acceptance': {
    // Acceptance 2 of spec 02: a deliberately wrong default (flexDirection flipped in the device renderer) must fail the run.
    const platform = option('platform', 'ios') as Platform
    const device = platform === 'ios' ? option('ios-device', process.env.NSD_IOS_DEVICE) : option('android-device', 'emulator-5554')
    if (device === undefined) throw new Error('Pass --ios-device or set NSD_IOS_DEVICE')
    const base = defaultRendererName
    const run = () => runDevice({ platform: platform, device: device, sets: [], patterns: ['dom.parity.sabotage'], skipBuild: flag('skip-build'), outDir: outDir, logName: `${platform}-sabotage`, testTimeout: 20000, verbose: flag('verbose') })
    const { logPath } = await (platform === 'android' ? withAndroidLock(run) : run())
    const log = loadDeviceLog(platform, logPath)
    const problems = logProblems(log, { renderer: `${base}+flipped-flexDirection`, allowUnknownRenderer: true })
    const rows = judgeLog(log, loadExpectations(), base, allFixtures.filter((fixture) => log.lines.has(fixture.name)))
    const regressions = rows.filter((row) => row.verdict === 'regression')
    console.log(`Sabotaged renderer (${log.renderers.join(', ')}): ${rows.length} fixtures measured, ${regressions.length} regressions reported${problems.length > 0 ? `, ${problems.length} problems: ${problems.join('; ')}` : ''}`)
    for (const row of regressions.slice(0, 12)) console.log(`  REGRESSION ${row.fixture.name} (max ${Math.round(row.result.maxDelta * 1000) / 1000})`)
    if (problems.length > 0 || rows.length === 0 || regressions.length === 0) {
      console.log('ACCEPTANCE 2 FAILED: the flipped default did not fail the run')
      process.exitCode = 1
    } else console.log('ACCEPTANCE 2 passed: the flipped default fails the run, as it must')
    break
  }
  default:
    console.log(`Usage: bun src/host/cli.ts <command> [options]
  browser [--check]            Render all fixtures in Chromium and WebKit at ${browserDprs.map((dpr) => `${dpr}x`).join(' and ')} and write expected/dpr-<dpr>.json. --check renders into memory instead and compares
                               with the committed frames at 0.01 px (what CI runs), and checks that every exclusion is pinned
  density --platform ios|android [--ios-device UDID] [--android-device serial]   Fails when the device's pixel ratio is not the one of the browser frames (Android 420 dpi)
  device --platform ios|android [--renderers nitro-view,html-div] [--ios-device UDID] [--android-device serial] [--sets core,followup,finding20,engine] [--skip-build] [--out dir]
                               One log per renderer: <out>/<platform>.<renderer>.log. Every PARITY line gets the device's pixel ratio
  report [--platforms ios,android] [--expect-renderer nitro-view[,html-div]] [--strict] [--values] [--out dir]
                               Judges the logs. Fails on a regression, a fixture without usable frames, a missing log for a requested platform,
                               a log of another or of mixed renderers, a wrong pixel ratio, an exclusion that is not pinned, and with --strict a fixed difference.
                               Also fails when <out>/web.json (from \`web\`) is missing, was made at another commit or with uncommitted files, or
                               the tree has uncommitted files now; --no-web judges the devices alone.
                               Writes report.md, results.json, run.json and support.generated.json into --out. Nothing tracked.
  support [--out dir] [--merge path/to/support.json] [--raise key[,key]]
                               After a passing report of the code at hand (same commit, nothing uncommitted): merges the generated statuses into support.json and records which ones the harness wrote
  expectations seed|update|pin [--renderers a,b] [--platforms ios,android]   Rewrites expectations.json (tracked) from the logs in --out
  all [--platforms web,ios,android] [--renderers a,b] [--ios-device UDID] [--android-device serial] [--skip-build] [--skip-browser] [--strict] [--android-lock dir]
  sabotage [--renderers r] [--out dir]   Mutates the real logs of a run and requires the report to fail on each mutation
  styles [--check] [--to dir]  Writes one css.create module per fixture (prepared for milestone 04)
  perf [--platform ios|android] [--counts 250,500,1000,2000] [--scenario layout] [--suite runtime|stages|weakrefs] [--rounds n] [--warmup n] [--settle-ms n] [--mounts n --settle-every n] [--only word,word] [--weak-variant simple|harness] [--settle-rounds n] [--force-gc none|observe|trim] [--release [--release-lock dir] [--android-lock dir]]   Paired mount comparison (View against the candidate renderer), raw samples to perf-[release-]<platform>.jsonl
  acceptance [--platform ios|android] [--android-lock dir]   Run a sabotaged renderer and require the report to fail
Logs and report go to --out (default runs/latest).`)
}
