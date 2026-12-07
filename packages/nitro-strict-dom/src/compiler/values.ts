import { compileColorArgument, parseColor } from '../shared/color'
import { UnitTag, ValueKind, type CalcValue, type CompiledKeyframes, type UnitTagValue } from '../shared/format'
import { slotEntry, type EnumSpec, type LengthSpec, type SlotEntry } from '../shared/properties'
import { encodeKeyword, type EncodedValue } from '../shared/vars'
import { Computed, DynamicTemplate, DynamicValue } from './dynamic-values'
import { DiagnosticCode, StyleDiagnostic, closest, show } from './diagnostics'
import { isLengthUnit, parseDimension, parseNumberToken, splitTopLevel, unitTagOf } from './lexical'
import { parseGradient, parseShadowList } from './paint'
import { parseTime, parseEasing, parseTransitionProperty } from './time'
import { HOLE_END, HOLE_START, parseTransform, parseTransformOrigin, placeholder, quantityOf } from './transform'

/**
 * The normalizer: one authored value of one property to the encoding of format.ts. The same
 * function runs in the plugin (at build time, for both platforms) and in the runtime fallback, so
 * they cannot disagree. Errors are `StyleDiagnostic`s with one message per invalid input.
 */

export type { EncodedValue }

function enc(value: unknown, unit: UnitTagValue = UnitTag.Points): EncodedValue {
  return { value: value, unit: unit }
}

interface Context {
  readonly property: string
  readonly slotId: number
  readonly entry: SlotEntry
}

function unsupported(context: Context, value: unknown, hint: string): never {
  throw new StyleDiagnostic(DiagnosticCode.UnsupportedValue, `\`${context.property}: ${show(value)}\` is not supported. ${hint}`, { property: context.property })
}

function invalid(context: Context, value: unknown, reason: string): never {
  throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${context.property}: ${show(value)}\` is invalid. ${reason}`, { property: context.property })
}

/** Slots whose lengths may be negative; every other length slot rejects a negative value. */
const NEGATIVE_NAMES = /^(margin|top$|right$|bottom$|left$|inset|outlineOffset$|letterSpacing$)/

function allowsNegative(entry: SlotEntry): boolean {
  return NEGATIVE_NAMES.test(entry.name)
}

//#region length

/** `calc(<percent> +- <length>)`: a sum of percentages and px lengths. */
function parseCalc(context: Context, text: string, inner: string): EncodedValue {
  const body = inner.trim()
  const pieces = body.split(/\s+([+-])\s+/)
  let percent = 0
  let points = 0
  let sign = 1
  for (const [index, piece] of pieces.entries()) {
    if (index % 2 === 1) {
      sign = piece === '-' ? -1 : 1
      continue
    }
    const dimension = parseDimension(piece.trim())
    if (dimension === undefined || (dimension.unit !== '%' && dimension.unit !== 'px')) {
      return unsupported(context, text, 'calc() supports a sum of percentages and px lengths, such as `calc(100% - 16px)`.')
    }
    if (dimension.unit === '%') percent += sign * dimension.value
    else points += sign * dimension.value
    sign = 1
  }
  if (percent === 0) return enc(points)
  if (points === 0) return enc(percent, UnitTag.Percent)
  const calc: CalcValue = Object.freeze({ k: ValueKind.Calc, percent: percent, points: points })
  return enc(calc)
}

/** `borderRadius: '10px / 20px'` and `borderTopLeftRadius: '10px 20px'`: the web draws an ellipse, the renderer has one radius per corner. */
export function ellipticalRadius(property: string, value: unknown): never {
  throw new StyleDiagnostic(
    DiagnosticCode.UnsupportedValue,
    `\`${property}: ${show(value)}\` is not supported. Elliptical radii (a horizontal and a vertical radius per corner) are not supported; give each corner one radius, as in \`'10px'\`.`,
    { property: property },
  )
}

function supportedLengths(spec: LengthSpec): string {
  const units = `Supported units: ${spec.units.join(', ')}.`
  const keywords = spec.keywords.length > 0 ? ` Supported keywords: ${spec.keywords.join(', ')}.` : ''
  return `${units}${keywords}`
}

function normalizeLength(context: Context, spec: LengthSpec, value: unknown, lenient: boolean): EncodedValue {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return invalid(context, value, 'It must be a finite number.')
    if (value < 0 && !lenient && !allowsNegative(context.entry)) return invalid(context, value, 'It cannot be negative.')
    return enc(value, spec.unitless ? UnitTag.Unitless : UnitTag.Points)
  }
  if (typeof value !== 'string') return invalid(context, value, 'It must be a number or a string with a unit.')
  const text = value.trim()
  if ((spec.keywords as readonly string[]).includes(text)) {
    const keyword = encodeKeyword(context.slotId, text)
    if (keyword !== undefined) return keyword
  }
  const calc = /^calc\((.*)\)$/is.exec(text)
  if (calc !== null) {
    if (!spec.calc) return unsupported(context, value, `calc() is not supported for ${context.property}. ${supportedLengths(spec)}`)
    return parseCalc(context, value, calc[1] ?? '')
  }
  if (/Radius$/.test(context.entry.name) && (text.includes('/') || splitTopLevel(text, ' ').length > 1)) return ellipticalRadius(context.property, value)
  const dimension = parseDimension(text)
  if (dimension === undefined) {
    return unsupported(context, value, supportedLengths(spec))
  }
  if (!isLengthUnit(dimension.unit) || !(spec.units as readonly string[]).includes(dimension.unit)) {
    return unsupported(context, value, supportedLengths(spec))
  }
  if (dimension.value < 0 && !lenient && !allowsNegative(context.entry)) return invalid(context, value, 'It cannot be negative.')
  return enc(dimension.value, unitTagOf(dimension.unit))
}

//#endregion

//#region simple encodings

function normalizeEnum(context: Context, spec: EnumSpec, value: unknown): EncodedValue {
  if (typeof value === 'string') {
    const keyword = encodeKeyword(context.slotId, value)
    if (keyword !== undefined) return keyword
  }
  const reserved: readonly string[] = spec.reserved
  const supported = [...spec.values.filter((candidate) => !reserved.includes(candidate)), ...Object.keys(spec.aliases)]
  if (typeof value !== 'string') return unsupported(context, value, `Supported values: ${supported.join(', ')}.`)
  const near = closest(value, supported)
  return unsupported(context, value, `Supported values: ${supported.join(', ')}.${near === undefined ? '' : ` Did you mean '${near}'?`}`)
}

function normalizeNumber(context: Context, min: number | null, max: number | null, integer: boolean, value: unknown, lenient: boolean): EncodedValue {
  if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(context, value, 'It must be a number.')
  if (lenient) return enc(value)
  if (integer && !Number.isInteger(value)) return invalid(context, value, 'It must be an integer.')
  if ((min !== null && value < min) || (max !== null && value > max)) {
    const range = min !== null && max !== null ? `between ${min} and ${max}` : min !== null ? `at least ${min}` : `at most ${max}`
    return invalid(context, value, `It must be ${range}.`)
  }
  return enc(value)
}

const COLOR_HINT = 'Use #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), a CSS colour name, transparent or currentcolor.'

function normalizeColor(context: Context, value: unknown, lenient: boolean): EncodedValue {
  // the runtime fallback of a dynamic rule parses a colour the way the compiled function does
  if (lenient && typeof value === 'string') return enc(compileColorArgument(value))
  if (typeof value !== 'string') return invalid(context, value, `It must be a colour string. ${COLOR_HINT}`)
  const parsed = parseColor(value)
  if (parsed === undefined) {
    const fn = /^([a-z]+)\(/i.exec(value.trim())
    const reason = fn !== null && !['rgb', 'rgba', 'hsl', 'hsla'].includes((fn[1] ?? '').toLowerCase()) ? `${fn[1]}() is not supported. ${COLOR_HINT}` : `It is not a colour. ${COLOR_HINT}`
    return invalid(context, value, reason)
  }
  return enc(parsed)
}

function normalizeFontWeight(context: Context, value: unknown): EncodedValue {
  if (value === 'normal') return enc(400)
  if (value === 'bold') return enc(700)
  const number = typeof value === 'string' ? parseNumberToken(value.trim()) : value
  if (typeof number !== 'number' || !Number.isFinite(number)) return unsupported(context, value, 'Supported values: normal, bold, or a number from 1 to 1000.')
  if (number < 1 || number > 1000) return invalid(context, value, 'A font weight is from 1 to 1000.')
  return enc(number)
}

function normalizeAspectRatio(context: Context, value: unknown): EncodedValue {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return invalid(context, value, 'It must be greater than 0.')
    return enc(value)
  }
  if (typeof value === 'string') {
    const ratio = /^\s*(\S+?)\s*\/\s*(\S+?)\s*$/.exec(value)
    const width = ratio === null ? parseNumberToken(value.trim()) : parseNumberToken(ratio[1] ?? '')
    const height = ratio === null ? 1 : parseNumberToken(ratio[2] ?? '')
    if (width !== undefined && height !== undefined && width > 0 && height > 0) return enc(width / height)
  }
  return unsupported(context, value, 'Write a number, or a ratio such as `16 / 9`. `auto` is not supported.')
}

function normalizeFlags(context: Context, none: string, flags: readonly string[], value: unknown): EncodedValue {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === none) return enc(0)
  let bits = 0
  const words = text === '' ? [] : text.split(/\s+/)
  for (const word of words) {
    const index = flags.indexOf(word)
    if (index === -1) return unsupported(context, value, `Supported values: ${[none, ...flags].join(', ')}, or ${flags.join(' ')} together.`)
    bits |= 1 << index
  }
  if (words.length === 0) return unsupported(context, value, `Supported values: ${[none, ...flags].join(', ')}.`)
  return enc(bits)
}

function normalizeTimes(context: Context, value: unknown, list: boolean, allowNegative: boolean): EncodedValue {
  if (typeof value !== 'string') return invalid(context, value, "It must be a time string such as '200ms' or '0.2s'.")
  const parts = splitTopLevel(value, ',')
  if (!list && parts.length !== 1) return unsupported(context, value, `${context.property} takes one time.`)
  const times: number[] = []
  for (const part of parts) {
    const time = parseTime(part)
    if (time === undefined) return invalid(context, value, `\`${part}\` is not a time. Write '200ms' or '0.2s'.`)
    if (time < 0 && !allowNegative) return invalid(context, value, 'It cannot be negative.')
    times.push(time)
  }
  return enc(list ? times : times[0])
}

function normalizeEasings(context: Context, value: unknown, list: boolean): EncodedValue {
  if (typeof value !== 'string') return invalid(context, value, 'It must be an easing string.')
  const parts = splitTopLevel(value, ',')
  if (!list && parts.length !== 1) return unsupported(context, value, `${context.property} takes one easing.`)
  const easings = parts.map((part) => {
    const easing = parseEasing(context.property, part)
    if (easing === undefined) return unsupported(context, value, `\`${part}\` is not an easing. Supported: linear, ease, ease-in, ease-out, ease-in-out, cubic-bezier(x1, y1, x2, y2).`)
    return easing
  })
  return enc(list ? easings : easings[0])
}

//#endregion

//#region dynamic values

function dynamicNumber(context: Context, value: DynamicValue): string {
  if (value.type.kind !== 'number') {
    return invalid(context, '<parameter>', `The parameter is not a number (it is ${value.type.kind === 'keywords' ? 'a keyword type' : value.type.kind}), so it cannot be the value of ${context.property}.`)
  }
  return value.code
}

/** The template as text with placeholders, and the holes in the order of their placeholders. */
export function templateText(template: DynamicTemplate): string {
  let text = template.quasis[0] ?? ''
  for (const [index] of template.holes.entries()) text += placeholder(index) + (template.quasis[index + 1] ?? '')
  return text
}

const SHOW_HOLES = new RegExp(`${HOLE_START}\\d+${HOLE_END}`, 'g')

/** The one place a dynamic value becomes a `Computed`, for one property. */
function normalizeDynamic(context: Context, value: DynamicValue | DynamicTemplate, options: { readonly inDynamicRule?: boolean } | undefined): EncodedValue {
  const spec = context.entry.value
  if (value instanceof DynamicTemplate) {
    const text = templateText(value)
    switch (spec.enc) {
      case 'length': {
        const quantity = quantityOf(text, value.holes)
        if (quantity?.hole === undefined) return unsupported(context, text.replace(SHOW_HOLES, '${...}'), 'In a dynamic rule a template is a parameter followed by a unit: `${w}%`.')
        if (quantity.unit === '' || !isLengthUnit(quantity.unit) || !(spec.units as readonly string[]).includes(quantity.unit)) {
          return unsupported(context, text.replace(SHOW_HOLES, '${...}'), supportedLengths(spec))
        }
        return enc(new Computed(dynamicNumber(context, quantity.hole)), unitTagOf(quantity.unit))
      }
      case 'transform': {
        const result = parseTransform(context.property, text, value.holes, options?.inDynamicRule === true ? { noMatrix: true } : undefined)
        if (result instanceof Computed) return enc(result)
        return enc(result)
      }
      default:
        return throwDynamic(context, 'A template with parameters can be the value of a length, a shorthand or a transform.')
    }
  }
  switch (spec.enc) {
    case 'length':
      if (value.type.kind === 'number') {
        return enc(new Computed(value.code), spec.unitless ? UnitTag.Unitless : UnitTag.Points)
      }
      return throwDynamic(context, 'A length parameter must be a number. Use a template with a unit for percentages: `${w}%`.')
    case 'number':
    case 'z-index':
    case 'font-weight':
    case 'aspect-ratio':
      return enc(new Computed(dynamicNumber(context, value)))
    case 'color':
      if (value.type.kind !== 'color') return throwDynamic(context, 'A colour parameter must have the type `Color`.')
      return enc(new Computed(`__nsd_compileColorArgument(${value.code})`, ['compileColorArgument']))
    case 'string':
      if (value.type.kind !== 'string') return throwDynamic(context, 'A parameter for this property must be a string.')
      return enc(new Computed(value.code))
    case 'enum': {
      if (value.type.kind !== 'keywords') return throwDynamic(context, 'A parameter for a keyword property must be typed as a union of string literals.')
      let code = 'NaN'
      for (const member of [...value.type.members].reverse()) {
        const encoded = encodeKeyword(context.slotId, member)
        if (encoded === undefined) return normalizeEnum(context, spec, member)
        code = `${value.code}===${JSON.stringify(member)}?${String(encoded.value)}:${code}`
      }
      return enc(new Computed(code))
    }
    case 'time':
    case 'time-list':
    case 'easing':
    case 'easing-list':
    case 'transition-property':
    case 'shadow-list':
    case 'gradient':
    case 'keyframes':
    case 'transform-origin':
    case 'flags':
    case 'iteration-count':
    case 'transform':
      return throwDynamic(context, `A parameter cannot be the value of ${context.property}.`)
  }
}

function throwDynamic(context: Context, reason: string): never {
  throw new StyleDiagnostic(DiagnosticCode.InvalidDynamicRule, `\`${context.property}\` cannot use a parameter this way. ${reason}`, { property: context.property })
}

//#endregion

/**
 * One authored value to its encoding for the slot `slotId` (the property is named `property` in
 * messages, which is how the author wrote it, possibly a shorthand). `null` is not handled here.
 * `NaN` is a valid result: the keyword that means no value.
 */
export function normalizeValue(slotId: number, property: string, value: unknown, options?: { readonly lenient?: boolean; readonly inDynamicRule?: boolean }): EncodedValue {
  const entry = slotEntry(slotId)
  if (entry === undefined) throw new Error(`nitro-strict-dom: unknown slot ${slotId}`)
  const context: Context = { property: property, slotId: slotId, entry: entry }
  if (value instanceof DynamicValue || value instanceof DynamicTemplate) return normalizeDynamic(context, value, options)
  const spec = entry.value
  switch (spec.enc) {
    case 'length':
      return normalizeLength(context, spec, value, options?.lenient === true)
    case 'number':
      return normalizeNumber(context, spec.min, spec.max, spec.integer, value, options?.lenient === true)
    case 'iteration-count':
      if (value === 'infinite') return enc(Infinity)
      return normalizeNumber(context, 0, null, false, value, options?.lenient === true)
    case 'z-index':
      if (value === 'auto') return enc(Number.NaN)
      return normalizeNumber(context, null, null, true, value, options?.lenient === true)
    case 'color':
      return normalizeColor(context, value, options?.lenient === true)
    case 'enum':
      return normalizeEnum(context, spec, value)
    case 'flags':
      return normalizeFlags(context, spec.none, spec.flags, value)
    case 'string':
      if (typeof value !== 'string' || value.trim() === '') return invalid(context, value, 'It must be a non-empty string.')
      return enc(value)
    case 'font-weight':
      return normalizeFontWeight(context, value)
    case 'aspect-ratio':
      return normalizeAspectRatio(context, value)
    case 'time-list':
      return normalizeTimes(context, value, true, context.entry.name === 'transitionDelay')
    case 'time':
      return normalizeTimes(context, value, false, context.entry.name === 'animationDelay')
    case 'easing-list':
      return normalizeEasings(context, value, true)
    case 'easing':
      return normalizeEasings(context, value, false)
    case 'transition-property':
      if (typeof value !== 'string') return invalid(context, value, "It must be a string: 'all', 'none' or a list of property names.")
      return enc(parseTransitionProperty(property, value))
    case 'shadow-list':
      if (typeof value !== 'string') return invalid(context, value, 'It must be a shadow string.')
      return enc(parseShadowList(property, value, { box: context.entry.name === 'boxShadow', max: spec.max }))
    case 'transform':
      if (typeof value !== 'string') return invalid(context, value, 'It must be a transform string.')
      return enc(parseTransform(property, value, [], options?.inDynamicRule === true ? { noMatrix: true } : undefined))
    case 'transform-origin':
      if (typeof value !== 'string') return invalid(context, value, 'It must be a string.')
      return enc(parseTransformOrigin(property, value))
    case 'gradient':
      if (typeof value !== 'string') return invalid(context, value, 'It must be a gradient string.')
      return enc(parseGradient(property, value))
    case 'keyframes': {
      if (value === 'none') return enc(Number.NaN)
      const frames = value as Partial<CompiledKeyframes> | null
      if (typeof frames === 'object' && frames !== null && frames.k === ValueKind.Keyframes) return enc(frames)
      return unsupported(context, value, "Use the result of css.keyframes(...), or 'none'.")
    }
  }
}

/** The values of a shorthand text split into terms: `'8px 16px'` is two. Holes stay as placeholders in the terms. */
export function splitShorthand(text: string): string[] {
  return splitTopLevel(text, ' ')
}

