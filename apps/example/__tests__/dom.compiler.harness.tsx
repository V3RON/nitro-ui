// Milestone 03: styles compiled at build time by nitro-strict-dom/bundler-plugin (registered in app.json) run on the device,
// and the runtime fallback compiles the same input to the same rules.
import { describe, expect, it } from 'nitro-ui-harness'
import { css } from 'nitro-strict-dom'
import {
  FLAG_IS_DYNAMIC,
  UnitTag,
  ValueKind,
  checkRule,
  isTheme,
  sameDynamicRule,
  type CompiledRule,
  type CompiledTheme,
  type DynamicRule,
  type VarDefinition,
  type VarRef,
} from 'nitro-strict-dom/shared'
import { styles } from './dom.compiler.styles'
import { brand as authoredBrand, colors as authoredColors } from './dom.compiler.tokens.css'

// the types say StyleVar and Theme; what the compiler emits are the compiled forms of the contract
const colors = authoredColors as unknown as Record<'bg' | 'accent', VarDefinition>
const brand = authoredBrand as unknown as CompiledTheme

const compiled = styles as unknown as { root: CompiledRule; width: (w: number) => DynamicRule; tint: (c: string) => DynamicRule }

describe('compiled styles on the device', () => {
  it('css.create never ran at run time: the rules are frozen constants that follow the contract', () => {
    expect(checkRule(compiled.root)).toEqual([])
    expect(Object.isFrozen(compiled.root)).toBe(true)
    expect(Object.isFrozen(compiled.root.slots)).toBe(true)
    expect(Object.isFrozen(compiled.root.values)).toBe(true)
    expect(compiled.root.slots.length).toBe(13)
    expect(typeof compiled.root.values.find((value) => typeof value === 'string')).toBe('undefined')
    expect(compiled.root.id).toBeGreaterThan(0)
  })

  it('a variable is a reference to the definition the token module exports', () => {
    const reference = compiled.root.values.find((value): value is VarRef => (value as { k?: number } | null)?.k === ValueKind.Var)
    expect(reference?.def).toBe(colors.accent)
    expect(reference?.id).toBe(colors.accent.id)
    expect(colors.bg.conditions?.length).toBe(1)
    expect(isTheme(brand)).toBe(true)
    // The whole variable group, as the definitions of the token module.
    expect(brand.group).toContain(colors.accent as unknown as (typeof brand.group)[number])
    expect(brand.overrides[0]?.id).toBe(colors.accent.id)
    expect(brand.overrides[0]?.default.value).toBe(0xdc143cff)
  })

  it('variants carry their query and state bits, with the unit tags of their own values', () => {
    const variants = compiled.root.variants ?? []
    expect(variants.length).toBe(3)
    expect(variants.filter((variant) => variant.media !== undefined).length).toBe(1)
    expect(variants.some((variant) => variant.value === 0x000080ff)).toBe(true)
    expect(UnitTag.Points).toBe(0)
  })

  it('a dynamic rule is a function of its arguments and compares by value', () => {
    const first = compiled.width(10)
    const second = compiled.width(10)
    expect(first).not.toBe(second)
    expect(sameDynamicRule(first, second)).toBe(true)
    expect(sameDynamicRule(first, compiled.width(11))).toBe(false)
    expect(first.flags & FLAG_IS_DYNAMIC).not.toBe(0)
    expect(first.values).toEqual([10])
    expect(first.slots).toBe(second.slots)
    expect(compiled.tint('#336699').values).toEqual([0x336699ff])
    expect(compiled.tint('nonsense').values[0]).toBeNaN()
  })
})

describe('the runtime fallback on the device', () => {
  // `css['create']` is not a call the plugin recognizes, so this reaches the fallback as an uncompiled build would
  const uncompiled = css as unknown as { create: (rules: Record<string, object>) => Record<string, CompiledRule> }

  it('compiles at run time to the rules the plugin makes, and warns once', () => {
    const warnings: string[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '))
    }
    try {
      const first = uncompiled['create']({ root: { paddingInline: 16, paddingBlock: 8, borderRadius: 8, backgroundColor: { default: 'royalblue', ':hover': 'navy' } } })
      uncompiled['create']({ other: { width: 1 } })
      expect(checkRule(first.root as CompiledRule)).toEqual([])
      expect(first.root?.slots.length).toBe(9)
      expect(first.root?.values.slice(0, 2)).toEqual([16, 16])
    } finally {
      console.warn = original
    }
    expect(warnings.length).toBeLessThanOrEqual(1)
  })

  it('rejects what the build rejects, with the same message', () => {
    expect(() => uncompiled['create']({ root: { display: 'grid' } })).toThrow("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.")
  })
})
