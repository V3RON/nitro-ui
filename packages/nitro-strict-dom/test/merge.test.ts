/**
 * What the compiler emits has to merge and resolve the way spec 01 and spec 11 say, through the
 * reference functions of milestone 01 (`mergeRules`, `resolveStyle`). The cases are the merge
 * fixtures milestone 01 asked the parity harness for, here on compiler output.
 */
import { describe, expect, test } from 'bun:test'
import { STATE_ACTIVE, STATE_FOCUS, STATE_HOVER, mergeRules, resolveStyle, slotId, type MediaQuery } from '../src/shared'
import { parseMediaQuery } from '../src/compiler/media'
import { compile } from './helpers'

function resolved(styles: readonly object[], environment: Parameters<typeof resolveStyle>[1] = {}): Record<string, unknown> {
  const merged = mergeRules(styles.map((style, index) => compile(style, { id: index + 1 })))
  const out: Record<string, unknown> = {}
  for (const [id, entry] of resolveStyle(merged, environment)) out[String(id)] = entry.value
  return out
}
const at = (map: Record<string, unknown>, name: string): unknown => map[String(slotId(name as never))]
const wide = parseMediaQuery('(min-width: 768px)')
const isWide = (query: MediaQuery): boolean => query === wide

describe('merging compiled rules (spec 01, "Style merging")', () => {
  test('last wins per property', () => {
    expect(at(resolved([{ color: 'red' }, { color: 'blue' }]), 'color')).toBe(0x0000ffff)
  })

  test('a longhand beats a shorthand in either order', () => {
    for (const styles of [[{ marginTop: 4 }, { margin: 8 }], [{ margin: 8 }, { marginTop: 4 }]]) {
      const map = resolved(styles)
      expect([at(map, 'marginTop'), at(map, 'marginRight'), at(map, 'marginBottom'), at(map, 'marginLeft')]).toEqual([4, 8, 8, 8])
    }
  })

  test('null removes within one key and does not undo a shorthand', () => {
    expect(at(resolved([{ margin: 8 }, { marginTop: null }]), 'marginTop')).toBe(8)
    expect(at(resolved([{ marginTop: 4 }, { marginTop: null }]), 'marginTop')).toBeUndefined()
  })

  test('the narrower shorthand wins whatever the order, a physical longhand beats a logical one', () => {
    const inline = resolved([{ marginInline: 4 }, { margin: 8 }])
    expect([at(inline, 'marginLeft'), at(inline, 'marginRight'), at(inline, 'marginTop')]).toEqual([4, 4, 8])
    expect(at(resolved([{ marginInlineStart: 4 }, { margin: 8 }]), 'marginLeft')).toBe(4)
    expect(at(resolved([{ marginInlineStart: 4 }, { marginLeft: 6 }]), 'marginLeft')).toBe(6)
    expect(at(resolved([{ marginLeft: 6 }, { marginInlineStart: 4 }]), 'marginLeft')).toBe(6)
  })

  test('logical slots follow the direction', () => {
    expect(at(resolved([{ marginInlineStart: 4 }], { rtl: true }), 'marginRight')).toBe(4)
    expect(at(resolved([{ marginInlineStart: 4 }], { rtl: false }), 'marginLeft')).toBe(4)
  })

  test('a later plain value removes an earlier conditional one entirely', () => {
    const styles = [{ color: { default: 'red', ':hover': 'blue' } }, { color: 'green' }]
    expect(at(resolved(styles, { state: STATE_HOVER }), 'color')).toBe(0x008000ff)
  })

  test('a shorthand with a hover value, then a longhand', () => {
    const styles = [{ margin: { default: 8, ':hover': 10 } }, { marginTop: 2 }]
    const map = resolved(styles, { state: STATE_HOVER })
    expect([at(map, 'marginTop'), at(map, 'marginLeft')]).toEqual([2, 10])
  })
})

describe('resolving compiled conditions (spec 11, "Precedence")', () => {
  const color = { default: 'black', ':hover': 'green', ':focus': 'blue', ':active': 'red', '@media (min-width: 768px)': 'white' }

  test('hover, then focus, then active; a matching media query beats any one of them', () => {
    expect(at(resolved([{ color }]), 'color')).toBe(0x000000ff)
    expect(at(resolved([{ color }], { state: STATE_HOVER }), 'color')).toBe(0x008000ff)
    expect(at(resolved([{ color }], { state: STATE_HOVER | STATE_FOCUS }), 'color')).toBe(0x0000ffff)
    expect(at(resolved([{ color }], { state: STATE_HOVER | STATE_FOCUS | STATE_ACTIVE }), 'color')).toBe(0xff0000ff)
    expect(at(resolved([{ color }], { state: STATE_ACTIVE, matches: isWide }), 'color')).toBe(0xffffffff)
  })

  test('media plus hover beats media alone, which beats hover alone', () => {
    const styles = [{ color: { default: 'black', ':hover': 'green', '@media (min-width: 768px)': { default: 'white', ':hover': 'red' } } }]
    expect(at(resolved(styles, { state: STATE_HOVER, matches: isWide }), 'color')).toBe(0xff0000ff)
    expect(at(resolved(styles, { matches: isWide }), 'color')).toBe(0xffffffff)
    expect(at(resolved(styles, { state: STATE_HOVER }), 'color')).toBe(0x008000ff)
  })

  test('among media queries the later key wins, and an earlier one applies when the later stops matching', () => {
    const two = parseMediaQuery('(min-width: 400px)')
    const styles = [{ width: { default: 1, '@media (min-width: 768px)': 2, '@media (min-width: 400px)': 3 } }]
    expect(at(resolved(styles, { matches: (query) => query === wide || query === two }), 'width')).toBe(3)
    expect(at(resolved(styles, { matches: (query) => query === wide }), 'width')).toBe(2)
    expect(at(resolved(styles, {}), 'width')).toBe(1)
  })

  test('::placeholder resolves separately from the element', () => {
    const styles = [{ color: { default: 'black', '::placeholder': 'gray' } }]
    expect(at(resolved(styles), 'color')).toBe(0x000000ff)
    expect(at(resolved(styles, { placeholder: true }), 'color')).toBe(0x808080ff)
  })
})
