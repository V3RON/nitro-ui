// Platform-free. Precedence fixtures: what wins when several rules, conditions and defaults say something about one property.
//
// Spec 11 and the contract (spec 01, "Style merging") say what the answer is, and StyleX's output on the web is the reference
// (decision of 2026-12-06: native follows the web as it behaves). Layout fixtures cannot express this: they have no hover, no
// focus, no viewport change, no theme and no colour (see the report of milestone 02, section 6). A case here is a small piece of
// source (`css.create` rules, tokens, themes), an element, and a list of checks: in this state (viewport width, colour scheme,
// pointer, focus) this property computes to this value.
//
// The web runner (`src/host/precedence-run.ts`) renders every case through the web target of nitro-strict-dom and drives the
// states with real input in Chromium and WebKit. The device run of the same cases needs three things that do not exist yet,
// listed per case in `needs`: pointer and focus states (milestone 10 events, 14 focus), the conditions engine (11), and a way to
// read an applied value back (17, or a native getter). Until then these are the specification of what the device must give.

/** The state a check runs in. Everything not named is the default: 800 px wide, light, no pointer on the element, nothing focused. */
export type PrecedenceState = {
  /** Viewport width in CSS px. Default 800. */
  width?: number
  /** Colour scheme. Default light. */
  scheme?: 'light' | 'dark'
  /** `hover`: the pointer is over the element. `down`: the pointer is over it and pressed (`:active`; a focusable element is focused by the press, without `:focus-visible`). */
  pointer?: 'hover' | 'down'
  /** `keyboard`: focused from the keyboard (`:focus` and `:focus-visible`). `pointer`: focused by a click (`:focus` only; the pointer stays over the element, so it is hovered too). */
  focus?: 'keyboard' | 'pointer'
}

export type PrecedenceCheck = {
  when: PrecedenceState
  /** The CSS property, kebab-case, as `getComputedStyle` names it. */
  property: string
  /** What it computes to in a browser, as a string: `rgb(0, 128, 0)`, `10px`, `700`, `none`. */
  expect: string
  /** Why, in one line, where the answer is not obvious. */
  why?: string
}

/** What a device run of the case needs that does not exist yet (see the file comment). */
export type Needs = 'pointer-state' | 'focus-state' | 'conditions' | 'theme' | 'computed-read'

export type PrecedenceCase = {
  name: string
  group: 'conditions' | 'combined' | 'merge' | 'themes' | 'tag-defaults'
  /** The tag of the element under test. Default `div`. */
  element?: string
  /** Props of the element: `{ tabIndex: 0 }`, `{ disabled: true }`. */
  props?: Record<string, string | number | boolean>
  /** A tag rendered inside the element (`focus-within` needs a field inside). */
  child?: string
  /** Rules of `css.create`, as object literal source. Keys are local to the case. Tokens come from the shared token file (`tokensSource`). */
  rules: Record<string, string>
  /** The `style` of the element: rule keys in order, a call for a dynamic rule (`dyn(37)`). */
  style: string[]
  /** Themes applied on ancestors, outermost first, by name from `themeSources`. A list is one ancestor with them in one `style` array, in that order. */
  themes?: (string | string[])[]
  checks: PrecedenceCheck[]
  needs: Needs[]
}

/** One shared token file (`*.css.ts`): the variables and constants the theme and constant cases use. */
export const tokensSource = `import { css } from 'nitro-strict-dom'

export const colors = css.defineVars({ bg: 'white', accent: 'royalblue' })
export const fg = css.defineVars({ text: { default: 'black', '@media (prefers-color-scheme: dark)': 'white' } })
export const bp = css.defineConsts({ wide: '@media (min-width: 600px)', mid: '@media (min-width: 400px)' })
`

/** Themes, as `css.createTheme` source over the token file's variables. Created in the cases module, as an app does. */
export const themeSources: Record<string, string> = {
  brand: "css.createTheme(colors, { accent: 'crimson', bg: 'lavender' })",
  gold: "css.createTheme(colors, { accent: 'gold' })",
  navy: "css.createTheme(fg, { text: { default: 'navy', '@media (prefers-color-scheme: dark)': 'yellow' } })",
}

const NARROW = { width: 500 }
const WIDE = { width: 800 }
const BLACK = 'rgb(0, 0, 0)'
const RED = 'rgb(255, 0, 0)'
const GREEN = 'rgb(0, 128, 0)'
const BLUE = 'rgb(0, 0, 255)'

const color = (when: PrecedenceState, expect: string, why?: string): PrecedenceCheck => ({ when: when, property: 'color', expect: expect, ...(why === undefined ? {} : { why: why }) })
const background = (when: PrecedenceState, expect: string, why?: string): PrecedenceCheck => ({ when: when, property: 'background-color', expect: expect, ...(why === undefined ? {} : { why: why }) })
const width = (when: PrecedenceState, expect: string, why?: string): PrecedenceCheck => ({ when: when, property: 'width', expect: expect, ...(why === undefined ? {} : { why: why }) })

const rgb = (hex: string): string => {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`
}

export const precedenceCases: PrecedenceCase[] = [
  //#region conditions: which of several matching conditions of one property wins
  {
    name: 'media-over-hover',
    group: 'conditions',
    rules: { a: "{ color: { default: 'black', ':hover': 'red', '@media (min-width: 600px)': 'green' } }" },
    style: ['a'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [
      color({ ...NARROW }, BLACK),
      color({ ...NARROW, pointer: 'hover' }, RED, 'only :hover matches'),
      color({ ...WIDE }, GREEN, 'only the media query matches'),
      color({ ...WIDE, pointer: 'hover' }, GREEN, 'a matching media query (200) beats :hover (130)'),
    ],
  },
  {
    name: 'media-later-key-wins',
    group: 'conditions',
    rules: { a: "{ width: { default: 10, '@media (min-width: 400px)': 100, '@media (min-width: 600px)': 200 } }" },
    style: ['a'],
    needs: ['conditions', 'computed-read'],
    checks: [width({ width: 300 }, '10px'), width({ width: 500 }, '100px'), width({ width: 800 }, '200px', 'both match, the later key wins')],
  },
  {
    name: 'media-later-key-wins-even-if-less-specific',
    group: 'conditions',
    rules: { a: "{ width: { default: 10, '@media (min-width: 600px)': 200, '@media (min-width: 400px)': 100 } }" },
    style: ['a'],
    needs: ['conditions', 'computed-read'],
    checks: [width({ width: 500 }, '100px'), width({ width: 800 }, '100px', 'both match; order of the keys decides, not how narrow the query is'), width({ width: 1200 }, '100px')],
  },
  {
    name: 'media-later-stops-matching',
    group: 'conditions',
    rules: { a: "{ width: { default: 10, '@media (min-width: 400px)': 100, '@media (max-width: 1000px)': 300 } }" },
    style: ['a'],
    needs: ['conditions', 'computed-read'],
    checks: [
      width({ width: 300 }, '300px', 'only the max-width query matches'),
      width({ width: 800 }, '300px', 'both match, the later one wins'),
      width({ width: 1200 }, '100px', 'the later query stops matching, the earlier one applies again'),
    ],
  },
  {
    name: 'pseudo-order-hover-focus-active',
    group: 'conditions',
    props: { tabIndex: 0 },
    rules: { a: "{ backgroundColor: { default: 'white', ':hover': '#aaaaaa', ':focus': '#bbbbbb', ':active': '#cccccc' } }" },
    style: ['a'],
    needs: ['pointer-state', 'focus-state', 'conditions', 'computed-read'],
    checks: [
      background({}, 'rgb(255, 255, 255)'),
      background({ pointer: 'hover' }, rgb('#aaaaaa')),
      background({ focus: 'keyboard' }, rgb('#bbbbbb')),
      background({ focus: 'pointer' }, rgb('#bbbbbb'), ':focus (150) beats :hover (130), the pointer is over the element'),
      background({ pointer: 'down' }, rgb('#cccccc'), ':active (170) beats :focus (150) and :hover (130)'),
    ],
  },
  {
    name: 'disabled-loses-to-hover',
    group: 'conditions',
    element: 'button',
    props: { disabled: true },
    rules: { a: "{ backgroundColor: { default: 'white', ':disabled': '#dddddd', ':hover': '#aaaaaa' } }" },
    style: ['a'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [background({}, rgb('#dddddd'), ':disabled applies'), background({ pointer: 'hover' }, rgb('#aaaaaa'), ':hover (130) beats :disabled (92)')],
  },
  {
    name: 'focus-visible-priority',
    group: 'conditions',
    props: { tabIndex: 0 },
    rules: { a: "{ backgroundColor: { default: 'white', ':focus-visible': '#ffffaa', ':hover': '#aaaaaa' } }" },
    style: ['a'],
    needs: ['pointer-state', 'focus-state', 'conditions', 'computed-read'],
    checks: [
      background({ focus: 'keyboard' }, rgb('#ffffaa')),
      background({ focus: 'keyboard', pointer: 'hover' }, rgb('#aaaaaa'), 'StyleX 0.19.2 gives :focus-visible the fallback priority 40: :hover (130) beats it (spec 11)'),
      background({ focus: 'pointer' }, rgb('#aaaaaa'), 'pointer focus is not focus-visible; the pointer hovers the element'),
    ],
  },
  {
    name: 'focus-beats-focus-visible',
    group: 'conditions',
    props: { tabIndex: 0 },
    rules: { a: "{ backgroundColor: { default: 'white', ':focus-visible': '#ffffaa', ':focus': '#bbbbbb' } }" },
    style: ['a'],
    needs: ['focus-state', 'conditions', 'computed-read'],
    checks: [background({ focus: 'keyboard' }, rgb('#bbbbbb'), ':focus (150) beats :focus-visible (40); both match')],
  },
  {
    name: 'focus-within',
    group: 'conditions',
    child: 'input',
    rules: { a: "{ backgroundColor: { default: 'white', ':focus-within': '#eeeeff' } }" },
    style: ['a'],
    needs: ['focus-state', 'conditions', 'computed-read'],
    checks: [background({}, 'rgb(255, 255, 255)'), background({ focus: 'keyboard' }, rgb('#eeeeff'), 'the field inside is focused')],
  },
  {
    name: 'media-over-every-pseudo',
    group: 'conditions',
    props: { tabIndex: 0 },
    rules: { a: "{ color: { default: 'black', ':hover': 'red', ':focus': 'blue', ':active': 'orange', '@media (min-width: 600px)': 'green' } }" },
    style: ['a'],
    needs: ['pointer-state', 'focus-state', 'conditions', 'computed-read'],
    checks: [
      color({ ...NARROW, pointer: 'down' }, 'rgb(255, 165, 0)', ':active alone below the breakpoint'),
      color({ ...WIDE, pointer: 'down' }, GREEN, 'media (200) beats :active (170), :focus (150) and :hover (130)'),
      color({ ...WIDE, focus: 'keyboard' }, GREEN),
    ],
  },
  //#endregion

  //#region combined: conditions inside conditions add their priorities
  {
    name: 'pseudo-inside-media',
    group: 'combined',
    rules: { a: "{ color: { default: 'black', '@media (min-width: 600px)': { default: 'blue', ':hover': 'red' } } }" },
    style: ['a'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [color({ ...NARROW }, BLACK), color({ ...NARROW, pointer: 'hover' }, BLACK, 'the pseudo-class only counts inside the media query'), color({ ...WIDE }, BLUE), color({ ...WIDE, pointer: 'hover' }, RED)],
  },
  {
    name: 'media-inside-pseudo',
    group: 'combined',
    rules: { a: "{ color: { default: 'black', ':hover': { default: 'red', '@media (min-width: 600px)': 'green' } } }" },
    style: ['a'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [color({ ...WIDE }, BLACK, 'not hovered: the default'), color({ ...NARROW, pointer: 'hover' }, RED), color({ ...WIDE, pointer: 'hover' }, GREEN)],
  },
  {
    name: 'combined-adds-priorities',
    group: 'combined',
    rules: { a: "{ color: { default: 'black', ':hover': 'red', '@media (min-width: 600px)': { default: 'blue', ':hover': 'green' } } }" },
    style: ['a'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [
      color({ ...NARROW, pointer: 'hover' }, RED, ':hover alone (130)'),
      color({ ...WIDE }, BLUE, 'media alone (200)'),
      color({ ...WIDE, pointer: 'hover' }, GREEN, 'media and :hover together (330) beat media alone (200) and :hover alone (130)'),
    ],
  },
  {
    name: 'combined-beats-active',
    group: 'combined',
    props: { tabIndex: 0 },
    rules: { a: "{ color: { default: 'black', ':active': 'orange', '@media (min-width: 600px)': { default: 'blue', ':hover': 'green' } } }" },
    style: ['a'],
    needs: ['pointer-state', 'focus-state', 'conditions', 'computed-read'],
    checks: [color({ ...WIDE, pointer: 'down' }, GREEN, 'pressed means hovered and active: media with :hover (330) beats :active (170)')],
  },
  //#endregion

  //#region merge: several rules in one style
  {
    name: 'last-rule-wins',
    group: 'merge',
    rules: { a: "{ color: 'red' }", b: "{ color: 'blue' }" },
    style: ['a', 'b'],
    needs: ['computed-read'],
    checks: [color({}, BLUE)],
  },
  {
    name: 'last-rule-wins-reversed',
    group: 'merge',
    rules: { a: "{ color: 'red' }", b: "{ color: 'blue' }" },
    style: ['b', 'a'],
    needs: ['computed-read'],
    checks: [color({}, RED)],
  },
  {
    name: 'longhand-then-shorthand',
    group: 'merge',
    rules: { a: '{ marginTop: 4 }', b: '{ margin: 8 }' },
    style: ['a', 'b'],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'margin-top', expect: '4px', why: 'a longhand beats a shorthand whatever the order (property-specificity)' },
      { when: {}, property: 'margin-left', expect: '8px' },
    ],
  },
  {
    name: 'shorthand-then-longhand',
    group: 'merge',
    rules: { a: '{ margin: 8 }', b: '{ marginTop: 4 }' },
    style: ['a', 'b'],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'margin-top', expect: '4px' },
      { when: {}, property: 'margin-bottom', expect: '8px' },
    ],
  },
  {
    name: 'padding-three-levels',
    group: 'merge',
    rules: { a: '{ padding: 8 }', b: '{ paddingInline: 4 }', c: '{ paddingLeft: 2 }' },
    style: ['a', 'b', 'c'],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'padding-top', expect: '8px' },
      { when: {}, property: 'padding-right', expect: '4px', why: 'logical beats the shorthand' },
      { when: {}, property: 'padding-left', expect: '2px', why: 'physical beats logical' },
    ],
  },
  {
    name: 'null-removes-a-value',
    group: 'merge',
    rules: { a: "{ color: 'red' }", b: '{ color: null }' },
    style: ['a', 'b'],
    needs: ['computed-read'],
    checks: [color({}, BLACK, 'the inherited colour applies again')],
  },
  {
    name: 'later-value-replaces-conditions',
    group: 'merge',
    rules: { a: "{ color: { default: 'red', ':hover': 'blue' } }", b: "{ color: 'green' }" },
    style: ['a', 'b'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [color({}, GREEN), color({ pointer: 'hover' }, GREEN, 'the later plain value replaces the whole property, conditions included')],
  },
  {
    name: 'later-conditions-replace-value',
    group: 'merge',
    rules: { a: "{ color: 'green' }", b: "{ color: { default: 'red', ':hover': 'blue' } }" },
    style: ['a', 'b'],
    needs: ['pointer-state', 'conditions', 'computed-read'],
    checks: [color({}, RED), color({ pointer: 'hover' }, BLUE)],
  },
  {
    name: 'dynamic-rule-then-static',
    group: 'merge',
    rules: { dyn: '(w: number) => ({ width: w })', wide: '{ width: 300 }' },
    style: ['dyn(37)', 'wide'],
    needs: ['computed-read'],
    checks: [width({}, '300px', 'the later static rule replaces the dynamic value')],
  },
  {
    name: 'static-then-dynamic-rule',
    group: 'merge',
    rules: { dyn: '(w: number) => ({ width: w })', wide: '{ width: 300 }' },
    style: ['wide', 'dyn(37)'],
    needs: ['computed-read'],
    checks: [width({}, '37px')],
  },
  //#endregion

  //#region themes and variables
  {
    name: 'theme-applies-in-its-subtree',
    group: 'themes',
    rules: { a: '{ color: colors.accent, backgroundColor: colors.bg }' },
    style: ['a'],
    needs: ['theme', 'computed-read'],
    checks: [color({}, rgb('#4169e1'), 'outside any theme: the default of the variable'), background({}, 'rgb(255, 255, 255)')],
  },
  {
    name: 'theme-overrides-variables',
    group: 'themes',
    rules: { a: '{ color: colors.accent, backgroundColor: colors.bg }' },
    style: ['a'],
    themes: ['brand'],
    needs: ['theme', 'computed-read'],
    checks: [color({}, rgb('#dc143c')), background({}, rgb('#e6e6fa'))],
  },
  {
    name: 'nested-theme-resets-its-group-to-defaults',
    group: 'themes',
    rules: { a: '{ color: colors.accent, backgroundColor: colors.bg }' },
    style: ['a'],
    themes: ['brand', 'gold'],
    needs: ['theme', 'computed-read'],
    checks: [
      color({}, rgb('#ffd700'), 'the inner theme sets accent'),
      background({}, 'rgb(255, 255, 255)', 'NOT the outer theme\'s lavender: StyleX\'s theme object also carries the class of its variable group, which declares every variable of the group at its default on the same element. A nested theme starts from the defaults of the variables of its own group (spec 11 says parent values are copied: it must be changed, see delivery/06-web.md)'),
    ],
  },
  {
    name: 'later-theme-of-a-group-replaces-the-earlier-in-one-style-array',
    group: 'themes',
    rules: { a: '{ color: colors.accent, backgroundColor: colors.bg }' },
    style: ['a'],
    themes: [['brand', 'gold']],
    needs: ['theme', 'computed-read'],
    checks: [
      color({}, rgb('#ffd700'), 'gold is the later theme'),
      background({}, 'rgb(255, 255, 255)', 'gold does not set bg and brand is gone entirely: bg is the default of the variable, not brand\'s lavender'),
    ],
  },
  {
    name: 'the-order-of-two-themes-of-a-group-in-one-style-array-decides',
    group: 'themes',
    rules: { a: '{ color: colors.accent, backgroundColor: colors.bg }' },
    style: ['a'],
    themes: [['gold', 'brand']],
    needs: ['theme', 'computed-read'],
    checks: [color({}, rgb('#dc143c'), 'brand is the later theme here'), background({}, rgb('#e6e6fa'))],
  },
  {
    name: 'nested-themes-of-two-groups-compose',
    group: 'themes',
    rules: { a: '{ color: fg.text, backgroundColor: colors.bg }' },
    style: ['a'],
    themes: ['brand', 'navy'],
    needs: ['theme', 'conditions', 'computed-read'],
    checks: [
      color({}, 'rgb(0, 0, 128)', 'the inner theme is of the group fg'),
      background({}, rgb('#e6e6fa'), 'the outer theme is of the group colors: a theme of another group leaves it alone'),
      color({ scheme: 'dark' }, 'rgb(255, 255, 0)'),
    ],
  },
  {
    name: 'removing-a-theme-restores-the-outer-values',
    group: 'themes',
    rules: { a: '{ color: colors.accent }' },
    style: ['a'],
    themes: ['brand'],
    needs: ['theme', 'computed-read'],
    checks: [color({}, rgb('#dc143c'), 'inside brand; the case `theme-applies-in-its-subtree` has the same element outside it')],
  },
  {
    name: 'variable-default-follows-media',
    group: 'themes',
    rules: { a: '{ color: fg.text }' },
    style: ['a'],
    needs: ['theme', 'conditions', 'computed-read'],
    checks: [color({ scheme: 'light' }, BLACK), color({ scheme: 'dark' }, 'rgb(255, 255, 255)')],
  },
  {
    name: 'theme-with-media-override',
    group: 'themes',
    rules: { a: '{ color: fg.text }' },
    style: ['a'],
    themes: ['navy'],
    needs: ['theme', 'conditions', 'computed-read'],
    checks: [color({ scheme: 'light' }, 'rgb(0, 0, 128)'), color({ scheme: 'dark' }, 'rgb(255, 255, 0)')],
  },
  {
    name: 'variable-with-hover',
    group: 'themes',
    rules: { a: "{ color: { default: colors.accent, ':hover': 'red' } }" },
    style: ['a'],
    themes: ['brand'],
    needs: ['pointer-state', 'theme', 'conditions', 'computed-read'],
    checks: [color({}, rgb('#dc143c')), color({ pointer: 'hover' }, RED)],
  },
  {
    name: 'constant-as-media-key',
    group: 'themes',
    rules: { a: "{ color: { default: 'black', [bp.wide]: 'green' }, width: { default: 10, [bp.mid]: 100, [bp.wide]: 200 } }" },
    style: ['a'],
    needs: ['conditions', 'computed-read'],
    checks: [color({ ...NARROW }, BLACK), color({ ...WIDE }, GREEN), width({ width: 300 }, '10px'), width({ width: 500 }, '100px'), width({ width: 800 }, '200px', 'the later key wins, constants or not')],
  },
  //#endregion

  //#region tag defaults against styles
  {
    name: 'heading-default-and-style',
    group: 'tag-defaults',
    element: 'h1',
    rules: { a: '{ fontSize: 10 }' },
    style: ['a'],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'font-size', expect: '10px', why: 'a style beats the tag default (1.5rem)' },
      { when: {}, property: 'font-weight', expect: '700', why: 'the default weight stays' },
    ],
  },
  {
    name: 'heading-default-alone',
    group: 'tag-defaults',
    element: 'h2',
    rules: {},
    style: [],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'font-size', expect: '24px' },
      { when: {}, property: 'font-weight', expect: '700' },
      { when: {}, property: 'margin-top', expect: '0px' },
    ],
  },
  {
    name: 'strong-weight-style',
    group: 'tag-defaults',
    element: 'strong',
    rules: { a: '{ fontWeight: 400 }' },
    style: ['a'],
    needs: ['computed-read'],
    checks: [{ when: {}, property: 'font-weight', expect: '400' }],
  },
  {
    name: 'tag-default-against-conditional-style',
    group: 'tag-defaults',
    element: 'strong',
    rules: { a: "{ fontWeight: { default: 400, '@media (min-width: 600px)': 900 } }" },
    style: ['a'],
    needs: ['conditions', 'computed-read'],
    checks: [
      { when: NARROW, property: 'font-weight', expect: '400', why: 'the style\'s default beats the tag default' },
      { when: WIDE, property: 'font-weight', expect: '900' },
    ],
  },
  {
    name: 'button-border-default-and-style',
    group: 'tag-defaults',
    element: 'button',
    rules: {},
    style: [],
    needs: ['computed-read'],
    checks: [{ when: {}, property: 'border-top-width', expect: '1px', why: 'the tag default' }],
  },
  {
    name: 'button-border-zero',
    group: 'tag-defaults',
    element: 'button',
    rules: { zero: '{ borderWidth: 0 }' },
    style: ['zero'],
    needs: ['computed-read'],
    checks: [{ when: {}, property: 'border-top-width', expect: '0px' }],
  },
  {
    name: 'button-border-three',
    group: 'tag-defaults',
    element: 'button',
    rules: { three: '{ borderWidth: 3 }' },
    style: ['three'],
    needs: ['computed-read'],
    checks: [{ when: {}, property: 'border-top-width', expect: '3px' }],
  },
  {
    name: 'reset-against-style',
    group: 'tag-defaults',
    rules: { b: "{ flexDirection: 'row', flexShrink: 1, position: 'absolute' }" },
    style: ['b'],
    needs: ['computed-read'],
    checks: [
      { when: {}, property: 'flex-direction', expect: 'row', why: 'the box default is column; a style beats it' },
      { when: {}, property: 'flex-shrink', expect: '1', why: 'the box default is 0' },
      { when: {}, property: 'position', expect: 'absolute', why: 'the box default is relative' },
    ],
  },
  {
    name: 'display-none-beats-the-reset',
    group: 'tag-defaults',
    rules: { a: "{ display: 'none' }" },
    style: ['a'],
    needs: ['computed-read'],
    checks: [{ when: {}, property: 'display', expect: 'none', why: 'the reset is in a lower cascade layer' }],
  },
  //#endregion
]
