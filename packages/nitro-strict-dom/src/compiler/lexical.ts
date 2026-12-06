import { UnitTag, type UnitTagValue } from '../shared/format'
import type { LengthUnitName } from '../shared/properties'

/** Splits `text` at top level (outside parentheses) occurrences of `separator`, trimming and dropping empty parts when `space`. */
export function splitTopLevel(text: string, separator: ',' | ' '): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  const whitespace = separator === ' '
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '(') depth++
    else if (char === ')') depth--
    else if (depth === 0 && (whitespace ? char === ' ' || char === '\t' || char === '\n' : char === ',')) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  parts.push(text.slice(start))
  const trimmed = parts.map((part) => part.trim())
  return whitespace ? trimmed.filter((part) => part !== '') : trimmed
}

export const NUMBER_SOURCE = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?'
const NUMBER_ONLY = new RegExp(`^${NUMBER_SOURCE}$`, 'i')
const DIMENSION = new RegExp(`^(${NUMBER_SOURCE})([a-z%]+)$`, 'i')

/** A plain number token (`12`, `-.5`, `1e3`), or `undefined`. */
export function parseNumberToken(text: string): number | undefined {
  return NUMBER_ONLY.test(text) ? Number(text) : undefined
}

export interface Dimension {
  readonly value: number
  /** Lower case. */
  readonly unit: string
}

/** `12px`, `50%`, `1.5rem`: a number and its unit, or `undefined`. A bare `0` is `{ 0, 'px' }`. */
export function parseDimension(text: string): Dimension | undefined {
  const match = DIMENSION.exec(text)
  if (match !== null) return { value: Number(match[1]), unit: (match[2] ?? '').toLowerCase() }
  if (text === '0' || text === '+0' || text === '-0') return { value: 0, unit: 'px' }
  return undefined
}

const UNIT_TAGS: Readonly<Record<LengthUnitName, UnitTagValue>> = {
  px: UnitTag.Points,
  '%': UnitTag.Percent,
  rem: UnitTag.Rem,
  em: UnitTag.Em,
  vw: UnitTag.Vw,
  vh: UnitTag.Vh,
  vmin: UnitTag.Vmin,
  vmax: UnitTag.Vmax,
}

export function isLengthUnit(unit: string): unit is LengthUnitName {
  return Object.hasOwn(UNIT_TAGS, unit)
}

export function unitTagOf(unit: LengthUnitName): UnitTagValue {
  return UNIT_TAGS[unit]
}

/** Lists with "or": `a, b or c`. */
export function listOr(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}
