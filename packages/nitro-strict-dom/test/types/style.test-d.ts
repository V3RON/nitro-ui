import { css } from 'nitro-strict-dom'
import type { Color, Styles, StyleObject } from 'nitro-strict-dom'
import type { Expect, Extends } from './helpers'

//#region accepted: the v1 property table

// Layout (spec 07)
css.create({
  row: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    alignContent: 'flex-start',
    gap: 12,
    rowGap: '1rem',
    columnGap: '10%',
    placeContent: 'center',
  },
  item: {
    flex: '1 1 0%',
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '25%',
    alignSelf: 'flex-end',
    order: 2,
    minWidth: 0,
    maxWidth: 'none',
    aspectRatio: 16 / 9,
    width: 'max-content',
    height: 'fit-content',
  },
  sized: { width: '50%', height: '10vh', minHeight: '2em', maxHeight: 'calc(100% - 16px)', inlineSize: 100, blockSize: 'auto' },
  overlay: { position: 'absolute', inset: 0, zIndex: 10, top: '50%', right: 'auto' },
  fixed: { position: 'fixed', bottom: 16, right: 16 },
  sticky: { position: 'sticky', top: 0 },
  logical: { marginInlineStart: 8, paddingBlock: 4, insetInlineEnd: 0, marginBlockStart: 2, borderInlineStartWidth: 1 },
  boxes: { margin: '0 auto', padding: '4px 8px', marginInline: 'auto', marginTop: 4, paddingInline: 16, direction: 'rtl' },
  overflow: { overflow: 'hidden', overflowX: 'auto', overflowY: 'scroll', scrollbarWidth: 'none', overscrollBehavior: 'contain' },
})

// Paint (spec 08)
css.create({
  card: {
    backgroundColor: '#fff',
    backgroundImage: 'linear-gradient(180deg, #fff, #f4f4f5)',
    borderWidth: 1,
    borderBottomWidth: 2,
    borderStyle: 'solid',
    borderColor: 'rgba(0,0,0,0.1)',
    borderRadius: 12,
    borderTopLeftRadius: 0,
    borderStartStartRadius: '50%',
    boxShadow: '0 1px 2px rgba(0,0,0,.2), inset 0 0 0 1px #0001',
    opacity: 0.9,
    overflow: 'hidden',
    transform: 'translateX(4px) rotate(3deg) scale(1.02)',
    transformOrigin: 'top left',
    visibility: 'visible',
    pointerEvents: 'none',
    cursor: 'pointer',
    outlineColor: 'royalblue',
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineOffset: 2,
  },
  image: { objectFit: 'cover' },
})

// Text (spec 09)
css.create({
  body: {
    color: '#222',
    fontSize: '1rem',
    lineHeight: 1.5,
    fontFamily: 'Inter',
    fontWeight: 600,
    fontStyle: 'italic',
    letterSpacing: 0.5,
    textAlign: 'center',
    lineClamp: 2,
    textOverflow: 'ellipsis',
    whiteSpace: 'pre-wrap',
    textDecorationLine: 'underline line-through',
    textDecorationColor: 'currentcolor',
    textDecorationStyle: 'solid',
    textTransform: 'uppercase',
    textShadow: '0 1px 2px #0003',
    userSelect: 'text',
    verticalAlign: 'sub',
    caretColor: 'red',
  },
  weights: { fontWeight: 'bold' },
  lineHeights: { lineHeight: '24px' },
})

// Transitions and animations (spec 12)
const pulse = css.keyframes({
  from: { opacity: 1, transform: 'scale(1)' },
  '50%': { opacity: 0.6, transform: 'scale(1.05)' },
  to: { opacity: 1, backgroundColor: 'red' },
})
css.create({
  card: {
    transitionProperty: 'background-color, transform',
    transitionDuration: '150ms, 80ms',
    transitionTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
    transitionDelay: '0ms',
  },
  loading: {
    animationName: pulse,
    animationDuration: '1.2s',
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
    animationDirection: 'alternate',
    animationFillMode: 'both',
    animationDelay: '100ms',
    animationPlayState: 'running',
  },
})

//#endregion

//#region conditions and variables (spec 11, 03)

const colors = css.defineVars({
  bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' },
  accent: 'royalblue',
  space: '8px',
  scale: 2,
})
const bp = css.defineConsts({ wide: '@media (min-width: 768px)' })
const brand = css.createTheme(colors, { accent: 'crimson', bg: { default: '#fff7ed', '@media (prefers-color-scheme: dark)': '#222' } })

const conditional = css.create({
  button: {
    backgroundColor: { default: colors.accent, ':hover': 'navy', ':active': 'midnightblue', ':focus-visible': '#eef' },
    flexDirection: { default: 'column', [bp.wide]: 'row' },
    padding: colors.space,
    opacity: colors.scale,
    color: { default: 'black', '@media (prefers-color-scheme: dark)': { default: 'white', ':hover': 'yellow' } },
    transitionDuration: { default: '200ms', '@media (prefers-reduced-motion: reduce)': '0ms' },
    width: { default: null, ':disabled': 100 },
  },
  placeholder: { color: { default: 'black', '::placeholder': 'gray' } },
  dynamic: (w: number, c: Color) => ({ width: w, backgroundColor: c }),
  dynamicConditional: (w: number) => ({ width: { default: w, ':hover': w + 1 } }),
})

// Styles accepts rules, themes, null, undefined, false and nested arrays
const styles: Styles = [conditional.button, [conditional.placeholder, null, false, undefined], brand, conditional.dynamic(10, 'red')]
void styles

// Dynamic rules (format.ts, "Dynamic rules"): the unit and the parse are fixed by the code, the arguments are numbers and strings
css.create({
  length: (w: number) => ({ width: w, height: w * 2 }),
  percent: (w: number) => ({ width: `${w}%` }),
  rem: (w: number) => ({ width: `${w}rem` }),
  keyword: (direction: 'row' | 'column') => ({ flexDirection: direction }),
  colour: (c: Color) => ({ backgroundColor: c }),
  literals: (w: number) => ({ width: w, position: 'absolute', display: 'flex' }),
  shorthand: (x: number) => ({ padding: `${x}px ${x * 2}px` }),
  transform: (x: number) => ({ transform: `translateX(${x}px)` }),
  mixed: (w: number, direction: 'row' | 'column', c: Color) => ({ width: w, flexDirection: direction, color: c }),
  none: () => ({ width: 1 }),
})

// A variable that holds a keyword goes wherever the keyword goes; the compiler encodes it per property
const keywords = css.defineVars({ direction: 'row', align: 'center', lines: 3 })
css.create({
  keyword: { flexDirection: keywords.direction, justifyContent: keywords.align, alignItems: keywords.align, lineClamp: keywords.lines },
})

// `null` removes the property
css.create({ reset: { marginTop: null, color: null } })

// A variable is a subtype of its value
css.create({ ok: { color: colors.bg, backgroundColor: colors.accent, width: colors.scale } })

// firstThatWorks
css.create({ sticky: { position: css.firstThatWorks('sticky', 'fixed') } })

//#endregion

//#region rejected: unsupported properties and values are type errors

css.create({
  // Unknown property
  // @ts-expect-error `colour` is not a property
  a: { colour: 'red' },
})

css.create({
  // @ts-expect-error unsupported property: float
  a: { float: 'left' },
})
css.create({
  // @ts-expect-error unsupported property: grid
  a: { gridTemplateColumns: '1fr 1fr' },
})
css.create({
  // @ts-expect-error unsupported property: `border` shorthand
  a: { border: '1px solid red' },
})
css.create({
  // @ts-expect-error unsupported property: `transition` shorthand
  a: { transition: 'all 1s' },
})
css.create({
  // @ts-expect-error unsupported property: `animation` shorthand
  a: { animation: 'x 1s' },
})
css.create({
  // @ts-expect-error unsupported property: zoom
  a: { zoom: 2 },
})
css.create({
  // @ts-expect-error the property name is wrong inside a dynamic rule
  a: (w: number) => ({ widht: w }),
})

// Dynamic rule parameters: the unit must not change per call
css.create({
  // @ts-expect-error a number or a percent string would change the unit per call: use `${w}%` in the body
  a: (w: number | `${number}%`) => ({ width: w }),
})
css.create({
  // @ts-expect-error a plain string is not a colour: type the parameter as `Color`
  a: (c: string) => ({ backgroundColor: c }),
})
css.create({
  // @ts-expect-error arithmetic on a string is not a length
  a: (w: number) => ({ width: w + 'px' }),
})
css.create({
  // @ts-expect-error a boolean is not a number or a string
  a: (on: boolean) => ({ opacity: on ? 1 : 0 }),
})
css.create({
  // @ts-expect-error an object argument cannot be compared cheaply
  a: (size: { w: number }) => ({ width: size.w }),
})
css.create({
  // @ts-expect-error an optional parameter is `number | undefined`
  a: (w?: number) => ({ width: w ?? 0 }),
})
css.create({
  // @ts-expect-error a keyword that the property does not have, inside a dynamic rule
  a: (direction: 'row' | 'diagonal') => ({ flexDirection: direction }),
})

// Unsupported values
css.create({
  // @ts-expect-error display grid is not supported (spec 07)
  a: { display: 'grid' },
})
css.create({
  // @ts-expect-error display block is not supported: flex only
  a: { display: 'block' },
})
css.create({
  // @ts-expect-error position static is not offered (spec 01)
  a: { position: 'static' },
})
css.create({
  // @ts-expect-error min-content does not exist in Starlight (spec 07, finding 1)
  a: { width: 'min-content' },
})
css.create({
  // @ts-expect-error content keywords are not supported on min and max (spec 07, finding 9)
  a: { minWidth: 'max-content' },
})
css.create({
  // @ts-expect-error min-width: auto would bring back the content based minimum the reset removes
  a: { minWidth: 'auto' },
})
css.create({
  // @ts-expect-error flex-basis: content is not supported
  a: { flexBasis: 'content' },
})
css.create({
  // @ts-expect-error align-content: space-evenly until the engine gains it (finding 5)
  a: { alignContent: 'space-evenly' },
})
css.create({
  // @ts-expect-error dashed borders are later work (spec 08)
  a: { borderStyle: 'dashed' },
})
css.create({
  // @ts-expect-error radial gradients are later work (spec 08)
  a: { backgroundImage: 'radial-gradient(red, blue)' },
})
css.create({
  // @ts-expect-error 3D transforms are later work (spec 08)
  a: { transform: 'rotateX(45deg)' },
})
css.create({
  // @ts-expect-error a unit the table does not know
  a: { width: '10pt' },
})
css.create({
  // @ts-expect-error a number is not a keyword
  a: { flexDirection: 1 },
})
css.create({
  // @ts-expect-error a keyword is not a number
  a: { opacity: 'half' },
})
css.create({
  // @ts-expect-error a colour is not a length
  a: { width: 'red' },
})
css.create({
  // @ts-expect-error a length is not a colour
  a: { backgroundColor: 12 },
})
css.create({
  // @ts-expect-error percent is not a font size unit in v1
  a: { fontSize: '50%' },
})
css.create({
  // @ts-expect-error unitless line height accepts a number, not a percent
  a: { lineHeight: '150%' },
})
css.create({
  // @ts-expect-error border widths have no percent
  a: { borderWidth: '10%' },
})
css.create({
  // @ts-expect-error font weights are 100 to 900 or keywords
  a: { fontWeight: 'heavy' },
})
css.create({
  // @ts-expect-error text-align: start is accepted, but not an arbitrary word
  a: { textAlign: 'middle' },
})
css.create({
  // @ts-expect-error visibility collapse is not supported
  a: { visibility: 'collapse' },
})
css.create({
  // @ts-expect-error animationName takes keyframes, not a string
  a: { animationName: 'pulse' },
})
css.create({
  // @ts-expect-error pointer events: only auto and none
  a: { pointerEvents: 'all' },
})
css.create({
  // @ts-expect-error a condition object needs a default
  a: { color: { ':hover': 'red' } },
})
css.create({
  // @ts-expect-error unknown pseudo-class
  a: { color: { default: 'black', ':visited': 'purple' } },
})
css.create({
  // @ts-expect-error a condition value has the property's type
  a: { color: { default: 'black', ':hover': 12 } },
})
css.create({
  // @ts-expect-error a variable that holds a string is not accepted by `opacity`
  a: { opacity: colors.accent },
})
css.create({
  // @ts-expect-error a keyword variable is not a length
  a: { width: colors.bg },
})
css.create({
  // @ts-expect-error a keyword variable is accepted where the keyword is, and not by a number property
  a: { opacity: keywords.direction },
})
css.create({
  // @ts-expect-error a keyword that flexDirection does not have
  a: { flexDirection: keywords.align },
})
// @ts-expect-error a theme override has the variable's primitive type
css.createTheme(colors, { scale: 'big' })
css.create({
  // @ts-expect-error keyframes take animatable properties only
  a: { animationName: css.keyframes({ from: { width: 1 }, to: { width: 2 } }) },
})

//#endregion

//#region the exported types

type StyleObjectHasWidth = Expect<Extends<{ width: number }, StyleObject>>
type StylesAcceptsNull = Expect<Extends<null, Styles>>
export type { StyleObjectHasWidth, StylesAcceptsNull }

//#endregion
