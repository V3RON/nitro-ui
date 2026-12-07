import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

export const packageRoot = resolve(import.meta.dir, '../..')
const scripts = resolve(import.meta.dir, 'scripts')

/** The vite.config.ts of acceptance 1 of spec 06: three lines. */
export const THREE_LINE_CONFIG = "import react from '@vitejs/plugin-react'\nimport dom from 'nitro-strict-dom/vite'\n\nexport default { plugins: [dom(), react()] }\n"

export interface WebSample {
  readonly root: string
  write(path: string, content: string): Promise<void>
  dispose(): Promise<void>
}

/**
 * A scratch Vite project inside the package, so React, Vite and the plugin resolve from the
 * package's own `node_modules`, with `node_modules/nitro-strict-dom` linked back to the package
 * (a workspace link, which is how an app in this repository sees it). Disposed by the test.
 */
export async function createWebSample(files: Record<string, string>): Promise<WebSample> {
  const root = await mkdtemp(join(packageRoot, '.web-sample-'))
  await mkdir(join(root, 'node_modules'), { recursive: true })
  await symlink(packageRoot, join(root, 'node_modules', 'nitro-strict-dom'), 'dir')
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'web-sample', private: true, type: 'module' }))
  const sample: WebSample = {
    root: root,
    write: async (path, content) => {
      await mkdir(dirname(join(root, path)), { recursive: true })
      await writeFile(join(root, path), content)
    },
    dispose: () => rm(root, { recursive: true, force: true }),
  }
  const all: Record<string, string> = { 'vite.config.ts': THREE_LINE_CONFIG, ...files }
  for (const [path, content] of Object.entries(all)) await sample.write(path, content)
  return sample
}

export interface NodeRun<T> {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  /** The last line of stdout that is JSON, parsed. */
  readonly result: T | undefined
}

/** Runs `test/web/scripts/<script>` in Node (not Bun), the runtime a Vite config is loaded by. A browser that does not start in 40 s is tried once more. */
export async function runNode<T = unknown>(script: string, args: readonly string[], env: Record<string, string> = {}): Promise<NodeRun<T>> {
  const first = await runNodeOnce<T>(script, args, env)
  if (first.result === undefined && /browserType\.launch/.test(first.stderr)) return runNodeOnce<T>(script, args, env)
  return first
}

async function runNodeOnce<T>(script: string, args: readonly string[], env: Record<string, string>): Promise<NodeRun<T>> {
  // `bun test` sets NODE_ENV=test, which would make Vite build React in development mode.
  const { NODE_ENV: _ignored, ...inherited } = process.env
  const child = Bun.spawn(['node', join(scripts, script), ...args], {
    cwd: packageRoot,
    env: { ...inherited, ...env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  // A script that hangs must not hold the test run: kill it.
  const killer = setTimeout(() => child.kill('SIGKILL'), 100_000)
  const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  const exitCode = await child.exited
  clearTimeout(killer)
  const lines = stdout.trim().split('\n')
  let result: T | undefined
  for (let index = lines.length - 1; index >= 0; index--) {
    try {
      result = JSON.parse(lines[index] as string) as T
      break
    } catch {
      continue
    }
  }
  return { exitCode: exitCode, stdout: stdout, stderr: stderr, result: result }
}

export type Step =
  | { op: 'goto'; path?: string }
  | { op: 'viewport'; width: number; height?: number }
  | { op: 'scheme'; value: 'light' | 'dark' }
  | { op: 'hover' | 'mousedown' | 'click' | 'focus'; selector: string }
  | { op: 'unhover' | 'mouseup' }
  | { op: 'press'; key: string }
  | { op: 'type'; selector: string; text: string }
  | { op: 'wait'; ms: number }
  | { op: 'computed'; selector: string; props: readonly string[]; as: string }
  | { op: 'eval'; expr: string; as: string }
  | { op: 'count'; selector: string; as: string }

export interface DriveResult {
  readonly results: Record<string, any>
  readonly messages: readonly { type: string; text: string }[]
  /** Console messages of type error or warning, page errors and failed or erroring requests: what a clean page does not have. */
  readonly problems: readonly string[]
}

/** Serves the sample (`build`: production build behind `vite preview`, `dev`: the dev server) and drives it in a browser. */
export async function drive(sample: WebSample, mode: 'build' | 'dev', browser: 'chromium' | 'webkit', steps: readonly Step[]): Promise<DriveResult> {
  await sample.write('.steps.json', JSON.stringify(steps))
  const run = await runNode<{ results: Record<string, any>; messages: { type: string; text: string }[] }>('drive.mjs', [sample.root, mode, browser, join(sample.root, '.steps.json')])
  if (run.result === undefined) throw new Error(`drive.mjs printed no result (exit ${run.exitCode}):\n${run.stdout}\n${run.stderr}`)
  const problems = run.result.messages
    .filter((message) => ['error', 'warning', 'pageerror', 'requestfailed', 'http', 'driver-error'].includes(message.type))
    // The favicon is requested by every page.
    .filter((message) => !message.text.includes('favicon'))
    .map((message) => `${message.type}: ${message.text}`)
  return { results: run.result.results, messages: run.result.messages, problems: problems }
}
