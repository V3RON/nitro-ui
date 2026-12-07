/**
 * Acceptance 5 of spec 03: a build without the plugin still renders correctly and warns once.
 * The fallback's equality with the plugin is in `equivalence.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { FLAG_IS_DYNAMIC, ValueKind, checkRule, sameDynamicRule, type CompiledRule, type DynamicRule } from '../src/shared'
import { fallbackCss, resetFallbackState } from '../src/compiler/fallback'

// The native entry also registers the runtime's host types, which needs a device.
mock.module('../src/native/runtime/host', () => ({ boxHostTypes: {} }))
const { css: nativeCss } = await import('../src/native')

let warn: ReturnType<typeof spyOn<Console, 'warn'>>
beforeEach(() => {
  resetFallbackState()
  warn = spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  warn.mockRestore()
})

describe('css.create at run time', () => {
  test('the native entry exports the fallback as `css`', () => {
    expect(nativeCss).toBe(fallbackCss)
  })

  test('compiles rules into valid frozen compiled rules', () => {
    const styles = nativeCss.create({
      card: { padding: 16, borderRadius: 12, backgroundColor: { default: 'white', ':hover': '#f4f4f5' } },
      title: { fontSize: '1.25rem', fontWeight: 600 },
    }) as unknown as Record<string, CompiledRule>
    for (const rule of Object.values(styles)) {
      expect(checkRule(rule)).toEqual([])
      expect(Object.isFrozen(rule)).toBe(true)
    }
    expect(Object.isFrozen(styles)).toBe(true)
    expect(styles.title?.values).toEqual([1.25, 600])
    // the same rule object on every access: stable identity
    expect(styles.card).toBe(styles.card)
  })

  test('warns once, however many calls', () => {
    nativeCss.create({ a: { width: 1 } })
    nativeCss.create({ b: { width: 2 } })
    nativeCss.defineVars({ x: 1 })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('bundler-plugin')
  })

  test('invalid input throws the same code and message as the build, and says where', () => {
    expect(() => nativeCss.create({ root: { display: 'grid' as never } })).toThrow("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.\n  in css.create")
    expect(() => nativeCss.create({ root: { colour: 'red' } as never })).toThrow('[NSD1001] `colour` is not a supported style property.')
    expect(() => nativeCss.defineVars({ x: { default: 'red', ':hover': 'blue' } } as never)).toThrow('pseudo-classes are not supported in variables')
  })

  test('variables, themes, constants, keyframes and firstThatWorks', () => {
    const colors = nativeCss.defineVars({ accent: 'royalblue', space: 8 })
    const brand = nativeCss.createTheme(colors, { accent: 'crimson' })
    const fade = nativeCss.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
    const consts = nativeCss.defineConsts({ wide: '@media (min-width: 1px)' })
    const styles = nativeCss.create({
      a: { backgroundColor: colors.accent, animationName: fade, position: nativeCss.firstThatWorks('sticky', 'fixed') as never, width: { default: 1, [consts.wide]: 2 } },
    }) as unknown as Record<string, CompiledRule>
    expect((brand as unknown as { k: number }).k).toBe(ValueKind.Theme)
    expect(checkRule(styles.a as CompiledRule)).toEqual([])
    expect(styles.a?.values.some((value) => (value as { k?: number } | null)?.k === ValueKind.Var)).toBe(true)
  })

  test('dynamic rules call the function and compare by id, slots and arguments', () => {
    const styles = nativeCss.create({ width: (w: number) => ({ width: w }), tint: ((c: string) => ({ backgroundColor: c })) as never }) as unknown as {
      width: (w: number) => DynamicRule
      tint: (c: string) => DynamicRule
    }
    const a = styles.width(10)
    const b = styles.width(10)
    expect(a).not.toBe(b)
    expect(sameDynamicRule(a, b)).toBe(true)
    expect(sameDynamicRule(a, styles.width(11))).toBe(false)
    expect(a.flags & FLAG_IS_DYNAMIC).not.toBe(0)
    expect(a.slots).toBe(b.slots)
    expect(styles.tint('red').values).toEqual([0xff0000ff])
    // a colour that is not one has no value, as in the compiled function
    expect(styles.tint('banana').values[0]).toBeNaN()
  })

  test('nothing is logged or named in a production build', async () => {
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = false
    try {
      const specifier = '../src/compiler/fallback.ts?production'
      const production = (await import(specifier)) as typeof import('../src/compiler/fallback')
      const styles = production.fallbackCss.create({ a: { width: 1 } }) as unknown as Record<string, CompiledRule>
      expect(warn).not.toHaveBeenCalled()
      expect(styles.a).not.toHaveProperty('debugName')
    } finally {
      delete (globalThis as { __DEV__?: boolean }).__DEV__
    }
  })
})
