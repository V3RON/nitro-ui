import { Easing, TRANSITION_ALL, type EasingValue } from '../shared/format'
import { resolveProperty, SHORTHAND_TABLE, SLOT_TABLE } from '../shared/properties'
import { DiagnosticCode, StyleDiagnostic, closest } from './diagnostics'
import { NUMBER_SOURCE, parseNumberToken, splitTopLevel } from './lexical'

/** Times, easings and `transitionProperty`. */

const TIME = new RegExp(`^(${NUMBER_SOURCE})(ms|s)$`, 'i')

/** `'150ms'`, `'0.2s'` to milliseconds, or `undefined`. */
export function parseTime(text: string): number | undefined {
  const match = TIME.exec(text.trim())
  if (match === null) return undefined
  const value = Number(match[1])
  return (match[2] ?? '').toLowerCase() === 's' ? Math.round(value * 1000 * 1e6) / 1e6 : value
}

const KEYWORDS: Readonly<Record<string, number>> = {
  linear: Easing.Linear,
  ease: Easing.Ease,
  'ease-in': Easing.EaseIn,
  'ease-out': Easing.EaseOut,
  'ease-in-out': Easing.EaseInOut,
}

/** An easing keyword (its index) or `cubic-bezier(x1, y1, x2, y2)` (the four numbers), or `undefined` when it is neither. `steps()` throws a diagnostic. */
export function parseEasing(property: string, text: string): EasingValue | undefined {
  const trimmed = text.trim().toLowerCase()
  const keyword = KEYWORDS[trimmed]
  if (keyword !== undefined) return keyword
  const bezier = /^cubic-bezier\((.*)\)$/.exec(trimmed)
  if (bezier !== null) {
    const numbers = splitTopLevel(bezier[1] ?? '', ',').map((part) => parseNumberToken(part))
    const [x1, y1, x2, y2] = numbers
    if (numbers.length !== 4 || x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${property}: '${text}'\` needs four numbers: cubic-bezier(x1, y1, x2, y2).`, { property: property })
    }
    if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${property}: '${text}'\` has an x value outside 0 to 1.`, { property: property })
    }
    return [x1, y1, x2, y2]
  }
  if (trimmed.startsWith('steps(') || trimmed === 'step-start' || trimmed === 'step-end') {
    throw new StyleDiagnostic(DiagnosticCode.UnsupportedValue, `\`${property}: '${text}'\` is not supported. Step easings are later work; use linear, ease, ease-in, ease-out, ease-in-out or cubic-bezier().`, { property: property })
  }
  return undefined
}

const slotNames = SLOT_TABLE.map((entry) => entry.name)

function camelCase(name: string): string {
  return name.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())
}

/** `transitionProperty`: `none` is `[]`, `all` is `[TRANSITION_ALL]`, names (kebab or camel case, shorthands included) are slot ids. */
export function parseTransitionProperty(property: string, text: string): number[] {
  const names = splitTopLevel(text.trim(), ',')
  if (names.length === 1 && names[0] === 'none') return []
  if (names.length === 1 && names[0] === 'all') return [TRANSITION_ALL]
  const ids: number[] = []
  for (const raw of names) {
    const name = camelCase(raw)
    if (name === 'all' || name === 'none') {
      throw new StyleDiagnostic(DiagnosticCode.UnsupportedValue, `\`${property}: '${text}'\` is not supported: \`${name}\` cannot be in a list with other properties.`, { property: property })
    }
    const resolved = resolveProperty(name)
    if (resolved === undefined) {
      const near = closest(name, [...slotNames, ...SHORTHAND_TABLE.map((entry) => entry.name)])
      throw new StyleDiagnostic(
        DiagnosticCode.UnsupportedValue,
        `\`${property}: '${text}'\` is not supported: \`${raw}\` is not a style property of nitro-strict-dom.${near === undefined ? '' : ` Did you mean \`${near}\`?`}`,
        { property: property },
      )
    }
    if (resolved.type === 'shorthand') {
      for (const slot of resolved.shorthand.slots) {
        const id = slotNames.indexOf(slot)
        if (!ids.includes(id)) ids.push(id)
      }
    } else if (!ids.includes(resolved.slot)) {
      ids.push(resolved.slot)
    }
  }
  return ids
}
