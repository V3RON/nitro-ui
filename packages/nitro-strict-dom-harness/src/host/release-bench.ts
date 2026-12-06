import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { resolve } from 'node:path'
import type { Platform } from '../fixture'
import { perfTags } from '../timing/tags'
import { repoRoot } from './paths'
import { collectPerfLines } from './perf-run'

const app = resolve(repoRoot, 'apps/example')
const entry = resolve(app, 'src/index.tsx')
const adbPath = () => resolve(process.env.ANDROID_HOME ?? `${process.env.HOME}/Library/Android/sdk`, 'platform-tools/adb')

async function sh(command: string[], options: { cwd?: string; env?: Record<string, string> } = {}): Promise<{ code: number; out: string }> {
  const child = Bun.spawn(command, { cwd: options.cwd ?? app, env: { ...process.env, ...options.env }, stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { code: code, out: out + err }
}

async function withDirLock<T>(dir: string | undefined, owner: string, run: () => Promise<T>): Promise<T> {
  if (dir === undefined) return run()
  for (let waited = 0; ; waited++) {
    try {
      mkdirSync(dir)
      break
    } catch {
      if (waited === 0) console.log(`Waiting for the lock ${dir}`)
      await new Promise((done) => setTimeout(done, 20000))
    }
  }
  writeFileSync(resolve(dir, 'owner'), `${owner}\n`)
  try {
    return await run()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export type ReleaseBenchOptions = {
  platform: Platform
  device: string
  outDir: string
  /** Directory used as the machine-wide Release build lock (`mkdir` is the lock). */
  releaseLock?: string
  /** Directory used as the emulator lock, held only while the device is used. */
  emulatorLock?: string
  owner: string
  /** Reuse the installed Release app instead of building one. */
  skipBuild: boolean
  timeoutSeconds: number
  /** Leaf counts to run, one comparison each (default 1000). More than one is the scaling check: time should grow with the count. */
  counts?: number[]
  /** `mount` (View against the candidate renderer, the default), `layout` (NLSetWebSizing off against on, spec 07 finding 20; CLI `--scenario layout`) or `runtime` (the pairs of spec 04: mount variants, re-render, state bits). */
  suite?: 'mount' | 'layout' | 'runtime'
}

/** Builds the Release app with the benchmark entry staged, installs it on the device. The entry is restored afterwards, also on failure. */
async function buildAndInstall(options: ReleaseBenchOptions): Promise<void> {
  const backup = resolve(repoRoot, '.build/index.tsx.nsd-perf-backup')
  mkdirSync(resolve(repoRoot, '.build'), { recursive: true })
  if (!existsSync(backup)) copyFileSync(entry, backup)
  writeFileSync(entry, "import 'nitro-strict-dom-harness/perf/bench-entry'\n")
  // The leaf counts are baked into the bundle: stage the config like the entry, and restore it afterwards.
  const configPath = resolve(repoRoot, 'packages/nitro-strict-dom-harness/src/perf/benchConfig.ts')
  const configBackup = readFileSync(configPath, 'utf8')
  if (options.counts !== undefined || options.suite !== undefined) {
    writeFileSync(configPath, `export const benchConfig: { suite: 'mount' | 'layout' | 'runtime'; counts: number[]; rounds: number; warmup: number } = { suite: ${JSON.stringify(options.suite ?? 'mount')}, counts: ${JSON.stringify(options.counts ?? [1000])}, rounds: 30, warmup: 3 }\n`)
  }
  try {
    if (options.platform === 'ios') {
      writeFileSync(resolve(repoRoot, '.build/simulator.xcconfig'), 'ARCHS = arm64\n')
      const built = await sh(['bun', 'run', 'nitro-ui', 'ios', '--release', '--build-only'], { env: { XCODE_XCCONFIG_FILE: resolve(repoRoot, '.build/simulator.xcconfig') } })
      if (built.code !== 0) throw new Error(`Release build failed:\n${built.out.slice(-3000)}`)
      const product = resolve(app, '.nitro/build/Build/Products/Release-iphonesimulator/NitroUI Example.app')
      if (!existsSync(resolve(product, 'main.hbc'))) throw new Error(`No main.hbc in ${product}: not a Release build`)
      const installed = await sh(['xcrun', 'simctl', 'install', options.device, product])
      if (installed.code !== 0) throw new Error(`Install failed:\n${installed.out}`)
    } else {
      const built = await sh(['bun', 'run', 'nitro-ui', 'android', '--release', '--build-only', '--abi', 'arm64-v8a'])
      if (built.code !== 0) throw new Error(`Release build failed:\n${built.out.slice(-3000)}`)
      const listing = JSON.parse(readFileSync(resolve(app, '.nitro/android/apks/release.json'), 'utf8')) as { elements: { outputFile: string }[] }
      let apk = listing.elements[0]!.outputFile
      if (!apk.startsWith('/')) apk = resolve(app, '.nitro/android/apks', apk)
      // The emulator is shared: an install while another milestone's run is on it kills that run (the lock of RULES.md).
      const installed = await withDirLock(options.emulatorLock, options.owner, () => sh([adbPath(), '-s', options.device, 'install', '-r', apk]))
      if (installed.code !== 0) throw new Error(`Install failed:\n${installed.out}`)
    }
  } finally {
    copyFileSync(backup, entry)
    rmSync(backup, { force: true })
    writeFileSync(configPath, configBackup)
  }
}

async function runOnDevice(options: ReleaseBenchOptions, logPath: string): Promise<void> {
  const deadline = Date.now() + options.timeoutSeconds * 1000
  const log = (text: string) => appendFileSync(logPath, text)
  let finished = false
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder()
    for await (const chunk of stream) {
      const text = decoder.decode(chunk, { stream: true })
      log(text)
      if (text.includes(`${perfTags.done} `)) finished = true
    }
  }
  let reader: Bun.Subprocess<'ignore', 'pipe', 'pipe'>
  if (options.platform === 'ios') {
    const bundle = 'com.margelo.NitroUI-Example'
    await sh(['xcrun', 'simctl', 'terminate', options.device, bundle])
    reader = Bun.spawn(['xcrun', 'simctl', 'spawn', options.device, 'log', 'stream', '--level', 'info', '--style', 'compact', '--predicate', 'eventMessage CONTAINS "NSD_PERF"'], { stdout: 'pipe', stderr: 'pipe' })
    void pump(reader.stdout)
    await new Promise((done) => setTimeout(done, 2000))
    await sh(['xcrun', 'simctl', 'launch', options.device, bundle])
  } else {
    const adb = adbPath()
    const pkg = 'com.margelo.nitroui.example'
    await sh([adb, '-s', options.device, 'shell', 'am', 'force-stop', pkg])
    await sh([adb, '-s', options.device, 'logcat', '-c'])
    reader = Bun.spawn([adb, '-s', options.device, 'logcat', '-v', 'brief'], { stdout: 'pipe', stderr: 'pipe' })
    void pump(reader.stdout)
    await new Promise((done) => setTimeout(done, 2000))
    await sh([adb, '-s', options.device, 'shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1'])
  }
  try {
    while (!finished && Date.now() < deadline) await new Promise((done) => setTimeout(done, 2000))
  } finally {
    reader.kill()
    if (options.platform === 'ios') await sh(['xcrun', 'simctl', 'terminate', options.device, 'com.margelo.NitroUI-Example'])
    else await sh([adbPath(), '-s', options.device, 'shell', 'am', 'force-stop', 'com.margelo.nitroui.example'])
  }
  if (!finished) throw new Error(`The benchmark did not finish within ${options.timeoutSeconds} s. See ${logPath}`)
}

/**
 * The paired mount comparison in a Release app on a simulator or emulator. Writes `perf-release-<platform>.log` (raw device log)
 * and `perf-release-<platform>.jsonl` (host record with load before and after, then every header, result and raw line).
 */
export async function runReleaseBench(options: ReleaseBenchOptions): Promise<string> {
  mkdirSync(options.outDir, { recursive: true })
  const logPath = resolve(options.outDir, `perf-release-${options.platform}.log`)
  writeFileSync(logPath, '')
  const loadBefore = loadavg()[0]!
  const started = new Date().toISOString()
  if (!options.skipBuild) await withDirLock(options.releaseLock, options.owner, () => buildAndInstall(options))
  const loadAfterBuild = loadavg()[0]!
  const device = () => runOnDevice(options, logPath)
  await (options.platform === 'android' ? withDirLock(options.emulatorLock, options.owner, device) : device())
  const loadAfter = loadavg()[0]!
  const records = collectPerfLines(readFileSync(logPath, 'utf8'))
  const host = { tag: 'NSD_PERF_HOST', value: { started: started, finished: new Date().toISOString(), loadBefore: loadBefore, loadAfterBuild: loadAfterBuild, loadAfter: loadAfter, device: options.device } }
  const jsonl = resolve(options.outDir, `perf-release-${options.platform}.jsonl`)
  writeFileSync(jsonl, `${[host, ...records].map((record) => JSON.stringify(record)).join('\n')}\n`)
  const lines: string[] = []
  for (const record of records) {
    const value = record.value as Record<string, unknown>
    if (record.tag === perfTags.header) lines.push(`Header: ${JSON.stringify(value)}`)
    if (record.tag === perfTags.result) lines.push(`${String(value.label)}: ${String(value.aMedianMs)} ms vs ${String(value.bMedianMs)} ms, difference ${String(value.differencePercent)}% (IQR ${String(value.differenceIqrMs)} ms)${value.control === true ? ' [control]' : ''}${Array.isArray(value.warnings) && value.warnings.length > 0 ? `\n  WARNING: ${(value.warnings as string[]).join('\n  WARNING: ')}` : ''}`)
    if (record.tag === perfTags.done && 'error' in value) lines.push(`ERROR: ${String(value.error)}`)
  }
  lines.push(`Host load (1 min) before ${loadBefore.toFixed(1)}, after build ${loadAfterBuild.toFixed(1)}, after run ${loadAfter.toFixed(1)}. Raw samples: ${jsonl}`)
  return lines.join('\n')
}
