import { afterEach, describe, expect, test } from 'bun:test'
import { ValueKind, checkRule, type CompiledRule } from '../src/shared'
import { bundleSample, createSample, runBundle, type Sample } from './bundle-helper'

let sample: Sample | undefined
afterEach(async () => {
  await sample?.dispose()
  sample = undefined
})

const TOKENS = `
import { css } from 'nitro-strict-dom'

export const colors = css.defineVars({
  bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' },
  accent: 'royalblue',
})
export const bp = css.defineConsts({ wide: '@media (min-width: 768px)' })
export const brand = css.createTheme(colors, { accent: 'crimson' })
`

const BUTTON = `
import { css } from 'nitro-strict-dom'
import { colors, bp } from './tokens.css'

export const styles = css.create({
  root: {
    paddingInline: 16,
    paddingBlock: 8,
    borderRadius: 8,
    backgroundColor: { default: colors.accent, ':hover': 'navy', ':active': 'midnightblue' },
    flexDirection: { default: 'column', [bp.wide]: 'row' },
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
  },
  width: (w: number) => ({ width: w }),
})
`

describe('the example of spec 03', () => {
  test('compiles to frozen rules with no strings for colours, lengths or keywords (acceptance 1)', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Button.tsx': BUTTON, 'entry.ts': "export { styles } from './Button'\nexport { brand, colors } from './tokens.css'\n" })
    for (const mode of ['development', 'production'] as const) {
      const output = await bundleSample(sample, 'entry.ts', { mode: mode })
      const exported = runBundle(output.code)
      const styles = exported.styles as Record<string, unknown>
      const root = styles.root as CompiledRule
      expect(checkRule(root)).toEqual([])
      expect(Object.isFrozen(root)).toBe(true)
      expect(Object.isFrozen(root.slots)).toBe(true)
      expect(typeof (styles.width as (w: number) => unknown)(10)).toBe('object')
      const theme = exported.brand as { k: number }
      expect(theme.k).toBe(ValueKind.Theme)
      // no strings that mean a colour, a length or a keyword
      for (const literal of ['royalblue', 'navy', 'midnightblue', '16px', '150ms', 'background-color', "'column'", '"column"', "'row'", '"row"', 'crimson']) {
        expect(output.code.includes(literal), `${mode} bundle contains ${literal}`).toBe(false)
      }
    }
  })
})
