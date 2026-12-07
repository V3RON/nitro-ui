/**
 * The parity harness (milestone 02) writes one `css.create` module per fixture "prepared for the
 * compiler". Every one of them, 481 at the time of writing, must compile for both platforms: the
 * fixtures are what the device and the browser are compared on.
 */
import { describe, expect, spyOn, test } from 'bun:test'
import { resolve } from 'node:path'
import type { CompiledRule } from '../src/shared'
import { fallbackCss, resetFallbackState } from '../src/compiler/fallback'
import { compileFile } from './host-helper'

// loaded by path: the harness is another package with its own compiler settings
interface Fixture {
  readonly name: string
}
const harness = resolve(import.meta.dir, '../../nitro-strict-dom-harness/src')
const { allFixtures } = (await import(resolve(harness, 'fixtures/index.ts'))) as { allFixtures: readonly Fixture[] }
const { styleModuleName, styleModuleSource } = (await import(resolve(harness, 'host/styles.ts'))) as {
  styleModuleName(fixture: Fixture): string
  styleModuleSource(fixture: Fixture): string
}

describe('the fixtures of the parity harness', () => {
  test('every fixture style module compiles, natively and for validation', async () => {
    expect(allFixtures.length).toBeGreaterThan(400)
    const failures: string[] = []
    for (const fixture of allFixtures) {
      const name = styleModuleName(fixture)
      const files = { [name]: styleModuleSource(fixture) }
      try {
        const native = await compileFile(files, name)
        if (native.code === null || native.code.includes('css.create')) failures.push(`${fixture.name}: not rewritten`)
        const validated = await compileFile(files, name, { target: 'validate' })
        if (validated.code !== null) failures.push(`${fixture.name}: validate mode rewrote the module`)
      } catch (error) {
        failures.push(`${fixture.name}: ${(error as Error).message.split('\n')[0]}`)
      }
    }
    expect(failures).toEqual([])
  })
})

/** The module as a running program sees it: the import removed, `css` given, the default export returned. */
function run(source: string, css: unknown): Record<string, CompiledRule> {
  const body = source.replace(/^import \{ css \} from 'nitro-strict-dom';?/m, '').replace('export default ', 'return ')
  return new Function('css', body)(css) as Record<string, CompiledRule>
}

function withoutNames(rule: CompiledRule): Omit<CompiledRule, 'id' | 'debugName'> {
  const { id: _id, debugName: _debugName, ...rest } = rule
  return rest
}

describe('the plugin and the runtime fallback on the fixtures (acceptance 4, review of M03)', () => {
  test('all fixture style modules give the same rules compiled by the plugin as through the fallback', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const failures: string[] = []
    let rules = 0
    try {
      for (const fixture of allFixtures) {
        const name = styleModuleName(fixture)
        const source = styleModuleSource(fixture)
        try {
          const compiled = await compileFile({ [name]: source }, name, { mode: 'production' })
          if (compiled.code === null) throw new Error('not rewritten')
          resetFallbackState()
          const fromPlugin = run(compiled.code, undefined)
          const fromFallback = run(source, fallbackCss)
          const keys = Object.keys(fromFallback)
          if (Object.keys(fromPlugin).join() !== keys.join()) throw new Error('different rule names')
          for (const key of keys) {
            const plugin = withoutNames(fromPlugin[key] as CompiledRule)
            const fallback = withoutNames(fromFallback[key] as CompiledRule)
            if (JSON.stringify(plugin, replacer) !== JSON.stringify(fallback, replacer)) failures.push(`${fixture.name}: rule ${key} differs`)
            if (!Object.isFrozen(fromFallback[key]) || !Object.isFrozen(fromPlugin[key])) failures.push(`${fixture.name}: rule ${key} is not frozen`)
            rules++
          }
        } catch (error) {
          failures.push(`${fixture.name}: ${(error as Error).message.split('\n')[0]}`)
        }
      }
    } finally {
      warn.mockRestore()
    }
    expect(failures).toEqual([])
    expect(allFixtures.length).toBeGreaterThan(400)
    expect(rules).toBeGreaterThan(allFixtures.length)
  })
})

/** NaN (an unset entry) is `null` in JSON in both, so the comparison keeps its meaning; a symbol or a function would show as a difference. */
function replacer(_key: string, value: unknown): unknown {
  return typeof value === 'number' && Number.isNaN(value) ? 'NaN' : value
}
