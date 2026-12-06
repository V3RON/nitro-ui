import { TransformOp, UnitTag, ValueKind, type MatrixValue, type TransformOperation, type TransformOriginValue, type TransformValue, type UnitTagValue } from '../shared/format'
import { Computed, DynamicValue } from './dynamic-values'
import { DiagnosticCode, StyleDiagnostic } from './diagnostics'
import { isLengthUnit, parseDimension, parseNumberToken, splitTopLevel, unitTagOf } from './lexical'
import { serialize } from './serialize'

/**
 * `transform` and `transformOrigin`. A transform list whose operations are all constant, with
 * `px` translations, is multiplied out into one `MatrixValue` at build time. A list with percent,
 * `em`, `rem` or viewport translations stays a `TransformValue` (the runtime resolves those units
 * against the element). A list with a dynamic argument is a `Computed` that builds the
 * `TransformValue` per call.
 *
 * Placeholders: a template literal's holes are written into the text as `\u0001<index>\u0002`
 * before parsing, and `holes[index]` is the `DynamicValue` that stands there.
 */

export const HOLE_START = '\u0001'
export const HOLE_END = '\u0002'

export function placeholder(index: number): string {
  return `${HOLE_START}${index}${HOLE_END}`
}

const HOLE = new RegExp(`^${HOLE_START}(\\d+)${HOLE_END}([a-zA-Z%]*)$`)

/** A number with a unit, constant or with a hole in the number's place. */
export interface Quantity {
  readonly value: number
  readonly hole: DynamicValue | undefined
  /** Lower case, `''` for a plain number. */
  readonly unit: string
}

/** `12px`, `1.5`, `45deg`, `${x}px`: or `undefined` when the text is none of those. */
export function quantityOf(text: string, holes: readonly DynamicValue[]): Quantity | undefined {
  const hole = HOLE.exec(text)
  if (hole !== null) {
    const found = holes[Number(hole[1])]
    return found === undefined ? undefined : { value: 0, hole: found, unit: (hole[2] ?? '').toLowerCase() }
  }
  const plain = parseNumberToken(text)
  if (plain !== undefined) return { value: plain, hole: undefined, unit: '' }
  const dimension = parseDimension(text)
  if (dimension !== undefined) return { value: dimension.value, hole: undefined, unit: dimension.unit }
  return undefined
}

type Num = number | Computed

function fail(property: string, text: string, reason: string): never {
  throw new StyleDiagnostic(DiagnosticCode.UnsupportedValue, `\`${property}: '${text.replace(new RegExp(`${HOLE_START}\\d+${HOLE_END}`, 'g'), '${...}')}'\` is not supported. ${reason}`, { property: property })
}

function holeNumber(hole: DynamicValue, property: string, text: string): void {
  if (hole.type.kind !== 'number') fail(property, text, 'Only number parameters can be used in a transform.')
}

const ANGLE_DEGREES: Readonly<Record<string, number>> = { deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 }

function angle(quantity: Quantity | undefined, property: string, text: string): Num {
  if (quantity === undefined) return fail(property, text, 'Angles are numbers with a unit: deg, rad, grad or turn.')
  if (quantity.hole === undefined && quantity.unit === '' && quantity.value === 0) return 0
  const factor = ANGLE_DEGREES[quantity.unit]
  if (factor === undefined) return fail(property, text, 'Angles are numbers with a unit: deg, rad, grad or turn.')
  if (quantity.hole !== undefined) {
    holeNumber(quantity.hole, property, text)
    return new Computed(factor === 1 ? quantity.hole.code : `(${quantity.hole.code})*${factor}`)
  }
  return quantity.value * factor
}

function scalar(quantity: Quantity | undefined, property: string, text: string): Num {
  if (quantity === undefined || quantity.unit !== '') return fail(property, text, 'scale() and matrix() take plain numbers.')
  if (quantity.hole !== undefined) {
    holeNumber(quantity.hole, property, text)
    return new Computed(quantity.hole.code)
  }
  return quantity.value
}

interface Length {
  readonly value: Num
  readonly unit: UnitTagValue
}

function lengthOf(quantity: Quantity | undefined, property: string, text: string): Length {
  if (quantity === undefined) return fail(property, text, 'translate() takes lengths: px, %, rem, em, vw, vh, vmin or vmax.')
  const unit = quantity.unit === '' ? (quantity.hole === undefined && quantity.value === 0 ? 'px' : '') : quantity.unit
  if (!isLengthUnit(unit)) return fail(property, text, 'translate() takes lengths: px, %, rem, em, vw, vh, vmin or vmax.')
  if (quantity.hole !== undefined) {
    holeNumber(quantity.hole, property, text)
    return { value: new Computed(quantity.hole.code), unit: unitTagOf(unit) }
  }
  return { value: quantity.value, unit: unitTagOf(unit) }
}

function operation(op: (typeof TransformOp)[keyof typeof TransformOp], x: Num, y: Num, xUnit: UnitTagValue = UnitTag.Points, yUnit: UnitTagValue = UnitTag.Points, m?: readonly Num[]): Record<string, unknown> {
  return { op: op, x: x, y: y, xUnit: xUnit, yUnit: yUnit, ...(m === undefined ? {} : { m: m }) }
}

type Matrix = readonly [number, number, number, number, number, number]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ]
}

function clean(value: number): number {
  const rounded = Math.round(value * 1e9) / 1e9
  return Object.is(rounded, -0) ? 0 : rounded
}

function matrixOfOperation(op: Record<string, unknown>): Matrix {
  const x = op.x as number
  const y = op.y as number
  switch (op.op) {
    case TransformOp.Translate:
      return [1, 0, 0, 1, x, y]
    case TransformOp.Scale:
      return [x, 0, 0, y, 0, 0]
    case TransformOp.Rotate: {
      const radians = (x * Math.PI) / 180
      return [Math.cos(radians), Math.sin(radians), -Math.sin(radians), Math.cos(radians), 0, 0]
    }
    case TransformOp.Skew:
      return [1, Math.tan((y * Math.PI) / 180), Math.tan((x * Math.PI) / 180), 1, 0, 0]
    default:
      return (op.m as Matrix | undefined) ?? IDENTITY
  }
}

/**
 * Parses a transform. `text` may contain placeholders for `holes`. Returns `NaN` for `none`.
 * Throws `StyleDiagnostic` (NSD1002) for what v1 does not support (3D functions, `perspective`).
 */
export function parseTransform(property: string, text: string, holes: readonly DynamicValue[] = [], options?: { readonly noMatrix?: boolean }): MatrixValue | TransformValue | Computed | number {
  const trimmed = text.trim()
  if (trimmed === 'none') return Number.NaN
  const operations: Record<string, unknown>[] = []
  let rest = trimmed
  while (rest !== '') {
    const match = /^([a-zA-Z0-9]+)\(([^()]*)\)\s*/.exec(rest)
    if (match === null) return fail(property, text, 'Write transforms as a list of functions: translate, scale, rotate, skew, matrix.')
    rest = rest.slice(match[0].length)
    const name = match[1] ?? ''
    const args = splitTopLevel(match[2] ?? '', ',').map((part) => part.trim())
    const flat = args.length === 1 ? splitTopLevel(args[0] ?? '', ' ') : args
    const q = (index: number): Quantity | undefined => {
      const arg = flat[index]
      return arg === undefined ? undefined : quantityOf(arg, holes)
    }
    const count = (min: number, max: number): void => {
      if (flat.length < min || flat.length > max) fail(property, text, `${name}() takes ${min === max ? min : `${min} to ${max}`} argument${max === 1 ? '' : 's'}.`)
    }
    switch (name) {
      case 'translate': {
        count(1, 2)
        const x = lengthOf(q(0), property, text)
        const y = flat.length === 2 ? lengthOf(q(1), property, text) : { value: 0, unit: UnitTag.Points }
        operations.push(operation(TransformOp.Translate, x.value, y.value, x.unit, y.unit))
        break
      }
      case 'translateX': {
        count(1, 1)
        const x = lengthOf(q(0), property, text)
        operations.push(operation(TransformOp.Translate, x.value, 0, x.unit, UnitTag.Points))
        break
      }
      case 'translateY': {
        count(1, 1)
        const y = lengthOf(q(0), property, text)
        operations.push(operation(TransformOp.Translate, 0, y.value, UnitTag.Points, y.unit))
        break
      }
      case 'scale': {
        count(1, 2)
        const x = scalar(q(0), property, text)
        operations.push(operation(TransformOp.Scale, x, flat.length === 2 ? scalar(q(1), property, text) : x))
        break
      }
      case 'scaleX':
        count(1, 1)
        operations.push(operation(TransformOp.Scale, scalar(q(0), property, text), 1))
        break
      case 'scaleY':
        count(1, 1)
        operations.push(operation(TransformOp.Scale, 1, scalar(q(0), property, text)))
        break
      case 'rotate':
        count(1, 1)
        operations.push(operation(TransformOp.Rotate, angle(q(0), property, text), 0))
        break
      case 'skew':
        count(1, 2)
        operations.push(operation(TransformOp.Skew, angle(q(0), property, text), flat.length === 2 ? angle(q(1), property, text) : 0))
        break
      case 'skewX':
        count(1, 1)
        operations.push(operation(TransformOp.Skew, angle(q(0), property, text), 0))
        break
      case 'skewY':
        count(1, 1)
        operations.push(operation(TransformOp.Skew, 0, angle(q(0), property, text)))
        break
      case 'matrix': {
        count(6, 6)
        const m = flat.map((_, index) => scalar(q(index), property, text))
        operations.push(operation(TransformOp.Matrix, 0, 0, UnitTag.Points, UnitTag.Points, m))
        break
      }
      default:
        return fail(property, text, `${name}() is not supported. Supported: translate, translateX, translateY, scale, scaleX, scaleY, rotate, skew, skewX, skewY, matrix.`)
    }
  }
  if (operations.length === 0) return fail(property, text, 'The list is empty.')
  if (containsComputed(operations)) {
    return new Computed(serialize({ k: ValueKind.Transform, ops: operations }))
  }
  const constant = operations.every((op) => op.xUnit === UnitTag.Points && op.yUnit === UnitTag.Points)
  if (constant && options?.noMatrix !== true) {
    let matrix: Matrix = IDENTITY
    for (const op of operations) matrix = multiply(matrix, matrixOfOperation(op))
    return Object.freeze({ k: ValueKind.Matrix, m: Object.freeze(matrix.map(clean)) as unknown as MatrixValue['m'] })
  }
  return Object.freeze({
    k: ValueKind.Transform,
    ops: Object.freeze(
      operations.map((op) => Object.freeze({ ...op, ...(op.m === undefined ? {} : { m: op.m }) })),
    ) as unknown as TransformValue['ops'],
  } satisfies { k: typeof ValueKind.Transform; ops: readonly TransformOperation[] })
}

function containsComputed(value: unknown): boolean {
  if (value instanceof Computed) return true
  if (Array.isArray(value)) return value.some(containsComputed)
  if (typeof value === 'object' && value !== null) return Object.values(value).some(containsComputed)
  return false
}

const ORIGIN_KEYWORDS: Readonly<Record<string, { readonly percent: number; readonly axis: 'x' | 'y' | 'both' }>> = {
  left: { percent: 0, axis: 'x' },
  right: { percent: 100, axis: 'x' },
  top: { percent: 0, axis: 'y' },
  bottom: { percent: 100, axis: 'y' },
  center: { percent: 50, axis: 'both' },
}

/** `transformOrigin`: one or two of `left`, `center`, `right`, `top`, `bottom`, lengths and percentages. No z offset. */
export function parseTransformOrigin(property: string, text: string): TransformOriginValue {
  const parts = splitTopLevel(text.trim(), ' ')
  if (parts.length < 1 || parts.length > 2) return fail(property, text, 'transformOrigin takes one or two values (a third, the z offset, is not supported).')
  const resolve = (part: string): { value: number; unit: UnitTagValue; axis: 'x' | 'y' | 'both' } => {
    const keyword = ORIGIN_KEYWORDS[part]
    if (keyword !== undefined) return { value: keyword.percent, unit: UnitTag.Percent, axis: keyword.axis }
    const dimension = parseDimension(part)
    if (dimension === undefined || !isLengthUnit(dimension.unit)) return fail(property, text, 'Use left, center, right, top, bottom, or a length or percentage.')
    return { value: dimension.value, unit: unitTagOf(dimension.unit), axis: 'both' }
  }
  const first = resolve(parts[0] ?? '')
  const second = parts[1] === undefined ? { value: 50, unit: UnitTag.Percent as UnitTagValue, axis: 'both' as const } : resolve(parts[1])
  let horizontal = first
  let vertical = second
  // `top left`: the first keyword is vertical, so swap
  if (parts.length === 1) {
    if (first.axis === 'y') {
      horizontal = { value: 50, unit: UnitTag.Percent, axis: 'both' }
      vertical = first
    } else {
      vertical = { value: 50, unit: UnitTag.Percent, axis: 'both' }
    }
  } else if (first.axis === 'y' || second.axis === 'x') {
    if (first.axis === 'x' || second.axis === 'y') return fail(property, text, 'The two values are for the same axis.')
    horizontal = second
    vertical = first
  }
  return Object.freeze({ k: ValueKind.TransformOrigin, x: horizontal.value, xUnit: horizontal.unit, y: vertical.value, yUnit: vertical.unit })
}
