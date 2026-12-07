// Whether a run still speaks for the code in front of us. `report` refuses a web run, and `support` a report, made from other code.
import { repoRoot } from './paths'

export type TreeState = {
  /** `HEAD`, the full hash. */
  commit: string
  /**
   * `git status --porcelain` lines: changed, staged and untracked files, without the two files `support` itself writes, and without
   * edits inside a submodule (the engine patches are applied to the `lynx` submodule on install). A submodule at another commit counts.
   */
  uncommitted: string[]
}

/** The files `support` writes. They are results of a run, not inputs, so they do not make it stale. */
const supportOutputs = ['packages/nitro-strict-dom/support.json', 'packages/nitro-strict-dom-harness/support.written.json']

function git(root: string, args: string[]): string {
  const result = Bun.spawnSync(['git', ...args], { cwd: root })
  if (result.exitCode !== 0) throw new Error(`git ${args.join(' ')} failed in ${root}: ${result.stderr.toString().trim()}`)
  return result.stdout.toString()
}

export function treeState(root: string = repoRoot): TreeState {
  const status = git(root, ['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=dirty', '--', '.', ...supportOutputs.map((path) => `:(exclude)${path}`)])
  return { commit: git(root, ['rev-parse', 'HEAD']).trim(), uncommitted: status.split('\n').filter(Boolean) }
}

/** What a run records about the code it was made from. Absent in files of an older harness, which therefore count as stale. */
export type RunSource = { commit?: string; uncommitted?: number }

const short = (commit: string) => commit.slice(0, 8)

/** Why `source` does not speak for `tree`. Empty when it does. `what` names the run, `again` the command that remakes it. */
export function staleReasons(what: string, source: RunSource, tree: TreeState, again: string): string[] {
  const reasons: string[] = []
  if (source.commit !== tree.commit) reasons.push(`${what} is stale: made at commit ${source.commit === undefined ? '(not recorded)' : short(source.commit)}, HEAD is ${short(tree.commit)} (rerun ${again})`)
  if (source.uncommitted !== 0) reasons.push(`${what} was made with ${source.uncommitted ?? 'an unknown number of'} uncommitted files (commit, then rerun ${again})`)
  if (tree.uncommitted.length > 0) reasons.push(`${what} cannot be trusted: the tree has ${tree.uncommitted.length} uncommitted files, for example "${tree.uncommitted[0]!.trim()}" (commit, then rerun ${again})`)
  return reasons
}

/** The web part of `report`: a missing or stale `web.json` fails it. `--no-web` is how a run says it has no web column. */
export function webRunReasons(web: { meta: RunSource } | undefined, tree: TreeState, path: string): string[] {
  if (web === undefined) return [`web: ${path} is missing (run \`parity web\` with the same --out, or pass --no-web to judge the devices alone)`]
  return staleReasons(`web: ${path}`, web.meta, tree, '`parity web`')
}
