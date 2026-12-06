import { COLOR_CURRENT, ValueKind, type GradientStop, type GradientValue, type Shadow, type ShadowListValue } from '../shared/format'
import { parseColor } from '../shared/color'
import { DiagnosticCode, StyleDiagnostic } from './diagnostics'
import { parseDimension, parseNumberToken, splitTopLevel } from './lexical'

/** `boxShadow`, `textShadow` and `backgroundImage: linear-gradient(...)` (spec 03, "What normalization does"). */

function fail(property: string, text: string, reason: string, code: typeof DiagnosticCode.UnsupportedValue | typeof DiagnosticCode.InvalidValue = DiagnosticCode.UnsupportedValue): never {
  const verdict = code === DiagnosticCode.InvalidValue ? 'is invalid' : 'is not supported'
  throw new StyleDiagnostic(code, `\`${property}: '${text}'\` ${verdict}. ${reason}`, { property: property })
}

function pxLength(token: string): number | undefined {
  const dimension = parseDimension(token)
  if (dimension === undefined || dimension.unit !== 'px') return undefined
  return dimension.value
}

function parseShadow(property: string, text: string, source: string, allowSpread: boolean, allowInset: boolean): Shadow {
  const tokens = splitTopLevel(source, ' ')
  let inset = false
  let color: number | undefined
  const lengths: number[] = []
  for (const token of tokens) {
    if (token.toLowerCase() === 'inset') {
      if (!allowInset) return fail(property, text, '`inset` is for boxShadow only.')
      if (inset) return fail(property, text, '`inset` is given twice.')
      inset = true
      continue
    }
    const length = pxLength(token)
    if (length !== undefined || parseNumberToken(token) === 0) {
      lengths.push(length ?? 0)
      continue
    }
    const parsed = parseColor(token)
    if (parsed !== undefined) {
      if (color !== undefined) return fail(property, text, 'A shadow has one colour.')
      color = parsed
      continue
    }
    return fail(property, text, `\`${token}\` is not a px length or a colour. Shadow lengths are in px.`)
  }
  const most = allowSpread ? 4 : 3
  if (lengths.length < 2 || lengths.length > most) {
    return fail(property, text, `A shadow takes ${allowSpread ? '2 to 4' : '2 or 3'} lengths (x offset, y offset, blur${allowSpread ? ', spread' : ''}).`)
  }
  const blur = lengths[2] ?? 0
  if (blur < 0) return fail(property, text, 'The blur radius cannot be negative.', DiagnosticCode.InvalidValue)
  return Object.freeze({
    x: lengths[0] ?? 0,
    y: lengths[1] ?? 0,
    blur: blur,
    spread: allowSpread ? (lengths[3] ?? 0) : 0,
    color: color ?? COLOR_CURRENT,
    inset: inset,
  })
}

/** `boxShadow` (`inset`, spread) or `textShadow` (neither). `max` limits the list. `none` is `NaN`. */
export function parseShadowList(property: string, text: string, options: { readonly box: boolean; readonly max: number | null }): ShadowListValue | number {
  const trimmed = text.trim()
  if (trimmed === 'none') return Number.NaN
  const parts = splitTopLevel(trimmed, ',')
  if (options.max !== null && parts.length > options.max) {
    return fail(property, text, `${property} takes ${options.max === 1 ? 'one shadow' : `at most ${options.max} shadows`}.`)
  }
  const shadows = parts.map((part) => parseShadow(property, text, part, options.box, options.box))
  return Object.freeze({ k: ValueKind.ShadowList, shadows: Object.freeze(shadows) })
}

const SIDES: Readonly<Record<string, number>> = { top: 0, right: 90, bottom: 180, left: 270 }
const ANGLE_FACTOR: Readonly<Record<string, number>> = { deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 }

/** `linear-gradient(<angle> | to <side>, <stop>, ...)` with colour stops at percentages or unpositioned. */
export function parseGradient(property: string, text: string): GradientValue | number {
  const trimmed = text.trim()
  if (trimmed === 'none') return Number.NaN
  const match = /^linear-gradient\((.*)\)$/is.exec(trimmed)
  if (match === null) {
    return fail(property, text, 'Only `linear-gradient(...)` is supported for backgroundImage. `radial-gradient`, `conic-gradient`, `repeating-*` and `url()` are not.')
  }
  const parts = splitTopLevel(match[1] ?? '', ',')
  let angle = 180
  const first = parts[0] ?? ''
  const direction = /^to\s+(.+)$/i.exec(first)
  const angleToken = parseDimension(first)
  if (direction !== null) {
    const words = (direction[1] ?? '').toLowerCase().split(/\s+/)
    const side = words.length === 1 ? SIDES[words[0] ?? ''] : undefined
    if (side === undefined) {
      return fail(property, text, 'Corner directions such as `to top right` depend on the size of the box. Use a side (`to bottom`) or an angle (`135deg`).')
    }
    angle = side
    parts.shift()
  } else if (angleToken !== undefined && ANGLE_FACTOR[angleToken.unit] !== undefined) {
    angle = angleToken.value * (ANGLE_FACTOR[angleToken.unit] ?? 1)
    parts.shift()
  } else if (angleToken !== undefined || parseNumberToken(first) !== undefined) {
    if (parseNumberToken(first) === 0 || (angleToken?.value === 0 && angleToken.unit === 'px')) {
      angle = 0
      parts.shift()
    } else {
      return fail(property, text, 'The gradient angle needs a unit: deg, rad, grad or turn.')
    }
  }
  if (parts.length < 2) return fail(property, text, 'A gradient needs at least two colour stops.')
  const stops: GradientStop[] = []
  for (const part of parts) {
    const tokens = splitTopLevel(part, ' ')
    const color = parseColor(tokens[0] ?? '')
    if (color === undefined) {
      return fail(property, text, `\`${part}\` is not a colour stop. Write a colour, optionally followed by a percentage. Colour hints and px positions are not supported.`)
    }
    if (tokens.length > 2) return fail(property, text, `\`${part}\` has more than one position. Write each stop with one percentage.`)
    let position = Number.NaN
    if (tokens.length === 2) {
      const dimension = parseDimension(tokens[1] ?? '')
      if (dimension === undefined || dimension.unit !== '%') return fail(property, text, `The position of \`${part}\` must be a percentage.`)
      position = dimension.value / 100
    }
    stops.push(Object.freeze({ color: color, position: position }))
  }
  return Object.freeze({ k: ValueKind.Gradient, angle: angle, stops: Object.freeze(stops) })
}
