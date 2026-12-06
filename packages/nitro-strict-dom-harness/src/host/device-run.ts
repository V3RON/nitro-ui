import { mkdirSync, writeFileSync, createWriteStream } from 'node:fs'
import { resolve } from 'node:path'
import type { Platform } from '../fixture'
import { fixtureSetNames, type FixtureSetName } from '../fixtures'
import { devicePixelRatio } from './device-info'
import { repoRoot } from './paths'

export type DeviceRunOptions = {
  platform: Platform
  /** iOS simulator UDID or adb serial. */
  device: string
  sets: FixtureSetName[]
  skipBuild: boolean
  /** Where the log goes: `<outDir>/<platform>.log`. */
  outDir: string
  /** Milliseconds per test passed to `nitro-ui test --test-timeout`. */
  testTimeout?: number
  /** Extra test file patterns, for example the sabotage file. Replaces the sets' patterns when given. */
  patterns?: string[]
  /** Log file name without extension. Defaults to `<platform>.<renderer>` (or the platform alone without a renderer). */
  logName?: string
  /** Runs only the tests of this renderer: `nitro-ui test -t '\[<name>\]'`. The describe blocks of the parity files are tagged with it. */
  renderer?: string
  verbose?: boolean
}

export const patternOf = (set: FixtureSetName) => `dom.parity.${set}`

/** Runs the parity harness files on a device through `nitro-ui test` and writes the full log. Returns the log path and the exit code. */
export async function runDevice(options: DeviceRunOptions): Promise<{ logPath: string; exitCode: number }> {
  mkdirSync(options.outDir, { recursive: true })
  const logPath = resolve(options.outDir, `${options.logName ?? (options.renderer === undefined ? options.platform : `${options.platform}.${options.renderer}`)}.log`)
  const patterns = options.patterns ?? options.sets.map(patternOf)
  const pixelRatio = devicePixelRatio(options.platform, options.device)
  const args = ['run', 'nitro-ui', 'test', '--platform', options.platform, '--device', options.device, '--test-timeout', String(options.testTimeout ?? 20000)]
  if (options.skipBuild) args.push('--skip-build')
  if (options.renderer !== undefined) args.push('--test-name-pattern', `\\[${options.renderer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`)
  args.push(...patterns)
  const log = createWriteStream(logPath)
  log.write(`$ bun ${args.join(' ')}\n`)
  log.write(`# pixel ratio ${pixelRatio.ratio} (${pixelRatio.source}), device ${options.device}\n`)
  const child = Bun.spawn(['bun', ...args], { cwd: resolve(repoRoot, 'apps/example'), stdout: 'pipe', stderr: 'pipe', env: process.env })
  const progress = /Test Files|Tests\s|Time\s|error:|Launching|Bundling|FAIL/
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder()
    let pending = ''
    const emit = (line: string) => {
      // Every PARITY line gets the device's pixel ratio, which the app cannot report itself.
      const at = line.indexOf('PARITY {')
      let written = line
      if (at >= 0) {
        try {
          const parsed = JSON.parse(line.slice(at + 'PARITY '.length)) as Record<string, unknown>
          written = `${line.slice(0, at)}PARITY ${JSON.stringify({ ...parsed, pixelRatio: pixelRatio.ratio })}`
        } catch {
          // Left as it is; the report rejects the line.
        }
      }
      log.write(`${written}\n`)
      if (options.verbose === true || (progress.test(line) && !line.includes('PARITY {'))) console.log(`[${options.platform}] ${line.trim()}`)
    }
    for await (const chunk of stream) {
      pending += decoder.decode(chunk, { stream: true })
      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) emit(line)
    }
    if (pending !== '') emit(pending)
  }
  await Promise.all([pump(child.stdout), pump(child.stderr)])
  const exitCode = await child.exited
  log.write(`exit ${exitCode}\n`)
  await new Promise<void>((done) => log.end(done))
  return { logPath: logPath, exitCode: exitCode }
}

export function parseSets(value: string | undefined): FixtureSetName[] {
  if (value === undefined || value === 'all') return [...fixtureSetNames]
  const names = value.split(',') as FixtureSetName[]
  for (const name of names) if (!fixtureSetNames.includes(name)) throw new Error(`Unknown fixture set ${name}. Sets: ${fixtureSetNames.join(', ')}`)
  return names
}

export function writeJson(path: string, value: unknown) {
  mkdirSync(resolve(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}
