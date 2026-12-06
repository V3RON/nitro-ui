/**
 * The parity harness (milestone 02) writes one `css.create` module per fixture "prepared for the
 * compiler". Every one of them, 481 at the time of writing, must compile for both platforms: the
 * fixtures are what the device and the browser are compared on.
 */
import { describe, expect, test } from 'bun:test'
import { resolve } from 'node:path'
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
