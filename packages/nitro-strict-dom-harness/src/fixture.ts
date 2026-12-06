// Platform-free. The Vite page, the Hermes bundle and the Bun host all load this file.

export type Length = number | `${number}%`

/**
 * The style shape of a fixture node: what a person writes for `html.*` (spec 03), restricted to what the layout fixtures
 * use. Names are web names: logical shorthands are `marginInline`, `paddingBlock` and so on, numbers are CSS px.
 * Precedence inside one object: a physical side wins over its logical axis, which wins over the shorthand
 * (StyleX `property-specificity`, spec 01), which is also how the NitroUI `layout` setter behaves.
 */
export type WebStyle = {
  position?: 'relative' | 'absolute'
  top?: Length
  right?: Length
  bottom?: Length
  left?: Length
  flexDirection?: 'column' | 'column-reverse' | 'row' | 'row-reverse'
  flexWrap?: 'nowrap' | 'wrap' | 'wrap-reverse'
  gap?: Length
  rowGap?: Length
  columnGap?: Length
  flexShrink?: number
  flexGrow?: number
  justifyContent?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly'
  alignItems?: 'flex-start' | 'flex-end' | 'center' | 'stretch'
  alignSelf?: 'auto' | 'flex-start' | 'flex-end' | 'center' | 'stretch'
  width?: Length
  height?: Length
  aspectRatio?: number
  minWidth?: Length
  maxWidth?: Length
  minHeight?: Length
  maxHeight?: Length
  margin?: 'auto' | Length
  marginInline?: 'auto' | Length
  marginBlock?: 'auto' | Length
  marginTop?: 'auto' | Length
  marginBottom?: 'auto' | Length
  marginLeft?: 'auto' | Length
  marginRight?: 'auto' | Length
  padding?: Length
  paddingTop?: Length
  paddingBottom?: Length
  paddingLeft?: Length
  paddingRight?: Length
  paddingInline?: Length
  paddingBlock?: Length
  overflow?: 'visible' | 'hidden' | 'scroll'
  borderWidth?: number
}

/**
 * A node. With `text` it is a text leaf: the string is drawn in the Ahem font at 10 px with a 12 px line height ({@link textFont}),
 * a `div` in the browser and NitroUI's `Text` on a device, and it has no children.
 */
export type FixtureNode = { id: string; style?: WebStyle; children?: FixtureNode[]; text?: string }

/** The font of every text leaf: Ahem (1 em square glyphs), so a character is 10 px wide and a line 12 px high on every platform. */
export const textFont = { family: 'Ahem', size: 10, lineHeight: 12 } as const

export type Fixture = {
  /** Unique across all fixtures. Also the test name on device. `<group>/<name>`. */
  name: string
  /** Free-form group label used in reports, for example `justify` or `finding-3`. */
  group: string
  /**
   * support.json keys this fixture speaks for, for example `property:flexWrap` or `value:justifyContent:space-between`.
   * When absent they are derived from the styles used (`featuresOf` in `features.ts`).
   */
  features?: string[]
  /** The node tree. It is placed inside a fixed-size wrapper, which is a column flex container like any other box. */
  root: FixtureNode
  /** The wrapper size. Defaults to 390 by 844. */
  viewport?: { width: number; height: number }
  /** Allowed difference per number in CSS px, for every platform. Overrides {@link platformTolerance}. */
  tolerance?: number
  /** Browser only: leave the reset's `min-width: 0; min-height: 0` out, to test what the reset buys. Such a fixture is a web-only control. */
  webResetWithoutMinSize?: boolean
  /** What a reader should expect, as free text. For findings it names the predicted difference. */
  note?: string
}

export const defaultViewport = { width: 390, height: 844 }

export type Platform = 'ios' | 'android'

/**
 * Geometry tolerance per platform in CSS px. iOS frames snap to whole points until finding 21 of spec 07 is fixed, so it
 * needs 1.0. Android passes the real scale and 0.5 is enough (largest rounding difference measured 0.381 px).
 */
export const platformTolerance: Record<Platform, number> = { ios: 1.0, android: 0.5 }

/** Device pixel ratio of the browser frames each platform is compared against: the iOS simulator is 3x, the Pixel 8 AVD at 420 dpi is 2.625x. */
export const platformDpr: Record<Platform, number> = { ios: 3, android: 2.625 }
export const browserDprs = [3, 2.625] as const

export type Rect = { x: number; y: number; width: number; height: number }
/** Frames by node id, relative to the wrapper's top left corner, in CSS px. */
export type Frames = Record<string, Rect>

/** The wrapper's id. It is measured too, which proves the origin subtraction. */
export const wrapperId = '$wrapper'

export function walk(node: FixtureNode, visit: (node: FixtureNode) => void) {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

export function nodeIds(fixture: Fixture): string[] {
  const ids: string[] = []
  walk(fixture.root, (node) => ids.push(node.id))
  return ids
}

/** A stable, distinguishable color per id so failures can be eyeballed. RGBA as 0xRRGGBBAA. */
export function colorFor(id: string): number {
  let hash = 2166136261
  for (let index = 0; index < id.length; index++) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619)
  const hue = (hash >>> 0) % 360
  const channel = (offset: number) => Math.round(160 + 80 * Math.cos(((hue + offset) * Math.PI) / 180))
  return ((channel(0) << 24) | (channel(120) << 16) | (channel(240) << 8) | 0xff) >>> 0
}
