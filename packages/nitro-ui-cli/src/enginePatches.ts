import { mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { directoryExists } from './files'

export type EnginePatchResult = {
  /** The patch files of the provider, in the order they apply. */
  patches: string[]
  /** Engine files that were written, relative to the engine directory. Empty when the sources were already right. */
  changed: string[]
  /** Where engine changes that no patch explains were saved before they were removed. */
  backup?: string
}

const starlight = 'nitro-ui-layout-starlight'
const manifestSchema = z.object({ name: z.string().optional(), files: z.array(z.string()).optional() })

type Output = { ok: boolean; stdout: string; stderr: string }

async function git(directory: string, args: string[], environment: Record<string, string> = {}): Promise<Output> {
  const env: Record<string, string | undefined> = { ...process.env, ...environment }
  // A published package sits in an app's node_modules, usually inside the app's own repository. From there `git apply`
  // reads the paths of a patch relative to the repository root, skips them all and exits successfully. The ceiling keeps
  // git from finding any repository above the engine directory.
  env.GIT_CEILING_DIRECTORIES = resolve(directory, '..')
  delete env.GIT_DIR
  delete env.GIT_WORK_TREE
  if (environment.GIT_INDEX_FILE === undefined) delete env.GIT_INDEX_FILE
  const child = Bun.spawn(['git', ...args], { cwd: directory, env: env, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { ok: code === 0, stdout: stdout, stderr: stderr.trim() }
}

async function checkedGit(directory: string, args: string[], environment?: Record<string, string>): Promise<string> {
  const result = await git(directory, args, environment)
  if (!result.ok) throw new Error(`git ${args.join(' ')} failed in ${directory}:\n${result.stderr}`)
  return result.stdout
}

/** The patch files of a provider. Throws when its package.json and its patches directory disagree. */
async function providerPatches(provider: string): Promise<{ name: string | undefined; patches: string[] }> {
  const directory = join(provider, 'patches')
  const found = (await directoryExists(directory)) ? (await readdir(directory)).filter((name) => name.endsWith('.patch')).sort() : []
  const manifestFile = Bun.file(join(provider, 'package.json'))
  if (!(await manifestFile.exists())) return { name: undefined, patches: found }
  const manifest = manifestSchema.parse(await manifestFile.json())
  const listed = (manifest.files ?? [])
    .filter((file) => file.startsWith('patches/') && file.endsWith('.patch'))
    .map((file) => file.slice('patches/'.length))
  const missing = listed.filter((name) => !found.includes(name))
  if (missing.length > 0) {
    throw new Error(
      `Engine patches are missing from ${directory}: ${missing.join(', ')}. The layout engine would be built without these fixes. Reinstall ${manifest.name ?? 'the layout provider'}.`,
    )
  }
  // The `files` list is what gets published, so a patch outside it would be applied here and lost in the package.
  const unlisted = found.filter((name) => !listed.includes(name))
  if (unlisted.length > 0 && manifest.files !== undefined) {
    throw new Error(`Add these engine patches to the "files" list of ${join(provider, 'package.json')}: ${unlisted.map((name) => `patches/${name}`).join(', ')}.`)
  }
  return { name: manifest.name, patches: found }
}

/**
 * Makes the engine sources in `<provider>/lynx` carry exactly the patch files in `<provider>/patches`.
 *
 * NitroUI vendors Lynx Starlight as a submodule and must not fork it, so the fixes it carries live as patch files in this
 * repository and are applied before a native build.
 *
 * In a checkout of this repository the engine is a git submodule, and its sources become the pinned commit plus the patch
 * set: a removed or edited patch leaves nothing behind. Engine edits that no patch explains are saved to a file and removed.
 *
 * A published package has no git history. The release applies the patches before packing, so they are normally already
 * there, and the missing ones are applied. In both cases a patch that does not apply throws instead of building an engine
 * without the fix.
 */
export async function applyEnginePatches(provider: string): Promise<EnginePatchResult> {
  const engine = resolve(provider, 'lynx')
  const { name, patches } = await providerPatches(resolve(provider))
  const none: EnginePatchResult = { patches: patches, changed: [] }
  const carriesPatches = patches.length > 0 || name === starlight || (await directoryExists(join(provider, 'patches')))
  if (!carriesPatches) return none
  if (!(await directoryExists(engine))) {
    if (patches.length === 0) return none
    throw new Error(`${provider} has engine patches but no engine sources in ${engine}. Initialize the submodule or reinstall the package.`)
  }
  const paths = patches.map((patch) => resolve(provider, 'patches', patch))
  // A submodule has a `.git` file, a plain clone a `.git` directory. `git rev-parse` would also accept neither.
  const checkout = (await Bun.file(join(engine, '.git')).exists()) || (await directoryExists(join(engine, '.git')))
  const changed = checkout ? await matchPinnedPlusPatches(engine, patches, paths) : await applyMissing(engine, patches, paths)
  return { patches: patches, ...changed }
}

type Changes = Pick<EnginePatchResult, 'changed' | 'backup'>

/** Writes the files in which the engine checkout differs from its pinned commit plus the patches. */
async function matchPinnedPlusPatches(engine: string, patches: string[], paths: string[]): Promise<Changes> {
  const temporary = await mkdtemp(join(tmpdir(), 'engine-index-'))
  let expected: string
  try {
    // The expected tree is built in a private index, so the checkout and its index stay untouched.
    const index = { GIT_INDEX_FILE: join(temporary, 'index') }
    await checkedGit(engine, ['read-tree', 'HEAD'], index)
    for (const [position, path] of paths.entries()) {
      const applied = await git(engine, ['apply', '--cached', path], index)
      if (!applied.ok) {
        throw new Error(
          `The engine patch ${patches[position]} does not apply to the pinned engine in ${engine}. The Starlight sources probably changed under it: rebase the patch.\n${applied.stderr}`,
        )
      }
    }
    expected = (await checkedGit(engine, ['write-tree'], index)).trim()
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
  const lines = (output: string): string[] => output.split('\n').filter((line) => line !== '')
  const modified = lines(await checkedGit(engine, ['diff', '--no-renames', '--name-only', 'HEAD']))
  const patched = lines(await checkedGit(engine, ['diff', '--no-renames', '--name-only', 'HEAD', expected]))
  const blob = async (tree: string, file: string): Promise<string | undefined> => {
    const result = await git(engine, ['rev-parse', '--verify', '--quiet', `${tree}:${file}`])
    return result.ok ? result.stdout.trim() : undefined
  }
  const changed: string[] = []
  const unexplained: string[] = []
  for (const file of [...new Set([...modified, ...patched])].sort()) {
    const present = await Bun.file(join(engine, file)).exists()
    const actual = present ? (await checkedGit(engine, ['hash-object', '--path', file, file])).trim() : undefined
    if (actual === (await blob(expected, file))) continue
    changed.push(file)
    if (actual !== (await blob('HEAD', file))) unexplained.push(file)
  }
  if (changed.length === 0) return { changed: changed }
  let backup: string | undefined
  if (unexplained.length > 0) {
    const gitDirectory = (await checkedGit(engine, ['rev-parse', '--absolute-git-dir'])).trim()
    backup = join(gitDirectory, `nitro-engine-discarded-${Date.now()}.patch`)
    await Bun.write(backup, await checkedGit(engine, ['diff', 'HEAD', '--', ...unexplained]))
    console.warn(
      `Engine sources differed from the pinned commit plus the patch files in: ${unexplained.join(', ')}. They are reset now; the previous difference from the pinned commit is saved in ${backup}. Engine changes belong in patch files.`,
    )
  }
  for (const file of changed) {
    if ((await blob(expected, file)) === undefined) await rm(join(engine, file), { force: true })
    else await checkedGit(engine, ['restore', `--source=${expected}`, '--worktree', '--', file])
  }
  return backup === undefined ? { changed: changed } : { changed: changed, backup: backup }
}

/** Applies the patches that are not yet part of an engine without git history (a published package). */
async function applyMissing(engine: string, patches: string[], paths: string[]): Promise<Changes> {
  const root = await realpath(engine)
  const touched = async (path: string): Promise<string[]> => {
    const output = await checkedGit(root, ['apply', '--numstat', path])
    return output.split('\n').flatMap((line) => line.split('\t')[2] ?? [])
  }
  // `--verbose` names skipped files, so a git that ignores a patch cannot pass for one that applied it.
  const apply = async (directory: string, args: string[]): Promise<Output> => {
    const result = await git(directory, ['apply', '--verbose', ...args])
    return result.stderr.includes('Skipped patch') ? { ...result, ok: false } : result
  }
  const files = new Set((await Promise.all(paths.map(touched))).flat())
  /** Whether the sources hold the first `count` patches: they reverse, newest first, on a copy of the touched files. */
  const holds = async (count: number): Promise<boolean> => {
    const copy = await realpath(await mkdtemp(join(tmpdir(), 'engine-probe-')))
    try {
      for (const file of files) {
        const source = Bun.file(join(root, file))
        if (await source.exists()) await Bun.write(join(copy, file), await source.text())
      }
      for (const path of paths.slice(0, count).reverse()) {
        if (!(await apply(copy, ['--reverse', path])).ok) return false
      }
      return true
    } finally {
      await rm(copy, { recursive: true, force: true })
    }
  }
  let present = paths.length
  while (present > 0 && !(await holds(present))) present -= 1
  const changed = new Set<string>()
  for (const [position, path] of paths.entries()) {
    if (position < present) continue
    const applied = await apply(root, [path])
    if (!applied.ok) {
      throw new Error(
        `The engine patch ${patches[position]} neither applies to nor is already part of ${engine}. Reinstall the layout provider.\n${applied.stderr}`,
      )
    }
    for (const file of await touched(path)) changed.add(file)
  }
  return { changed: [...changed].sort() }
}
