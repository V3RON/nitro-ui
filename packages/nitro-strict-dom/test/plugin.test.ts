import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { ValueKind, checkRule, type CompiledRule } from '../src/shared'
import { bundleSample, createSample, pluginPath, runBundle, type Sample } from './bundle-helper'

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
      const theme = exported.brand as { k: number; group: unknown[] }
      expect(theme.k).toBe(ValueKind.Theme)
      // The whole variable group, as the definitions the token module exports (not copies).
      const colors = Object.values(exported.colors as Record<string, unknown>)
      expect(theme.group.length).toBe(colors.length)
      for (const [index, definition] of colors.entries()) expect(theme.group[index]).toBe(definition)
      // no strings that mean a colour, a length or a keyword
      for (const literal of ['royalblue', 'navy', 'midnightblue', '16px', '150ms', 'background-color', "'column'", '"column"', "'row'", '"row"', 'crimson']) {
        expect(output.code.includes(literal), `${mode} bundle contains ${literal}`).toBe(false)
      }
    }
  })
})

describe('a theme in another file than its variables', () => {
  test('carries the definitions of the group it imports', async () => {
    sample = await createSample({
      'tokens.css.ts': "import { css } from 'nitro-strict-dom'\nexport const colors = css.defineVars({ bg: 'white', accent: 'royalblue' })\n",
      'themes.css.ts': "import { css } from 'nitro-strict-dom'\nimport { colors } from './tokens.css'\nexport const gold = css.createTheme(colors, { accent: 'gold' })\n",
      'entry.ts': "export { colors } from './tokens.css'\nexport { gold } from './themes.css'\n",
    })
    const exported = runBundle((await bundleSample(sample, 'entry.ts', { mode: 'production' })).code)
    const colors = exported.colors as { bg: unknown; accent: unknown }
    const gold = exported.gold as { group: unknown[]; overrides: unknown[] }
    expect(gold.overrides.length).toBe(1)
    expect(gold.group[0]).toBe(colors.bg)
    expect(gold.group[1]).toBe(colors.accent)
  })
})

describe('diagnostics through NitroUI\'s bundler (acceptance 2, native side)', () => {
  test('an unsupported property fails the bundle with code, message, file, line and column', async () => {
    sample = await createSample({
      'Bad.tsx': "import { css } from 'nitro-strict-dom'\n\nexport const styles = css.create({\n  root: {\n    padding: 4,\n    display: 'grid',\n  },\n})\n",
    })
    const error = await bundleSample(sample, 'Bad.tsx').then(
      () => undefined,
      (caught: unknown) => caught as Error,
    )
    expect(error).toBeDefined()
    const message = String(error?.message)
    expect(message).toContain("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.")
    expect(message).toContain('at Bad.tsx:6:14')
    expect(message).toContain("6 |     display: 'grid',")
  })

  test('a plugin that rewrites css calls before ours is an error with a clear message (plugin order)', async () => {
    sample = await createSample({
      'plugins/stylex-like.ts': "export default () => ({ name: 'stylex-fake', transform() { return null } })\n",
      'Ok.tsx': "import { css } from 'nitro-strict-dom'\nexport const styles = css.create({ root: { display: 'grid' } })\n",
    })
    const stylex = `${sample.root}/plugins/stylex-like.ts`
    const error = await bundleSample(sample, 'Ok.tsx', { plugins: [[stylex, undefined], [pluginPath, undefined]] }).then(
      () => undefined,
      (caught: unknown) => caught as Error,
    )
    expect(String(error?.message)).toContain('[NSD3001] The plugin "stylex-fake" runs before nitro-strict-dom\'s.')
    // the right order reaches the property error
    const right = await bundleSample(sample, 'Ok.tsx', { plugins: [[pluginPath, undefined], [stylex, undefined]] }).then(
      () => undefined,
      (caught: unknown) => caught as Error,
    )
    expect(String(right?.message)).toContain('[NSD1002]')
  })
})

describe('the plugin inside the rest of the pipeline', () => {
  const COMPONENT = `
import { css, html } from 'nitro-strict-dom'
import { colors } from './tokens.css'

const styles = css.create({
  card: { padding: 16, backgroundColor: { default: colors.accent, ':hover': '#f4f4f5' } },
  title: { fontSize: '1.25rem', fontWeight: 600 },
})

export function Card({ title }: { title: string }) {
  return (
    <html.div style={styles.card}>
      <html.h2 style={styles.title}>{title}</html.h2>
    </html.div>
  )
}
`
  test('React Compiler accepts the output, and no css.create is left', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Card.tsx': COMPONENT, 'entry.ts': "export { Card } from './Card'\n" })
    const output = await bundleSample(sample, 'entry.ts', { mode: 'production', reactCompiler: true })
    expect(/\bcss\.create\(/.test(output.code)).toBe(false)
    expect(output.code.includes('royalblue')).toBe(false)
    expect(output.code.includes('flags:')).toBe(true)
  })

  test('development builds keep debug names, production builds drop them', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Button.tsx': BUTTON, 'entry.ts': "export { styles } from './Button'\nexport { colors } from './tokens.css'\n" })
    const development = await bundleSample(sample, 'entry.ts', { mode: 'development' })
    const production = await bundleSample(sample, 'entry.ts', { mode: 'production' })
    const rule = (runBundle(development.code).styles as Record<string, CompiledRule>).root as CompiledRule
    expect(rule.debugName).toBe('Button.tsx:root')
    expect(((runBundle(development.code).colors as Record<string, { debugName?: string }>).accent as { debugName?: string }).debugName).toBe('tokens.css.ts:colors.accent')
    expect(production.code).not.toContain('debugName')
    expect(production.code).not.toContain('Button.tsx:root')
    expect(((runBundle(production.code).styles as Record<string, CompiledRule>).root as CompiledRule).debugName).toBeUndefined()
  })

  test('the compiled rule is the same object on every access, so re-rendering costs nothing', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Button.tsx': BUTTON, 'entry.ts': "export { styles } from './Button'\n" })
    const exported = runBundle((await bundleSample(sample, 'entry.ts')).code)
    expect((exported.styles as { root: unknown }).root).toBe((exported.styles as { root: unknown }).root)
  })

  test('a build without the plugin keeps css.create calls and renders through the fallback', async () => {
    sample = await createSample({ 'Plain.ts': "import { css } from 'nitro-strict-dom'\nexport const styles = css.create({ root: { padding: 4, color: 'red' } })\n" })
    const output = await bundleSample(sample, 'Plain.ts', { plugin: false })
    expect(output.moduleIds.some((id) => id.endsWith('compiler/fallback.ts'))).toBe(true)
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const rule = (runBundle(output.code).styles as Record<string, CompiledRule>).root as CompiledRule
      expect(checkRule(rule)).toEqual([])
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  test('with the plugin the fallback and the normalizer are not in the bundle', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Button.tsx': BUTTON, 'entry.ts': "export { styles } from './Button'\n" })
    const output = await bundleSample(sample, 'entry.ts', { mode: 'production' })
    for (const module of ['compiler/fallback.ts', 'compiler/values.ts', 'compiler/media.ts']) {
      expect(output.moduleIds.some((id) => id.endsWith(module)), module).toBe(false)
    }
  })

  test('explain prints the compiled form of the modules that match', async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'Button.tsx': BUTTON, 'entry.ts': "export { styles } from './Button'\n" })
    const lines: string[] = []
    const log = spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      lines.push(args.join(' '))
    })
    try {
      await bundleSample(sample, 'entry.ts', { plugins: [[pluginPath, { explain: 'Button' }]] })
    } finally {
      log.mockRestore()
    }
    expect(lines.length).toBe(1)
    expect(lines[0]).toContain('[nitro-strict-dom] Button.tsx')
    expect(lines[0]).toContain('const __nsd_r0=')
  })
})
