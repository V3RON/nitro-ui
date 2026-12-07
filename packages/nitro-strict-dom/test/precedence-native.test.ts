/**
 * The source of the precedence fixtures (harness, `src/precedence`) is accepted by the native plugin and by the web build alike:
 * what the web target renders for those cases, the native compiler can compile (spec 06, "the web rejects exactly what native rejects").
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { casesModuleSource, tokensModuleSource } from '../../nitro-strict-dom-harness/src/host/precedence-modules'
import { precedenceCases } from '../../nitro-strict-dom-harness/src/precedence/cases'
import { bundleSample, createSample, runBundle, type Sample } from './bundle-helper'

let sample: Sample | undefined
afterEach(async () => {
  await sample?.dispose()
  sample = undefined
})

describe('precedence fixtures through the native plugin', () => {
  test('the cases module and its token file compile, with a rule per authored rule and a theme per theme', async () => {
    sample = await createSample({
      'tokens.css.ts': tokensModuleSource(),
      'cases.ts': casesModuleSource(),
      'entry.ts': "export { styles, themes } from './cases'\n",
    })
    const output = await bundleSample(sample, 'entry.ts')
    expect(output.code).not.toContain('css.create(')
    const exports = runBundle(output.code) as { styles: Record<string, unknown>; themes: Record<string, unknown> }
    const rules = precedenceCases.reduce((sum, item) => sum + Object.keys(item.rules).length, 0)
    expect(Object.keys(exports.styles)).toHaveLength(rules)
    expect(Object.keys(exports.themes).sort()).toEqual(['brand', 'gold', 'navy'])
  })
})
