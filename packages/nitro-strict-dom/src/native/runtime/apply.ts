import type { NLNodeRef } from 'nitro-ui-layout'
import { setViewHidden } from 'nitro-ui-renderer'
import { SLOT_ID_MASK, UNIT_SHIFT, UnitTag } from '../../shared/format'
import type { DomElement, DomView } from './element'
import { stats, type Resolved } from './style'
import { DEFAULT_VALUE } from './tables'

/**
 * Writes resolved values to native: layout slots as C calls on the cached layout node, paint
 * slots as view setters. Nothing here parses or normalizes (the compiled format holds finished
 * values) and nothing allocates.
 *
 * The ids below are the contract's slot ids (`SLOT_TABLE` in `shared/properties.ts`), written as a
 * `const enum` so that the switch compares literals. `test/runtime/slots.test.ts` checks every
 * member against the table.
 */
export const enum Slot {
  Display = 0,
  FlexDirection = 1,
  FlexWrap = 2,
  JustifyContent = 3,
  AlignItems = 4,
  AlignSelf = 6,
  FlexGrow = 7,
  FlexShrink = 8,
  FlexBasis = 9,
  RowGap = 11,
  ColumnGap = 12,
  Width = 13,
  Height = 14,
  MinWidth = 15,
  MinHeight = 16,
  MaxWidth = 17,
  MaxHeight = 18,
  AspectRatio = 19,
  MarginTop = 20,
  MarginRight = 21,
  MarginBottom = 22,
  MarginLeft = 23,
  PaddingTop = 26,
  PaddingRight = 27,
  PaddingBottom = 28,
  PaddingLeft = 29,
  Top = 32,
  Right = 33,
  Bottom = 34,
  Left = 35,
  Position = 38,
  OverflowX = 41,
  OverflowY = 42,
  BorderTopWidth = 43,
  BorderRightWidth = 44,
  BorderBottomWidth = 45,
  BorderLeftWidth = 46,
  BorderTopColor = 49,
  BorderRightColor = 50,
  BorderBottomColor = 51,
  BorderLeftColor = 52,
  TopLeftRadius = 61,
  TopRightRadius = 62,
  BottomRightRadius = 63,
  BottomLeftRadius = 64,
  BackgroundColor = 69,
  Opacity = 72,
}

// The generated layout API types its enums as literal unions. Resolved values carry them as numbers
// that the compiler already checked, so the runtime uses the same functions with a wider signature.
interface LayoutWriter {
  NLSetWidth(node: NLNodeRef, value: number, unit: number): void
  NLSetHeight(node: NLNodeRef, value: number, unit: number): void
  NLSetMinWidth(node: NLNodeRef, value: number, unit: number): void
  NLSetMaxWidth(node: NLNodeRef, value: number, unit: number): void
  NLSetMinHeight(node: NLNodeRef, value: number, unit: number): void
  NLSetMaxHeight(node: NLNodeRef, value: number, unit: number): void
  NLSetAspectRatio(node: NLNodeRef, ratio: number): void
  NLSetMargin(node: NLNodeRef, edge: number, value: number, unit: number): void
  NLSetPadding(node: NLNodeRef, edge: number, value: number, unit: number): void
  NLSetInset(node: NLNodeRef, edge: number, value: number, unit: number): void
  NLSetRowGap(node: NLNodeRef, value: number, unit: number): void
  NLSetColumnGap(node: NLNodeRef, value: number, unit: number): void
  NLSetFlexDirection(node: NLNodeRef, value: number): void
  NLSetFlexWrap(node: NLNodeRef, value: number): void
  NLSetFlexGrow(node: NLNodeRef, value: number): void
  NLSetFlexShrink(node: NLNodeRef, value: number): void
  NLSetFlexBasis(node: NLNodeRef, points: number): void
  NLSetJustifyContent(node: NLNodeRef, value: number): void
  NLSetAlignItems(node: NLNodeRef, value: number): void
  NLSetAlignSelf(node: NLNodeRef, value: number): void
  NLSetPositionType(node: NLNodeRef, value: number): void
  NLSetOverflow(node: NLNodeRef, value: number): void
  NLSetBorder(node: NLNodeRef, edge: number, points: number): void
}

// Read at call time like the renderer does, so a test can swap the global for a counting one.
function layoutWriter(): LayoutWriter {
  return nitroLayout as unknown as LayoutWriter
}

// The layout engine's edges.
const EDGE_LEFT = 0
const EDGE_RIGHT = 1
const EDGE_TOP = 2
const EDGE_BOTTOM = 3

/** Why an element is hidden. */
export const HIDDEN_BY_REACT = 1
export const HIDDEN_BY_DISPLAY = 2

/** Hides or reveals the element's view when its set of reasons turns empty or not. */
export function setHiddenReason(element: DomElement, reason: number, on: boolean): void {
  const before = element.hiddenBy
  const after = on ? before | reason : before & ~reason
  if (after === before) return
  element.hiddenBy = after
  if (before === 0 || after === 0) setViewHidden(element.view, after !== 0)
}

function applySlot(element: DomElement, node: NLNodeRef, view: DomView, word: number, value: number): void {
  const unit = (word >> UNIT_SHIFT) & 0xf
  const layout = layoutWriter()
  // Percent is a layout unit; the keywords (auto, max-content, fit-content) are `NaN`, the engine's automatic.
  const layoutUnit = unit === UnitTag.Percent ? 1 : 0
  const length = unit >= UnitTag.Auto ? Number.NaN : value
  switch (word & SLOT_ID_MASK) {
    case Slot.Display:
      setHiddenReason(element, HIDDEN_BY_DISPLAY, value === 1)
      break
    case Slot.FlexDirection:
      layout.NLSetFlexDirection(node, value)
      break
    case Slot.FlexWrap:
      layout.NLSetFlexWrap(node, value)
      break
    case Slot.JustifyContent:
      layout.NLSetJustifyContent(node, value)
      break
    case Slot.AlignItems:
      layout.NLSetAlignItems(node, value)
      break
    case Slot.AlignSelf:
      layout.NLSetAlignSelf(node, value)
      break
    case Slot.FlexGrow:
      layout.NLSetFlexGrow(node, value)
      break
    case Slot.FlexShrink:
      layout.NLSetFlexShrink(node, value)
      break
    case Slot.FlexBasis:
      // The binding takes points only: a percent basis is the layout milestone's (07).
      layout.NLSetFlexBasis(node, layoutUnit === 0 ? length : Number.NaN)
      break
    case Slot.RowGap:
      layout.NLSetRowGap(node, value, layoutUnit)
      break
    case Slot.ColumnGap:
      layout.NLSetColumnGap(node, value, layoutUnit)
      break
    case Slot.Width:
      layout.NLSetWidth(node, length, layoutUnit)
      break
    case Slot.Height:
      layout.NLSetHeight(node, length, layoutUnit)
      break
    case Slot.MinWidth:
      layout.NLSetMinWidth(node, length, layoutUnit)
      break
    case Slot.MinHeight:
      layout.NLSetMinHeight(node, length, layoutUnit)
      break
    case Slot.MaxWidth:
      layout.NLSetMaxWidth(node, length, layoutUnit)
      break
    case Slot.MaxHeight:
      layout.NLSetMaxHeight(node, length, layoutUnit)
      break
    case Slot.AspectRatio:
      layout.NLSetAspectRatio(node, value)
      break
    case Slot.MarginTop:
      layout.NLSetMargin(node, EDGE_TOP, length, layoutUnit)
      break
    case Slot.MarginRight:
      layout.NLSetMargin(node, EDGE_RIGHT, length, layoutUnit)
      break
    case Slot.MarginBottom:
      layout.NLSetMargin(node, EDGE_BOTTOM, length, layoutUnit)
      break
    case Slot.MarginLeft:
      layout.NLSetMargin(node, EDGE_LEFT, length, layoutUnit)
      break
    case Slot.PaddingTop:
      layout.NLSetPadding(node, EDGE_TOP, length, layoutUnit)
      break
    case Slot.PaddingRight:
      layout.NLSetPadding(node, EDGE_RIGHT, length, layoutUnit)
      break
    case Slot.PaddingBottom:
      layout.NLSetPadding(node, EDGE_BOTTOM, length, layoutUnit)
      break
    case Slot.PaddingLeft:
      layout.NLSetPadding(node, EDGE_LEFT, length, layoutUnit)
      break
    case Slot.Top:
      layout.NLSetInset(node, EDGE_TOP, length, layoutUnit)
      break
    case Slot.Right:
      layout.NLSetInset(node, EDGE_RIGHT, length, layoutUnit)
      break
    case Slot.Bottom:
      layout.NLSetInset(node, EDGE_BOTTOM, length, layoutUnit)
      break
    case Slot.Left:
      layout.NLSetInset(node, EDGE_LEFT, length, layoutUnit)
      break
    case Slot.Position:
      // absolute 0, relative 1, fixed 2, sticky 3. The engine has absolute and relative; fixed and
      // sticky are the layout milestone's (07, 16) and behave as absolute and relative until then.
      layout.NLSetPositionType(node, value === 0 || value === 2 ? 0 : 1)
      break
    case Slot.BorderTopWidth:
      layout.NLSetBorder(node, EDGE_TOP, value)
      break
    case Slot.BorderRightWidth:
      layout.NLSetBorder(node, EDGE_RIGHT, value)
      break
    case Slot.BorderBottomWidth:
      layout.NLSetBorder(node, EDGE_BOTTOM, value)
      break
    case Slot.BorderLeftWidth:
      layout.NLSetBorder(node, EDGE_LEFT, value)
      break
    case Slot.BackgroundColor:
      view.setBackgroundColor(value !== value ? undefined : value)
      break
    case Slot.Opacity:
      view.opacity = value
      break
    default:
      // Border colours, radii and overflow are written as groups after the loop.
      break
  }
}

/** What `uniformValue` returns for slots that are not all equal. No width, radius or colour is negative. */
const NOT_UNIFORM = -2

/** The value of `count` consecutive slots from `first` in a resolved style when they are all equal (`NaN` for none), `NOT_UNIFORM` otherwise. A missing slot is its initial value. */
function uniformValue(resolved: Resolved, first: number, count: number): number {
  let uniform = Number.NaN
  for (let offset = 0; offset < count; offset++) {
    const id = first + offset
    let value = DEFAULT_VALUE[id] ?? 0
    const slots = resolved.slots
    for (let index = 0; index < slots.length; index++) {
      if (((slots[index] ?? 0) & SLOT_ID_MASK) === id) {
        value = resolved.values[index] ?? value
        break
      }
    }
    if (offset === 0) uniform = value
    else if (value !== uniform && !(value !== value && uniform !== uniform)) return NOT_UNIFORM
  }
  return uniform
}

function valueOf(resolved: Resolved, id: number): number {
  const slots = resolved.slots
  for (let index = 0; index < slots.length; index++) {
    if (((slots[index] ?? 0) & SLOT_ID_MASK) === id) return resolved.values[index] ?? 0
  }
  return DEFAULT_VALUE[id] ?? 0
}

/**
 * Writes `operations`, the entries that differ, to the element's layout node and view. `now` is
 * the element's whole new resolved style, which the group writes read: a border is four layout
 * edges and one uniform view border, a radius four corners and one uniform view radius, `overflow`
 * two axes and one clip. Per-side borders and per-corner radii beyond the uniform case are paint
 * (08).
 */
export function writeResolved(element: DomElement, operations: Resolved, now: Resolved): void {
  const slots = operations.slots
  const values = operations.values
  const count = slots.length
  stats.slotWrites += count
  const node = element.layoutNode
  const view = element.view
  let border = false
  let borderColor = false
  let radius = false
  let overflow = false
  for (let index = 0; index < count; index++) {
    const word = slots[index] ?? 0
    const id = word & SLOT_ID_MASK
    applySlot(element, node, view, word, values[index] ?? 0)
    if (id >= Slot.BorderTopWidth && id <= Slot.BorderLeftWidth) border = true
    else if (id >= Slot.BorderTopColor && id <= Slot.BorderLeftColor) borderColor = true
    else if (id >= Slot.TopLeftRadius && id <= Slot.BottomLeftRadius) radius = true
    else if (id === Slot.OverflowX || id === Slot.OverflowY) overflow = true
  }
  if (border) {
    const width = uniformValue(now, Slot.BorderTopWidth, 4)
    if (width !== NOT_UNIFORM) view.borderWidth = width
  }
  if (borderColor) {
    const color = uniformValue(now, Slot.BorderTopColor, 4)
    if (color !== NOT_UNIFORM) view.setBorderColor(color !== color ? undefined : color)
  }
  if (radius) {
    const value = uniformValue(now, Slot.TopLeftRadius, 4)
    if (value !== NOT_UNIFORM) view.cornerRadius = value
  }
  if (overflow) {
    // visible 0, hidden 1, scroll 2, clip 3, auto 4. As NitroUI's `layout.overflow` does, until the scroll container of 16
    // exists: scroll and auto are the engine's scroll mode (which gives the children of the node their content size on the
    // scrolled axis), hidden and clip clip, and anything but visible clips the view.
    const x = valueOf(now, Slot.OverflowX)
    const y = valueOf(now, Slot.OverflowY)
    const scrolls = x === 2 || x === 4 || y === 2 || y === 4
    const clips = x !== 0 || y !== 0
    layoutWriter().NLSetOverflow(node, scrolls ? 2 : clips ? 1 : 0)
    view.clipsToBounds = clips
  }
}
