import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { directoryExists } from './files'

export type EnginePatchResult = { applied: string[]; alreadyApplied: string[] }

async function git(directory: string, args: string[]): Promise<{ ok: boolean; output: string }> {
  const child = Bun.spawn(['git', 'apply', ...args], { cwd: directory, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { ok: code === 0, output: `${stdout}${stderr}`.trim() }
}

/**
 * Applies the patch files in `<provider>/patches` to the engine sources in `<provider>/lynx`.
 *
 * NitroUI vendors Lynx Starlight as a submodule and must not fork it, so the fixes it carries live as patch files in this
 * repository and are applied to the checked out sources before a native build. A patch that is already applied (the sources
 * come from a published package that was patched at release time, or an earlier run) is skipped. A patch that applies in
 * neither direction means the engine moved under it: this throws instead of building an engine without the fix.
 */
export async function applyEnginePatches(provider: string): Promise<EnginePatchResult> {
  const result: EnginePatchResult = { applied: [], alreadyApplied: [] }
  const patches = resolve(provider, 'patches')
  const engine = resolve(provider, 'lynx')
  if (!(await directoryExists(patches)) || !(await directoryExists(engine))) return result
  const files = (await readdir(patches)).filter((name) => name.endsWith('.patch')).sort()
  for (const name of files) {
    const path = join(patches, name)
    const reverse = await git(engine, ['--check', '--reverse', path])
    if (reverse.ok) {
      result.alreadyApplied.push(name)
      continue
    }
    const forward = await git(engine, ['--check', path])
    if (!forward.ok) {
      throw new Error(
        `The engine patch ${name} neither applies to nor is already part of ${engine}. The Starlight sources probably changed under it: rebase the patch.\n${forward.output}`,
      )
    }
    const applied = await git(engine, [path])
    if (!applied.ok) throw new Error(`Applying the engine patch ${name} to ${engine} failed:\n${applied.output}`)
    result.applied.push(name)
  }
  return result
}
