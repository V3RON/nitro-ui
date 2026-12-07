/**
 * The precedence fixtures on the web: conditions, combined conditions, merging across keys, themes and tag defaults, rendered
 * through the web target of nitro-strict-dom and driven with real input in Chromium and WebKit (spec 11, spec 01 "Style merging").
 */
import { describe, expect, test } from 'bun:test'
import { MEDIA_PRIORITY, PSEUDO_PRIORITY, STATE_ACTIVE, STATE_DISABLED, STATE_FOCUS, STATE_FOCUS_VISIBLE, STATE_HOVER } from 'nitro-strict-dom/shared'
import { precedenceCases, themeSources } from '../src/precedence/cases'
import { casesModuleSource, tokensModuleSource } from '../src/host/precedence-modules'
import { describeFailure, runPrecedence } from '../src/host/precedence-run'

describe('the cases', () => {
  test('names are unique and every case has checks and a reason to need a device feature', () => {
    const names = precedenceCases.map((item) => item.name)
    expect(new Set(names).size).toBe(names.length)
    for (const item of precedenceCases) {
      expect(item.checks.length, item.name).toBeGreaterThan(0)
      expect(item.needs.length, item.name).toBeGreaterThan(0)
      for (const check of item.checks) expect(check.expect, `${item.name} ${check.property}`).not.toBe('')
    }
  })

  test('the groups are the five of milestone 01\'s request: conditions, combined, merge, themes, tag defaults', () => {
    expect(new Set(precedenceCases.map((item) => item.group))).toEqual(new Set(['conditions', 'combined', 'merge', 'themes', 'tag-defaults']))
  })

  test('every style entry names a rule of its case, and every theme a source', () => {
    for (const item of precedenceCases) {
      for (const entry of item.style) expect(Object.keys(item.rules), `${item.name}: ${entry}`).toContain(/^\w+/.exec(entry)![0]!)
      for (const theme of (item.themes ?? []).flat()) expect(Object.keys(themeSources), item.name).toContain(theme)
    }
  })

  test('the generated modules are the source of the web run and of a device run', () => {
    expect(casesModuleSource()).toContain('css.create({')
    expect(casesModuleSource()).toContain('const theme_brand = css.createTheme(colors,')
    expect(tokensModuleSource()).toContain('css.defineConsts(')
  })

  test('the order the cases rely on is the contract\'s table: media, :active, :focus, :hover, :disabled, :focus-visible', () => {
    expect([MEDIA_PRIORITY, PSEUDO_PRIORITY[STATE_ACTIVE], PSEUDO_PRIORITY[STATE_FOCUS], PSEUDO_PRIORITY[STATE_HOVER], PSEUDO_PRIORITY[STATE_DISABLED], PSEUDO_PRIORITY[STATE_FOCUS_VISIBLE]]).toEqual([200, 170, 150, 130, 92, 40])
  })
})

describe('on the web', () => {
  test('every check gives the value the specs say, in Chromium and WebKit', async () => {
    const run = await runPrecedence()
    expect(run.failures.map(describeFailure)).toEqual([])
    expect(run.meta.checks).toBe(precedenceCases.reduce((sum, item) => sum + item.checks.length, 0))
    // both browsers ran every check
    expect(run.results.filter((result) => result.browser === 'chromium')).toHaveLength(run.meta.checks)
    expect(run.results.filter((result) => result.browser === 'webkit')).toHaveLength(run.meta.checks)
  }, 180_000)
})
