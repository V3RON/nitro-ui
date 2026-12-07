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

/** Runs `test/web/scripts/<script>` in Node (not Bun), the runtime a Vite config is loaded by. */
export async function runNode<T = unknown>(script: string, args: readonly string[], env: Record<string, string> = {}): Promise<NodeRun<T>> {
  const child = Bun.spawn(['node', join(scripts, script), ...args], {
    cwd: packageRoot,
    env: { ...process.env, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  const exitCode = await child.exited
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
