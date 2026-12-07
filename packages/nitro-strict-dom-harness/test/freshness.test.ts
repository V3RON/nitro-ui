/**
 * `report` takes the web column only from a web run of the code at hand, and `support` merges only a report of it.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { staleReasons, treeState, webRunReasons, type TreeState } from '../src/host/freshness'
import { packageRoot } from '../src/host/paths'

const scratch: string[] = []
const temporary = () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'nsd-freshness-'))
  scratch.push(directory)
  return directory
}
afterAll(() => {
  for (const directory of scratch) rmSync(directory, { recursive: true, force: true })
})

const git = (cwd: string, ...args: string[]) => {
  const result = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: cwd })
  if (result.exitCode !== 0) throw new Error(result.stderr.toString())
}
const put = (root: string, path: string, text: string) => {
  mkdirSync(dirname(resolve(root, path)), { recursive: true })
  writeFileSync(resolve(root, path), text)
}

describe('the tree state', () => {
  test('is HEAD plus changed and untracked files, without the two files `support` writes', () => {
    const root = temporary()
    git(root, 'init', '-q')
    put(root, 'packages/nitro-strict-dom/support.json', '1')
    put(root, 'packages/nitro-strict-dom-harness/support.written.json', '1')
    put(root, 'packages/source.ts', '1')
    git(root, 'add', '-A')
    git(root, 'commit', '-qm', 'one')
    expect(treeState(root).commit).toMatch(/^[0-9a-f]{40}$/)
    expect(treeState(root).uncommitted).toEqual([])
    put(root, 'packages/nitro-strict-dom/support.json', '2')
    put(root, 'packages/nitro-strict-dom-harness/support.written.json', '2')
    expect(treeState(root).uncommitted).toEqual([])
    put(root, 'packages/source.ts', '2')
    put(root, 'packages/new/untracked.ts', '1')
    expect(treeState(root).uncommitted).toEqual([' M packages/source.ts', '?? packages/new/untracked.ts'])
  })
})

describe('the tree state and submodules', () => {
  test('an edit inside a submodule does not count (patches applied on install); a submodule at another commit does', () => {
    const engine = temporary()
    git(engine, 'init', '-q')
    put(engine, 'layout.cc', '1')
    git(engine, 'add', '-A')
    git(engine, 'commit', '-qm', 'engine')
    const root = temporary()
    git(root, 'init', '-q')
    git(root, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', engine, 'engine')
    git(root, 'commit', '-qm', 'one')
    put(root, 'engine/layout.cc', 'patched')
    expect(treeState(root).uncommitted).toEqual([])
    git(resolve(root, 'engine'), 'commit', '-qam', 'moved')
    expect(treeState(root).uncommitted).toEqual([' M engine'])
  })
})

describe('a stale web run', () => {
  const head = 'a'.repeat(40)
  const clean: TreeState = { commit: head, uncommitted: [] }
  const reasons = (meta: { commit?: string; uncommitted?: number }, tree = clean) => webRunReasons({ meta: meta }, tree, 'web.json')

  test('a web run of this commit and a clean tree has nothing against it', () => {
    expect(reasons({ commit: head, uncommitted: 0 })).toEqual([])
  })

  test('a missing web.json, another commit, a dirty run, a dirty tree and an unrecorded source are each refused', () => {
    expect(webRunReasons(undefined, clean, 'web.json')).toEqual([expect.stringContaining('web.json is missing')])
    expect(reasons({ commit: 'b'.repeat(40), uncommitted: 0 })).toEqual([expect.stringContaining('made at commit bbbbbbbb, HEAD is aaaaaaaa')])
    expect(reasons({ commit: head, uncommitted: 2 })).toEqual([expect.stringContaining('made with 2 uncommitted files')])
    expect(reasons({ commit: head, uncommitted: 0 }, { commit: head, uncommitted: [' M packages/a.ts'] })).toEqual([expect.stringContaining('the tree has 1 uncommitted files')])
    expect(reasons({})).toHaveLength(2)
  })

  test('a report of another commit is stale too', () => {
    expect(staleReasons('The report', { commit: 'b'.repeat(40), uncommitted: 0 }, clean, '`report`')).toEqual([expect.stringContaining('The report is stale')])
  })
})

describe('the commands', () => {
  const cli = (...args: string[]) => {
    const result = Bun.spawnSync([process.execPath, 'src/host/cli.ts', ...args], { cwd: packageRoot })
    return { code: result.exitCode, text: `${result.stdout.toString()}${result.stderr.toString()}` }
  }

  test('`report` fails without web.json, and with a web.json of another commit; `--no-web` does not ask for one', () => {
    const out = temporary()
    const missing = cli('report', '--platforms', 'web', '--out', out)
    expect(missing.code).toBe(1)
    expect(missing.text).toContain('web.json is missing')
    const stale = { meta: { generatedAt: 'then', dprs: [3], chromium: 'c', webkit: 'w', fixtureCount: 0, commit: 'b'.repeat(40), uncommitted: 0 }, renderer: 'nitro-strict-dom-web', fixtures: {} }
    writeFileSync(resolve(out, 'web.json'), JSON.stringify(stale))
    const old = cli('report', '--platforms', 'web', '--out', out)
    expect(old.code).toBe(1)
    expect(old.text).toContain('is stale: made at commit bbbbbbbb')
    expect(cli('report', '--platforms', 'web', '--no-web', '--out', out).text).not.toContain('web.json is missing')
  }, 60_000)

  test('`support` refuses a report made at another commit and writes nothing', async () => {
    const out = temporary()
    const target = resolve(out, 'support.json')
    writeFileSync(target, '{"version":1,"entries":{}}')
    writeFileSync(resolve(out, 'run.json'), JSON.stringify({ failed: false, strict: false, platforms: [], reasons: [], commit: 'b'.repeat(40), uncommitted: 0 }))
    writeFileSync(resolve(out, 'support.generated.json'), '{"version":1,"entries":{"property:x":{"web":"supported","ios":"planned","android":"planned","spec":"07"}}}')
    const result = cli('support', '--out', out, '--merge', target, '--written', resolve(out, 'written.json'))
    expect(result.code).not.toBe(0)
    expect(result.text).toContain('is stale: made at commit bbbbbbbb')
    expect(await Bun.file(target).text()).toBe('{"version":1,"entries":{}}')
  }, 60_000)
})
