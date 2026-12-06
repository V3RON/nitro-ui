/**
 * The property table: one entry per style property slot of the v1 surface.
 *
 * It is the single source for three things, so they cannot disagree:
 *
 * - the dense slot ids of the compiled format (`format.ts`): a slot's id is its index in
 *   `SLOT_TABLE`. Ids go into compiled output that libraries may ship, so the table is
 *   **append-only**: never reorder or remove an entry, add new ones at the end. `test/properties.test.ts`
 *   pins the ids.
 * - the style property types (`src/types/style.ts` derives each property's value type from its
 *   `value` here), so the types accept exactly what the compiler accepts.
 * - validation and `support.json` (`support.ts`).
 *
 * Adding a property is one `slot(...)` call at the end of `SLOT_TABLE`, plus a line in
 * `SHORTHAND_TABLE` when a shorthand expands to it, plus the property's entry in
 * `support.json` (run `bun run generate`).
 *
 * What is a slot: a property that is stored. Shorthands (`margin`) expand to slots at build time
 * and are not stored. Block-axis logical names and `inlineSize`/`blockSize` are aliases of
 * physical slots, because v1 has horizontal writing modes only and the block axis never flips.
 * Inline-axis logical properties (`marginInlineStart`) are slots of their own, resolved against
 * the element's direction at run time (spec 07, finding 6).
 */

//#region value specifications

export type LengthUnitName = 'px' | '%' | 'rem' | 'em' | 'vw' | 'vh' | 'vmin' | 'vmax'
/** `none` means "no value" (encoded as `NaN`), `normal` is `UnitTag.Normal`. */
export type LengthKeyword = 'auto' | 'max-content' | 'fit-content' | 'normal' | 'none'

/** A length: a number of points, or a string with a unit, or a keyword, or `calc(percent +- length)`. */
export interface LengthSpec<
  U extends readonly LengthUnitName[] = readonly LengthUnitName[],
  K extends readonly LengthKeyword[] = readonly LengthKeyword[],
  C extends boolean = boolean,
> {
  readonly enc: 'length'
  readonly units: U
  readonly keywords: K
  readonly calc: C
  /** `lineHeight` only: a plain number is a multiplier of the font size (`UnitTag.Unitless`), not points. */
  readonly unitless: boolean
}

export interface NumberSpec {
  readonly enc: 'number'
  readonly integer: boolean
  readonly min: number | null
  readonly max: number | null
}

/** A number, or the string `'infinite'`, encoded as `Infinity` (`animationIterationCount`). */
export interface IterationCountSpec {
  readonly enc: 'iteration-count'
}

/** An integer, or the string `'auto'`, encoded as `NaN` (`zIndex`). */
export interface ZIndexSpec {
  readonly enc: 'z-index'
}

export interface ColorSpec {
  readonly enc: 'color'
}

export interface EnumSpec<
  V extends readonly string[] = readonly string[],
  A extends Readonly<Record<string, string>> = Readonly<Record<string, string>>,
  R extends readonly string[] = readonly string[],
> {
  readonly enc: 'enum'
  /** The keyword of index `i` is `values[i]`, and `i` is the encoded value. */
  readonly values: V
  /** An alias is another spelling of a value in `values` and encodes to its index. */
  readonly aliases: A
  /** Entries of `values` that keep an index for the native enum but are not accepted from authors. */
  readonly reserved: R
}

/** A set of keywords combined as a bit set, `textDecorationLine`. Bit `i` is `flags[i]`; `none` is 0. */
export interface FlagsSpec<F extends readonly string[] = readonly string[]> {
  readonly enc: 'flags'
  readonly none: string
  readonly flags: F
}

export interface StringSpec {
  readonly enc: 'string'
}

/** Numbers 1..1000 and the keywords `normal` (400) and `bold` (700). */
export interface FontWeightSpec {
  readonly enc: 'font-weight'
}

/** `1.5`, `'16 / 9'`, `'1.5'`. Encoded as width divided by height. */
export interface AspectRatioSpec {
  readonly enc: 'aspect-ratio'
}

/** `'200ms'`, `'0.2s'`, and comma-separated lists of them. Encoded as milliseconds (`number[]`). */
export interface TimeListSpec {
  readonly enc: 'time-list'
}

/** A single time in milliseconds (`animationDuration`, `animationDelay`). */
export interface TimeSpec {
  readonly enc: 'time'
}

export interface EasingListSpec {
  readonly enc: 'easing-list'
}

export interface EasingSpec {
  readonly enc: 'easing'
}

/** `transitionProperty`: property names, `all` or `none`. Encoded as slot ids. */
export interface TransitionPropertySpec {
  readonly enc: 'transition-property'
}

export interface ShadowListSpec {
  readonly enc: 'shadow-list'
  /** Most shadows accepted: `textShadow` takes one. */
  readonly max: number | null
  readonly inset: boolean
}

export interface TransformSpec {
  readonly enc: 'transform'
}

export interface TransformOriginSpec {
  readonly enc: 'transform-origin'
}

/** `linear-gradient(...)` only. */
export interface GradientSpec {
  readonly enc: 'gradient'
}

/** The result of `css.keyframes`, or `'none'`. */
export interface KeyframesSpec {
  readonly enc: 'keyframes'
}

export type ValueSpec =
  | LengthSpec
  | NumberSpec
  | IterationCountSpec
  | ZIndexSpec
  | ColorSpec
  | EnumSpec
  | FlagsSpec
  | StringSpec
  | FontWeightSpec
  | AspectRatioSpec
  | TimeListSpec
  | TimeSpec
  | EasingListSpec
  | EasingSpec
  | TransitionPropertySpec
  | ShadowListSpec
  | TransformSpec
  | TransformOriginSpec
  | GradientSpec
  | KeyframesSpec

const ALL_UNITS = ['px', '%', 'rem', 'em', 'vw', 'vh', 'vmin', 'vmax'] as const
const ABSOLUTE_UNITS = ['px', 'rem', 'em', 'vw', 'vh', 'vmin', 'vmax'] as const

function length<const U extends readonly LengthUnitName[]>(units: U): LengthSpec<U, readonly [], false>
function length<
  const U extends readonly LengthUnitName[],
  const K extends readonly LengthKeyword[] = readonly [],
  const C extends boolean = false,
>(units: U, options: { keywords?: K; calc?: C; unitless?: boolean }): LengthSpec<U, K, C>
function length(
  units: readonly LengthUnitName[],
  options?: { keywords?: readonly LengthKeyword[]; calc?: boolean; unitless?: boolean },
): LengthSpec {
  return {
    enc: 'length',
    units: units,
    keywords: options?.keywords ?? [],
    calc: options?.calc ?? false,
    unitless: options?.unitless ?? false,
  }
}

function number(options?: { integer?: boolean; min?: number; max?: number }): NumberSpec {
  return { enc: 'number', integer: options?.integer ?? false, min: options?.min ?? null, max: options?.max ?? null }
}

const color: ColorSpec = { enc: 'color' }

function keywords<const V extends readonly string[]>(values: V): EnumSpec<V, Readonly<Record<never, never>>, readonly []>
function keywords<
  const V extends readonly string[],
  const A extends Readonly<Record<string, V[number]>> = Readonly<Record<never, never>>,
  const R extends readonly V[number][] = readonly [],
>(values: V, options: { aliases?: A; reserved?: R }): EnumSpec<V, A, R>
function keywords(
  values: readonly string[],
  options?: { aliases?: Readonly<Record<string, string>>; reserved?: readonly string[] },
): EnumSpec {
  return { enc: 'enum', values: values, aliases: options?.aliases ?? {}, reserved: options?.reserved ?? [] }
}

//#endregion

//#region slots

export type SlotKind = 'layout' | 'paint' | 'text' | 'other'

/**
 * A logical slot resolves to a physical edge or corner according to the element's direction.
 * The runtime writes the slot to `ltr` when direction is `ltr` and to `rtl` otherwise. When both
 * the logical slot and the physical slot of that edge have an entry, the one with the higher
 * `slotPriority` (rules.ts) wins, as in StyleX: a physical longhand (4000) beats a logical longhand
 * (3000), which beats `marginInline` (2000), which beats `margin` (1000).
 */
export interface LogicalInfo {
  readonly ltr: string
  readonly rtl: string
}

export interface SlotDef<N extends string = string, V extends ValueSpec = ValueSpec> {
  readonly name: N
  /**
   * Which write path the slot takes: `layout` slots go to the layout engine and make the runtime
   * request a layout pass, `paint` slots go to native view setters, `text` slots are collected by
   * paragraphs, `other` slots are handled by their feature (transitions, scrolling, cursor).
   * A slot that touches two paths is listed under the one that can change layout (`overflowX`,
   * border widths) and the runtime also writes the other.
   */
  readonly kind: SlotKind
  /** CSS inheritance, plus the text properties that spec 09 lists as inherited. */
  readonly inherited: boolean
  readonly value: V
  readonly logical: LogicalInfo | null
}

function slot<const N extends string, const V extends ValueSpec>(
  name: N,
  kind: SlotKind,
  value: V,
  options?: { inherited?: boolean; logical?: LogicalInfo },
): SlotDef<N, V> {
  return { name: name, kind: kind, inherited: options?.inherited ?? false, value: value, logical: options?.logical ?? null }
}

// Alignment shares one index space with NitroUI's `NLAlignment`: Auto, Stretch, Start, End, Center, Baseline.
const ALIGN_VALUES = ['auto', 'stretch', 'flex-start', 'flex-end', 'center', 'baseline'] as const
const ALIGN_ALIASES = { start: 'flex-start', end: 'flex-end' } as const
const OVERFLOW = keywords(['visible', 'hidden', 'scroll', 'clip', 'auto'])
const BORDER_STYLE = keywords(['none', 'solid'])
const SIZE = length(ALL_UNITS, { keywords: ['auto', 'max-content', 'fit-content'] as const, calc: true })
const MIN_MAX_SIZE = length(ALL_UNITS, { calc: true })
const MAX_SIZE = length(ALL_UNITS, { keywords: ['none'] as const, calc: true })
const MARGIN = length(ALL_UNITS, { keywords: ['auto'] as const, calc: true })
const PADDING = length(ALL_UNITS, { calc: true })
const INSET = length(ALL_UNITS, { keywords: ['auto'] as const, calc: true })
const BORDER_WIDTH = length(ABSOLUTE_UNITS)
const RADIUS = length(ALL_UNITS)
const GAP = length(ALL_UNITS, { calc: true })
const EDGE_TL = 'borderTopLeftRadius'
const EDGE_TR = 'borderTopRightRadius'
const EDGE_BL = 'borderBottomLeftRadius'
const EDGE_BR = 'borderBottomRightRadius'

/**
 * Index = slot id. Append only. Groups are for reading; the ids run through them in order.
 */
export const SLOT_TABLE = [
  // Layout: display and flex container (0..6)
  slot('display', 'layout', keywords(['flex', 'none'])),
  slot('flexDirection', 'layout', keywords(['column', 'row', 'row-reverse', 'column-reverse'])),
  slot('flexWrap', 'layout', keywords(['nowrap', 'wrap', 'wrap-reverse'])),
  slot(
    'justifyContent',
    'layout',
    keywords(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'], { aliases: { start: 'flex-start', end: 'flex-end' } }),
  ),
  slot('alignItems', 'layout', keywords(ALIGN_VALUES, { aliases: ALIGN_ALIASES, reserved: ['auto'] })),
  slot(
    'alignContent',
    'layout',
    keywords(['flex-start', 'flex-end', 'center', 'stretch', 'space-between', 'space-around'], { aliases: { start: 'flex-start', end: 'flex-end' } }),
  ),
  slot('alignSelf', 'layout', keywords(ALIGN_VALUES, { aliases: ALIGN_ALIASES })),
  // Flex item (7..10)
  slot('flexGrow', 'layout', number({ min: 0 })),
  slot('flexShrink', 'layout', number({ min: 0 })),
  slot('flexBasis', 'layout', length(ALL_UNITS, { keywords: ['auto'] as const, calc: true })),
  slot('order', 'layout', number({ integer: true })),
  // Gaps (11..12)
  slot('rowGap', 'layout', GAP),
  slot('columnGap', 'layout', GAP),
  // Size (13..19)
  slot('width', 'layout', SIZE),
  slot('height', 'layout', SIZE),
  slot('minWidth', 'layout', MIN_MAX_SIZE),
  slot('minHeight', 'layout', MIN_MAX_SIZE),
  slot('maxWidth', 'layout', MAX_SIZE),
  slot('maxHeight', 'layout', MAX_SIZE),
  slot('aspectRatio', 'layout', { enc: 'aspect-ratio' }),
  // Margin (20..25)
  slot('marginTop', 'layout', MARGIN),
  slot('marginRight', 'layout', MARGIN),
  slot('marginBottom', 'layout', MARGIN),
  slot('marginLeft', 'layout', MARGIN),
  slot('marginInlineStart', 'layout', MARGIN, { logical: { ltr: 'marginLeft', rtl: 'marginRight' } }),
  slot('marginInlineEnd', 'layout', MARGIN, { logical: { ltr: 'marginRight', rtl: 'marginLeft' } }),
  // Padding (26..31)
  slot('paddingTop', 'layout', PADDING),
  slot('paddingRight', 'layout', PADDING),
  slot('paddingBottom', 'layout', PADDING),
  slot('paddingLeft', 'layout', PADDING),
  slot('paddingInlineStart', 'layout', PADDING, { logical: { ltr: 'paddingLeft', rtl: 'paddingRight' } }),
  slot('paddingInlineEnd', 'layout', PADDING, { logical: { ltr: 'paddingRight', rtl: 'paddingLeft' } }),
  // Inset (32..37)
  slot('top', 'layout', INSET),
  slot('right', 'layout', INSET),
  slot('bottom', 'layout', INSET),
  slot('left', 'layout', INSET),
  slot('insetInlineStart', 'layout', INSET, { logical: { ltr: 'left', rtl: 'right' } }),
  slot('insetInlineEnd', 'layout', INSET, { logical: { ltr: 'right', rtl: 'left' } }),
  // Position, direction, overflow (38..42)
  slot('position', 'layout', keywords(['absolute', 'relative', 'fixed', 'sticky'])),
  slot('zIndex', 'paint', { enc: 'z-index' }),
  slot('direction', 'layout', keywords(['ltr', 'rtl']), { inherited: true }),
  slot('overflowX', 'layout', OVERFLOW),
  slot('overflowY', 'layout', OVERFLOW),
  // Border widths (43..48): layout inputs, also painted
  slot('borderTopWidth', 'layout', BORDER_WIDTH),
  slot('borderRightWidth', 'layout', BORDER_WIDTH),
  slot('borderBottomWidth', 'layout', BORDER_WIDTH),
  slot('borderLeftWidth', 'layout', BORDER_WIDTH),
  slot('borderInlineStartWidth', 'layout', BORDER_WIDTH, { logical: { ltr: 'borderLeftWidth', rtl: 'borderRightWidth' } }),
  slot('borderInlineEndWidth', 'layout', BORDER_WIDTH, { logical: { ltr: 'borderRightWidth', rtl: 'borderLeftWidth' } }),
  // Border colours (49..54)
  slot('borderTopColor', 'paint', color),
  slot('borderRightColor', 'paint', color),
  slot('borderBottomColor', 'paint', color),
  slot('borderLeftColor', 'paint', color),
  slot('borderInlineStartColor', 'paint', color, { logical: { ltr: 'borderLeftColor', rtl: 'borderRightColor' } }),
  slot('borderInlineEndColor', 'paint', color, { logical: { ltr: 'borderRightColor', rtl: 'borderLeftColor' } }),
  // Border styles (55..60)
  slot('borderTopStyle', 'paint', BORDER_STYLE),
  slot('borderRightStyle', 'paint', BORDER_STYLE),
  slot('borderBottomStyle', 'paint', BORDER_STYLE),
  slot('borderLeftStyle', 'paint', BORDER_STYLE),
  slot('borderInlineStartStyle', 'paint', BORDER_STYLE, { logical: { ltr: 'borderLeftStyle', rtl: 'borderRightStyle' } }),
  slot('borderInlineEndStyle', 'paint', BORDER_STYLE, { logical: { ltr: 'borderRightStyle', rtl: 'borderLeftStyle' } }),
  // Radii (61..68)
  slot(EDGE_TL, 'paint', RADIUS),
  slot(EDGE_TR, 'paint', RADIUS),
  slot(EDGE_BR, 'paint', RADIUS),
  slot(EDGE_BL, 'paint', RADIUS),
  slot('borderStartStartRadius', 'paint', RADIUS, { logical: { ltr: EDGE_TL, rtl: EDGE_TR } }),
  slot('borderStartEndRadius', 'paint', RADIUS, { logical: { ltr: EDGE_TR, rtl: EDGE_TL } }),
  slot('borderEndStartRadius', 'paint', RADIUS, { logical: { ltr: EDGE_BL, rtl: EDGE_BR } }),
  slot('borderEndEndRadius', 'paint', RADIUS, { logical: { ltr: EDGE_BR, rtl: EDGE_BL } }),
  // Paint (69..82)
  slot('backgroundColor', 'paint', color),
  slot('backgroundImage', 'paint', { enc: 'gradient' }),
  slot('boxShadow', 'paint', { enc: 'shadow-list', max: null, inset: true }),
  slot('opacity', 'paint', number({ min: 0, max: 1 })),
  slot('visibility', 'paint', keywords(['visible', 'hidden']), { inherited: true }),
  slot('transform', 'paint', { enc: 'transform' }),
  slot('transformOrigin', 'paint', { enc: 'transform-origin' }),
  slot('pointerEvents', 'paint', keywords(['auto', 'none']), { inherited: true }),
  slot(
    'cursor',
    'other',
    keywords(['auto', 'default', 'pointer', 'text', 'move', 'not-allowed', 'grab', 'grabbing', 'crosshair', 'wait', 'help', 'progress', 'zoom-in', 'zoom-out', 'none']),
    { inherited: true },
  ),
  slot('outlineColor', 'paint', color),
  slot('outlineStyle', 'paint', BORDER_STYLE),
  slot('outlineWidth', 'paint', BORDER_WIDTH),
  slot('outlineOffset', 'paint', length(ABSOLUTE_UNITS)),
  slot('objectFit', 'paint', keywords(['fill', 'contain', 'cover', 'none', 'scale-down'])),
  // Text (83..101)
  slot('color', 'text', color, { inherited: true }),
  slot('fontFamily', 'text', { enc: 'string' }, { inherited: true }),
  slot('fontSize', 'text', length(ABSOLUTE_UNITS), { inherited: true }),
  slot('fontWeight', 'text', { enc: 'font-weight' }, { inherited: true }),
  slot('fontStyle', 'text', keywords(['normal', 'italic']), { inherited: true }),
  slot('lineHeight', 'text', length(ABSOLUTE_UNITS, { keywords: ['normal'] as const, unitless: true }), { inherited: true }),
  slot('letterSpacing', 'text', length(ABSOLUTE_UNITS, { keywords: ['normal'] as const }), { inherited: true }),
  slot('textAlign', 'text', keywords(['start', 'end', 'left', 'right', 'center', 'justify']), { inherited: true }),
  slot('lineClamp', 'text', number({ integer: true, min: 1 })),
  slot('textOverflow', 'text', keywords(['clip', 'ellipsis']), { inherited: true }),
  slot('whiteSpace', 'text', keywords(['normal', 'nowrap', 'pre-wrap']), { inherited: true }),
  slot('textDecorationLine', 'text', { enc: 'flags', none: 'none', flags: ['underline', 'line-through'] }, { inherited: true }),
  slot('textDecorationColor', 'text', color, { inherited: true }),
  slot('textDecorationStyle', 'text', keywords(['solid', 'dotted', 'dashed', 'double']), { inherited: true }),
  slot('textTransform', 'text', keywords(['none', 'uppercase', 'lowercase', 'capitalize']), { inherited: true }),
  slot('textShadow', 'text', { enc: 'shadow-list', max: 1, inset: false }, { inherited: true }),
  slot('userSelect', 'text', keywords(['auto', 'text', 'none']), { inherited: true }),
  slot('verticalAlign', 'text', keywords(['baseline', 'sub', 'super']), { inherited: true }),
  slot('caretColor', 'text', color, { inherited: true }),
  // Scrolling (102..103)
  slot('scrollbarWidth', 'other', keywords(['auto', 'thin', 'none'])),
  slot('overscrollBehavior', 'other', keywords(['auto', 'contain', 'none'])),
  // Transitions and animations (104..115)
  slot('transitionProperty', 'other', { enc: 'transition-property' }),
  slot('transitionDuration', 'other', { enc: 'time-list' }),
  slot('transitionTimingFunction', 'other', { enc: 'easing-list' }),
  slot('transitionDelay', 'other', { enc: 'time-list' }),
  slot('animationName', 'other', { enc: 'keyframes' }),
  slot('animationDuration', 'other', { enc: 'time' }),
  slot('animationDelay', 'other', { enc: 'time' }),
  slot('animationIterationCount', 'other', { enc: 'iteration-count' }),
  slot('animationTimingFunction', 'other', { enc: 'easing' }),
  slot('animationDirection', 'other', keywords(['normal', 'reverse', 'alternate', 'alternate-reverse'])),
  slot('animationFillMode', 'other', keywords(['none', 'forwards', 'backwards', 'both'])),
  slot('animationPlayState', 'other', keywords(['running', 'paused'])),
] as const

export type SlotTable = typeof SLOT_TABLE
export type SlotEntry = SlotTable[number]
export type SlotName = SlotEntry['name']
export type SlotEntryOf<N extends SlotName> = Extract<SlotEntry, { readonly name: N }>

export const SLOT_COUNT = SLOT_TABLE.length

const slotIds = new Map<string, number>()
for (const [id, entry] of SLOT_TABLE.entries()) slotIds.set(entry.name, id)

/** The dense id of a slot. */
export function slotId(name: SlotName): number {
  const id = slotIds.get(name)
  if (id === undefined) throw new Error(`nitro-strict-dom: unknown slot "${name}"`)
  return id
}

/** The id of a slot by an arbitrary name, or `undefined`. For the compiler's lookups. */
export function findSlotId(name: string): number | undefined {
  return slotIds.get(name)
}

export function slotEntry(id: number): SlotEntry | undefined {
  return SLOT_TABLE[id]
}

//#endregion

//#region shorthands and aliases

/**
 * How a shorthand's one to four values distribute over `slots`:
 *
 * - `box4`: CSS top, right, bottom, left rules (1: all; 2: vertical, horizontal; 3: top,
 *   horizontal, bottom; 4: each). `slots` is `[top, right, bottom, left]`.
 * - `corners4`: the same with `[top-left, top-right, bottom-right, bottom-left]`.
 * - `pair`: one value for both, or two values in order. `slots` has two entries.
 * - `flex`: `flex` grammar, `[grow, shrink, basis]`: `1` is `1 1 0%`, `auto` is `1 1 auto`,
 *   `none` is `0 0 auto`, `initial` is `0 1 auto`, one number is grow with `1 0%`, one length is a
 *   basis with `1 1`, two numbers are grow and shrink with basis `0%`.
 *
 * Entries produced by a shorthand carry `SHORTHAND_FLAG` and the shorthand's `priorityClass` in
 * their slot word.
 */
export type ShorthandForm = 'box4' | 'corners4' | 'pair' | 'flex'

export interface ShorthandDef<N extends string = string, S extends readonly SlotName[] = readonly SlotName[]> {
  readonly name: N
  readonly form: ShorthandForm
  readonly slots: S
  /**
   * The class in bits 13..14 of the slot words this shorthand produces: its base priority in
   * StyleX 0.19.2 (`property-priorities.js`) is 0: 1000 (`shorthandsOfShorthands`), 1: 2000
   * (`shorthandsOfLonghands`), 2: 3000 (`longHandLogical`, which StyleX files `borderBlockWidth`
   * and `borderBlockColor` under; `borderBlockStyle` is not listed and falls back to 3000).
   */
  readonly priorityClass: 0 | 1 | 2
}

function shorthand<const N extends string, const S extends readonly SlotName[]>(
  name: N,
  form: ShorthandForm,
  slots: S,
  priorityClass: 0 | 1 | 2 = 1,
): ShorthandDef<N, S> {
  return { name: name, form: form, slots: slots, priorityClass: priorityClass }
}

export const SHORTHAND_TABLE = [
  shorthand('margin', 'box4', ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'], 0),
  shorthand('marginInline', 'pair', ['marginInlineStart', 'marginInlineEnd']),
  shorthand('marginBlock', 'pair', ['marginTop', 'marginBottom']),
  shorthand('padding', 'box4', ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'], 0),
  shorthand('paddingInline', 'pair', ['paddingInlineStart', 'paddingInlineEnd']),
  shorthand('paddingBlock', 'pair', ['paddingTop', 'paddingBottom']),
  shorthand('inset', 'box4', ['top', 'right', 'bottom', 'left'], 0),
  shorthand('insetInline', 'pair', ['insetInlineStart', 'insetInlineEnd']),
  shorthand('insetBlock', 'pair', ['top', 'bottom']),
  shorthand('gap', 'pair', ['rowGap', 'columnGap']),
  shorthand('placeContent', 'pair', ['alignContent', 'justifyContent']),
  shorthand('flex', 'flex', ['flexGrow', 'flexShrink', 'flexBasis']),
  shorthand('overflow', 'pair', ['overflowX', 'overflowY']),
  shorthand('borderRadius', 'corners4', [EDGE_TL, EDGE_TR, EDGE_BR, EDGE_BL]),
  shorthand('borderWidth', 'box4', ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']),
  shorthand('borderInlineWidth', 'pair', ['borderInlineStartWidth', 'borderInlineEndWidth']),
  shorthand('borderBlockWidth', 'pair', ['borderTopWidth', 'borderBottomWidth'], 2),
  shorthand('borderColor', 'box4', ['borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor']),
  shorthand('borderInlineColor', 'pair', ['borderInlineStartColor', 'borderInlineEndColor']),
  shorthand('borderBlockColor', 'pair', ['borderTopColor', 'borderBottomColor'], 2),
  shorthand('borderStyle', 'box4', ['borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle']),
  shorthand('borderInlineStyle', 'pair', ['borderInlineStartStyle', 'borderInlineEndStyle']),
  shorthand('borderBlockStyle', 'pair', ['borderTopStyle', 'borderBottomStyle'], 2),
] as const

export type ShorthandName = (typeof SHORTHAND_TABLE)[number]['name']

/**
 * Authorable names that compile to another slot with the same value rules, because the block axis
 * of horizontal writing modes is the vertical one and never flips.
 */
export const ALIAS_TABLE = {
  inlineSize: 'width',
  blockSize: 'height',
  marginBlockStart: 'marginTop',
  marginBlockEnd: 'marginBottom',
  paddingBlockStart: 'paddingTop',
  paddingBlockEnd: 'paddingBottom',
  insetBlockStart: 'top',
  insetBlockEnd: 'bottom',
  borderBlockStartWidth: 'borderTopWidth',
  borderBlockEndWidth: 'borderBottomWidth',
  borderBlockStartColor: 'borderTopColor',
  borderBlockEndColor: 'borderBottomColor',
  borderBlockStartStyle: 'borderTopStyle',
  borderBlockEndStyle: 'borderBottomStyle',
} as const satisfies Readonly<Record<string, SlotName>>

export type AliasName = keyof typeof ALIAS_TABLE

export type PropertyResolution =
  | { readonly type: 'slot'; readonly slot: number }
  | { readonly type: 'shorthand'; readonly shorthand: ShorthandDef }
  | { readonly type: 'alias'; readonly slot: number }

const shorthandsByName = new Map<string, ShorthandDef>()
for (const entry of SHORTHAND_TABLE) shorthandsByName.set(entry.name, entry)

/** What an authored property name is, or `undefined` when v1 does not support it (a build error). */
export function resolveProperty(name: string): PropertyResolution | undefined {
  const id = slotIds.get(name)
  if (id !== undefined) return { type: 'slot', slot: id }
  const shorthandEntry = shorthandsByName.get(name)
  if (shorthandEntry !== undefined) return { type: 'shorthand', shorthand: shorthandEntry }
  for (const [alias, target] of Object.entries(ALIAS_TABLE)) {
    if (alias === name) {
      const targetId = slotIds.get(target)
      if (targetId !== undefined) return { type: 'alias', slot: targetId }
    }
  }
  return undefined
}

/** The shorthands that expand to a slot: the slot "can be shorthand-derived". */
export function shorthandsOf(name: SlotName): readonly string[] {
  const result: string[] = []
  for (const entry of SHORTHAND_TABLE) {
    const slots: readonly string[] = entry.slots
    if (slots.includes(name)) result.push(entry.name)
  }
  return result
}

//#endregion
