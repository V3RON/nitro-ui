import { resolve } from 'node:path'
import { packageRoot } from './helpers'

/** `dist/` is what Node loads for `nitro-strict-dom/vite` (a Vite config runs in Node). Rebuilt so a test never runs against a stale one. */
export async function rebuildDist(): Promise<void> {
  const built = Bun.spawnSync(['bun', resolve(packageRoot, 'scripts/build.ts')], { cwd: packageRoot })
  if (built.exitCode !== 0) throw new Error(`building dist failed: ${built.stderr.toString()}`)
}
