import type { StyleObject } from '../types/style'
import type { ElementTag } from './elements'

/**
 * Default styles (spec 01, "Default styles"): the single source for the web reset
 * (`src/web/reset.css`, generated from this data by `bun run generate`) and for the native runtime
 * (04 compiles these into rules that every element of the kind starts with, and 07 applies the
 * layout ones as the layout node's initial values).
 *
 * Values are in the authoring form of `css.create`, so the compiler turns them into rules.
 */

/** Initial values of every box element. */
export const BOX_DEFAULTS = {
  display: 'flex',
  flexDirection: 'column',
  flexShrink: 0,
  alignItems: 'stretch',
  alignContent: 'flex-start',
  position: 'relative',
  minWidth: 0,
  minHeight: 0,
  margin: 0,
  padding: 0,
  borderWidth: 0,
  borderStyle: 'solid',
  borderColor: 'currentcolor',
} as const satisfies StyleObject

/**
 * `box-sizing: border-box` is a default of both platforms but is not an authorable property in
 * v1, so it is not a style slot: the native layout node starts with it (`Node.cpp`) and the reset
 * writes it. Every element has it.
 */
export const ENGINE_DEFAULTS = {
  boxSizing: 'border-box',
} as const

/** Initial values of every text element. */
export const TEXT_DEFAULTS = {
  minWidth: 0,
  margin: 0,
  padding: 0,
} as const satisfies StyleObject

/**
 * Initial values of a text element whose parent is a box element: it is a flex item that holds a
 * paragraph (spec 01, "The element model"). On the web the reset also gives it `display: block`,
 * which has no native counterpart because a paragraph is a leaf.
 */
export const TEXT_ITEM_DEFAULTS = {
  flexShrink: 0,
} as const satisfies StyleObject

/** Initial values of `img`, `input` and `textarea`. */
export const REPLACED_DEFAULTS = {
  flexShrink: 0,
  position: 'relative',
  minWidth: 0,
  minHeight: 0,
  margin: 0,
  padding: 0,
  borderWidth: 0,
  borderStyle: 'solid',
  borderColor: 'currentcolor',
} as const satisfies StyleObject

/**
 * Per-tag defaults. RSD's web build has these, so RSD code looks the same (spec 01). Two groups
 * go beyond that list because a browser's own stylesheet gives them to the web reference and
 * native has none: the heading weight, and the decorations of `ins`, `del`, `u`, `s` and the
 * vertical alignment of `sub` and `sup`. See "proposed spec changes" in `delivery/01-contract.md`.
 *
 * The web half of this table is generated into `reset.css` with tag selectors (`h1.nud-text`),
 * because `.nud-text { font: inherit }` would otherwise remove what the browser gives `h1`,
 * `strong`, `em` and `code`. The native runtime (04) compiles the same data into the rules the
 * element starts with, so both platforms come from this table.
 */
export const TAG_DEFAULTS = {
  h1: { fontSize: '1.5rem', fontWeight: 'bold' },
  h2: { fontSize: '1.5rem', fontWeight: 'bold' },
  h3: { fontSize: '1.5rem', fontWeight: 'bold' },
  h4: { fontSize: '1.5rem', fontWeight: 'bold' },
  h5: { fontSize: '1.5rem', fontWeight: 'bold' },
  h6: { fontSize: '1.5rem', fontWeight: 'bold' },
  strong: { fontWeight: 'bold' },
  b: { fontWeight: 'bold' },
  em: { fontStyle: 'italic' },
  i: { fontStyle: 'italic' },
  u: { textDecorationLine: 'underline' },
  ins: { textDecorationLine: 'underline' },
  s: { textDecorationLine: 'line-through' },
  del: { textDecorationLine: 'line-through' },
  code: { fontFamily: 'monospace', fontSize: '1em' },
  kbd: { fontFamily: 'monospace', fontSize: '1em' },
  pre: { fontFamily: 'monospace', fontSize: '1em' },
  sub: { verticalAlign: 'sub' },
  sup: { verticalAlign: 'super' },
  button: { borderWidth: 1 },
  input: { borderWidth: 1 },
  textarea: { borderWidth: 1 },
  hr: { height: 1, backgroundColor: 'black' },
} as const satisfies Partial<Record<ElementTag, StyleObject>>

/**
 * The properties of a text-like run that a browser's button and form controls reset to their own
 * values, which blocks inheritance from the parent. Native text inherits them.
 */
const INHERIT_TEXT_PROPERTIES = [
  'letter-spacing: inherit',
  'word-spacing: inherit',
  'text-transform: inherit',
  'text-indent: inherit',
  'text-shadow: inherit',
  'text-align: inherit',
] as const

/**
 * Web only: declarations that undo what a browser's user agent stylesheet adds and native does not
 * have, so that an unstyled element looks the same on both. They live in the same layer as the
 * reset, below every generated style, so a tag default or a style overrides them.
 * `selector` is a CSS selector, `declarations` are CSS declarations.
 *
 * Checked against Chromium's and WebKit's stylesheets: `mark` has a yellow background; `button`,
 * `input` and `textarea` set `letter-spacing`, `word-spacing`, `text-transform`, `text-indent` and
 * `text-shadow` to `normal` (so nothing inherits into them) and `input` and `textarea` have a white
 * background and a 2 px (input) or 1 px (textarea) border; `p`, `h1` to `h6`, `pre` and
 * `blockquote` are `display: block`, which inside another text element would break the inline run
 * that native makes of it.
 */
export const WEB_ONLY_RESETS = [
  { selector: '.nud-text', declarations: ['font: inherit', 'color: inherit', 'text-decoration: none', 'vertical-align: baseline', 'white-space: inherit'] },
  { selector: 'mark.nud-text', declarations: ['background-color: transparent'] },
  { selector: '.nud-text .nud-text', declarations: ['display: inline'] },
  { selector: '.nud-box', declarations: ['font: inherit', 'color: inherit', 'text-align: inherit'] },
  { selector: 'button.nud-box', declarations: ['background-color: transparent', 'appearance: none', ...INHERIT_TEXT_PROPERTIES] },
  { selector: '.nud-replaced', declarations: ['font: inherit', 'color: inherit', 'background-color: transparent', ...INHERIT_TEXT_PROPERTIES] },
  // Last of the display rules: the reset's `display: flex` is an author rule and would beat the
  // browser's `[hidden] { display: none }`. A `display` in `style` still wins (spec 05, `hidden`).
  { selector: '.nud-box[hidden], .nud-text[hidden], .nud-replaced[hidden]', declarations: ['display: none'] },
] as const

/** The classes the web element wrapper puts on elements (06). */
export const RESET_CLASSES = {
  box: 'nud-box',
  text: 'nud-text',
  replaced: 'nud-replaced',
} as const

/** The cascade layer the reset lives in. The page must declare it before any other layer. */
export const RESET_LAYER = 'nitro-strict-dom.reset'
