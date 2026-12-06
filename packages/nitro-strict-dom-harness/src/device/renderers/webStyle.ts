import { UnitTag, createRule, encodeKeyword, resolveProperty, slotEntry, slotId, type CompiledRule, type RuleEntry, type ShorthandName, type SlotName, type UnitTagValue } from 'nitro-strict-dom/shared'
import type { WebStyle } from '../../fixture'

/**
 * A stand-in for the style compiler (milestone 03) for the fixtures: the style of a node, in the web shape, as the compiled rule
 * that the compiler would emit for the same `css.create` entry. It handles what `WebStyle` can hold: numbers, percentages, `auto`,
 * keywords, and the one-value shorthands. It exists until the compiler lands and `bun run parity styles` modules are used, and it
 * compiles the same style to the same rule object once (a static rule, as the compiler gives), so the runtime's caches see what
 * they would see with compiled output.
 */

const cache = new Map<string, CompiledRule>()
let nextId = 0x40000000

function encode(slot: SlotName, id: number, value: unknown): { value: unknown; unit: UnitTagValue } | undefined {
  const entry = slotEntry(id)
  if (entry === undefined) return undefined
  const spec = entry.value
  if (spec.enc === 'length') {
    if (typeof value === 'number') return { value: value, unit: UnitTag.Points }
    if (typeof value === 'string') {
      if (value.endsWith('%')) return { value: Number.parseFloat(value), unit: UnitTag.Percent }
      const keyword = encodeKeyword(id, value)
      if (keyword !== undefined) return { value: keyword.value, unit: keyword.unit }
    }
    return undefined
  }
  if (spec.enc === 'number' || spec.enc === 'aspect-ratio') return typeof value === 'number' ? { value: value, unit: UnitTag.Points } : undefined
  if (spec.enc === 'enum' && typeof value === 'string') {
    const keyword = encodeKeyword(id, value)
    return keyword === undefined ? undefined : { value: keyword.value, unit: UnitTag.Points }
  }
  void slot
  return undefined
}

/** The compiled rule of a fixture style, or `undefined` when it has no properties. A property the stand-in cannot encode throws. */
export function ruleFromWebStyle(style: WebStyle | undefined): CompiledRule | undefined {
  if (style === undefined) return undefined
  const key = JSON.stringify(style)
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  const entries: RuleEntry[] = []
  for (const [name, value] of Object.entries(style)) {
    if (value === undefined) continue
    const resolution = resolveProperty(name)
    if (resolution === undefined) throw new Error(`The fixture style stand-in does not know the property ${name}`)
    if (resolution.type === 'shorthand') {
      for (const target of resolution.shorthand.slots) {
        const targetId = slotId(target)
        const encoded = encode(target, targetId, value)
        if (encoded === undefined) throw new Error(`The fixture style stand-in cannot encode ${name}: ${String(value)}`)
        entries.push({ slot: target, value: encoded.value, unit: encoded.unit, shorthand: resolution.shorthand.name as ShorthandName })
      }
    } else {
      const id = resolution.slot
      const entry = slotEntry(id)
      if (entry === undefined) throw new Error(`Unknown slot ${id}`)
      const encoded = encode(entry.name, id, value)
      if (encoded === undefined) throw new Error(`The fixture style stand-in cannot encode ${name}: ${String(value)}`)
      entries.push({ slot: entry.name, value: encoded.value, unit: encoded.unit })
    }
  }
  if (entries.length === 0) return undefined
  const rule = createRule(nextId++, entries, undefined, key)
  cache.set(key, rule)
  return rule
}
