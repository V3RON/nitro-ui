import { MediaFeature, MediaInput, MediaOp, type MediaAlternative, type MediaFeatureId, type MediaOpId, type MediaQuery, type MediaTerm } from '../shared/format'
import { DiagnosticCode, StyleDiagnostic } from './diagnostics'
import { hash32 } from './hash'
import { parseDimension, parseNumberToken, splitTopLevel } from './lexical'

/**
 * Media queries of spec 11 to the `MediaQuery` of format.ts. One implementation, so the same
 * query text is the same id in every file and on both platforms. The supported set is the v1
 * one: `width`, `height` (with `min-`, `max-` and range syntax), `aspect-ratio`, `orientation`,
 * `prefers-color-scheme`, `prefers-reduced-motion`, `hover` and `pointer`, joined by `and`,
 * comma lists for "or", a leading `not`, and the media types `all` and `screen`.
 */

const FEATURES: Readonly<Record<string, { readonly id: MediaFeatureId; readonly input: number }>> = {
  width: { id: MediaFeature.Width, input: MediaInput.Size },
  height: { id: MediaFeature.Height, input: MediaInput.Size },
  'aspect-ratio': { id: MediaFeature.AspectRatio, input: MediaInput.Size },
  orientation: { id: MediaFeature.Orientation, input: MediaInput.Size },
  'prefers-color-scheme': { id: MediaFeature.PrefersColorScheme, input: MediaInput.ColorScheme },
  'prefers-reduced-motion': { id: MediaFeature.PrefersReducedMotion, input: MediaInput.ReducedMotion },
  hover: { id: MediaFeature.Hover, input: MediaInput.Pointer },
  pointer: { id: MediaFeature.Pointer, input: MediaInput.Pointer },
}

const KEYWORDS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  orientation: { portrait: 0, landscape: 1 },
  'prefers-color-scheme': { light: 0, dark: 1 },
  'prefers-reduced-motion': { 'no-preference': 0, reduce: 1 },
  hover: { none: 0, hover: 1 },
  pointer: { none: 0, coarse: 1, fine: 2 },
}

const SUPPORTED_FEATURES = [
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'aspect-ratio',
  'min-aspect-ratio',
  'max-aspect-ratio',
  'orientation',
  'prefers-color-scheme',
  'prefers-reduced-motion',
  'hover',
  'pointer',
]

function fail(text: string, reason: string): never {
  throw new StyleDiagnostic(DiagnosticCode.InvalidMediaQuery, `\`@media ${text}\` is not supported: ${reason}`)
}

function featureValue(text: string, name: string, raw: string): number {
  const keywords = KEYWORDS[name]
  if (keywords !== undefined) {
    const value = keywords[raw.toLowerCase()]
    if (value === undefined) fail(text, `\`${name}\` takes ${Object.keys(keywords).join(', ')}, not \`${raw}\`.`)
    return value
  }
  if (name === 'aspect-ratio') {
    const ratio = /^(\S+)\s*\/\s*(\S+)$/.exec(raw)
    const width = ratio === null ? parseNumberToken(raw) : parseNumberToken(ratio[1] ?? '')
    const height = ratio === null ? 1 : parseNumberToken(ratio[2] ?? '')
    if (width === undefined || height === undefined || height <= 0 || width < 0) fail(text, `\`${raw}\` is not an aspect ratio (use \`16 / 9\` or a number).`)
    return width / height
  }
  const dimension = parseDimension(raw)
  if (dimension === undefined) fail(text, `\`${raw}\` is not a length.`)
  if (dimension.unit === 'px') return dimension.value
  if (dimension.unit === 'em' || dimension.unit === 'rem') return dimension.value * 16
  return fail(text, `\`${raw}\` has a unit that media queries do not support here. Use px, em or rem.`)
}

const COMPARATORS: Readonly<Record<string, MediaOpId>> = { '>=': MediaOp.Ge, '>': MediaOp.Gt, '<=': MediaOp.Le, '<': MediaOp.Lt, '=': MediaOp.Eq }
const FLIP: Readonly<Record<string, string>> = { '>=': '<=', '>': '<', '<=': '>=', '<': '>', '=': '=' }

function featureOf(text: string, name: string): { readonly id: MediaFeatureId; readonly input: number } {
  const entry = FEATURES[name]
  if (entry === undefined) fail(text, `\`${name}\` is not a supported feature. Supported: ${SUPPORTED_FEATURES.join(', ')}.`)
  return entry
}

/** One parenthesised condition to terms (a range with two comparators is two terms). */
function parseCondition(text: string, inner: string): { terms: MediaTerm[]; input: number } {
  const colon = inner.indexOf(':')
  if (colon !== -1) {
    const rawName = inner.slice(0, colon).trim().toLowerCase()
    const raw = inner.slice(colon + 1).trim()
    const prefixed = /^(min|max)-(width|height|aspect-ratio)$/.exec(rawName)
    const name = prefixed === null ? rawName : (prefixed[2] ?? rawName)
    if (prefixed === null && !(rawName in FEATURES)) featureOf(text, rawName)
    const feature = featureOf(text, name)
    const op = prefixed === null ? MediaOp.Eq : prefixed[1] === 'min' ? MediaOp.Min : MediaOp.Max
    return { terms: [{ feature: feature.id, op: op, value: featureValue(text, name, raw) }], input: feature.input }
  }
  // range syntax: `width >= 600px`, `600px <= width`, `400px <= width <= 800px`
  const range = new RegExp(`^(?:(${'[^<>=\\s]+'})\\s*(<=|>=|<|>|=)\\s*)?([a-z-]+)(?:\\s*(<=|>=|<|>|=)\\s*(${'[^<>=\\s]+'}))?$`, 'i').exec(inner.trim())
  if (range === null) fail(text, `\`(${inner})\` is not a media condition.`)
  const [, left, leftOperator, rawName, rightOperator, right] = range
  const name = (rawName ?? '').toLowerCase()
  if (left === undefined && right === undefined) {
    // boolean form: `(hover)` is "not none"
    const feature = featureOf(text, name)
    if (name !== 'hover' && name !== 'pointer' && name !== 'width' && name !== 'height') fail(text, `\`(${name})\` has no boolean form here. Write \`(${name}: value)\`.`)
    return { terms: [{ feature: feature.id, op: MediaOp.Gt, value: 0 }], input: feature.input }
  }
  const feature = featureOf(text, name)
  if (name !== 'width' && name !== 'height' && name !== 'aspect-ratio') fail(text, `Range syntax works for width, height and aspect-ratio, not \`${name}\`.`)
  const terms: MediaTerm[] = []
  if (left !== undefined && leftOperator !== undefined) {
    terms.push({ feature: feature.id, op: COMPARATORS[FLIP[leftOperator] ?? '='] ?? MediaOp.Eq, value: featureValue(text, name, left) })
  }
  if (right !== undefined && rightOperator !== undefined) {
    terms.push({ feature: feature.id, op: COMPARATORS[rightOperator] ?? MediaOp.Eq, value: featureValue(text, name, right) })
  }
  return { terms: terms, input: feature.input }
}

function parseAlternative(text: string, source: string): { alternative: MediaAlternative; input: number } {
  let rest = source.trim()
  let not = false
  const lead = /^(not|only)\s+/i.exec(rest)
  if (lead !== null) {
    not = (lead[1] ?? '').toLowerCase() === 'not'
    rest = rest.slice(lead[0].length)
  }
  const type = /^(all|screen|print|speech)\b\s*(and\b\s*)?/i.exec(rest)
  if (type !== null) {
    const name = (type[1] ?? '').toLowerCase()
    if (name === 'print' || name === 'speech') fail(text, `the media type \`${name}\` does not exist on a device screen.`)
    rest = rest.slice(type[0].length)
  }
  const terms: MediaTerm[] = []
  let input = 0
  // conditions are parenthesised groups joined by `and`
  const groups: string[] = []
  let depth = 0
  let start = -1
  for (let index = 0; index < rest.length; index++) {
    const char = rest[index]
    if (char === '(') {
      if (depth === 0) start = index + 1
      depth++
    } else if (char === ')') {
      depth--
      if (depth === 0 && start !== -1) groups.push(rest.slice(start, index))
      if (depth < 0) fail(text, 'unbalanced parentheses.')
    }
  }
  if (depth !== 0) fail(text, 'unbalanced parentheses.')
  const without = rest.replace(/\([^()]*\)/g, ' ').replace(/\band\b/gi, ' ').trim()
  if (without !== '') fail(text, `\`${without}\` is not part of a supported query. Join parenthesised conditions with \`and\`.`)
  for (const group of groups) {
    const parsed = parseCondition(text, group)
    terms.push(...parsed.terms)
    input |= parsed.input
  }
  if (terms.length === 0 && type === null) fail(text, 'it has no condition.')
  return { alternative: { not: not, terms: terms }, input: input }
}

function featureName(term: MediaTerm): string {
  return Object.keys(MediaFeature).find((key) => MediaFeature[key as keyof typeof MediaFeature] === term.feature) ?? String(term.feature)
}

/** `min-width` and `>=` are the same comparison, `max-width` and `<=` too. */
function canonicalOp(op: MediaOpId): MediaOpId {
  return op === MediaOp.Min ? MediaOp.Ge : op === MediaOp.Max ? MediaOp.Le : op
}

/** The text a query hashes to: the same for different spellings of one query. */
function canonicalText(alternatives: readonly MediaAlternative[]): string {
  return alternatives
    .map((alternative) => `${alternative.not ? 'not ' : ''}${alternative.terms.map((term) => `(${featureName(term)} ${canonicalOp(term.op)} ${term.value})`).join(' and ')}`)
    .join(', ')
}

const cache = new Map<string, MediaQuery>()

function build(alternatives: readonly MediaAlternative[], inputs: number, debugName: string | undefined): MediaQuery {
  const id = hash32(canonicalText(alternatives))
  return Object.freeze({
    id: id,
    inputs: inputs,
    alternatives: Object.freeze(alternatives.map((alternative) => Object.freeze({ not: alternative.not, terms: Object.freeze([...alternative.terms]) }))),
    ...(debugName === undefined ? {} : { debugName: debugName }),
  })
}

/**
 * Parses the text after `@media`. Throws `StyleDiagnostic` (NSD1005). Equal queries return the
 * same frozen object within one process.
 */
export function parseMediaQuery(text: string, options?: { readonly debugName?: boolean }): MediaQuery {
  const trimmed = text.trim()
  const key = `${options?.debugName === true ? 'd' : 'p'}|${trimmed}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  if (trimmed === '') fail(text, 'the query is empty.')
  const alternatives: MediaAlternative[] = []
  let inputs = 0
  for (const part of splitTopLevel(trimmed, ',')) {
    const parsed = parseAlternative(trimmed, part)
    alternatives.push(parsed.alternative)
    inputs |= parsed.input
  }
  const query = build(alternatives, inputs, options?.debugName === true ? trimmed : undefined)
  cache.set(key, query)
  return query
}

/**
 * `outer and inner`, for a media condition nested in another. Alternatives multiply out; a `not`
 * alternative cannot be combined and is an error.
 */
export function andMediaQueries(outer: MediaQuery, inner: MediaQuery): MediaQuery {
  const alternatives: MediaAlternative[] = []
  for (const first of outer.alternatives) {
    for (const second of inner.alternatives) {
      if (first.not || second.not) {
        throw new StyleDiagnostic(DiagnosticCode.InvalidMediaQuery, 'A `not` media query cannot be nested in another media query. Write the combined condition without `not`.')
      }
      alternatives.push({ not: false, terms: [...first.terms, ...second.terms] })
    }
  }
  const debugName = outer.debugName !== undefined && inner.debugName !== undefined ? `${outer.debugName} and ${inner.debugName}` : undefined
  return build(alternatives, outer.inputs | inner.inputs, debugName)
}

