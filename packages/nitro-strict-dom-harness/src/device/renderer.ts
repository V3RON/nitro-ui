import type { ReactNode } from 'react'
import type { Rect, WebStyle } from '../fixture'

/**
 * Anything that can report where it is on screen. NitroUI's `ViewRef` satisfies it today (`getFrameInWindow()`); the `html.*`
 * renderer of milestone 04 adapts a `StrictElement` with `getBoundingClientRect()` (milestone 17 provides it; until then
 * `getFrameInWindow()` on the native instance), most simply with {@link frameSourceOf}. Coordinates are in points and need only
 * share one origin: the runner subtracts the wrapper's.
 *
 * `getFrameInWindow()` must return a plain `{ x, y, width, height }` object of numbers: not a class instance, a hybrid object, a
 * `DOMRect` or an object with getters. The runner copies the four numbers (`plainFrame`) and logs them, and a number that is
 * missing or not finite is a failure of the fixture (`missing` in the report), never a pass.
 */
export type FrameSource = { getFrameInWindow(): Rect }

/** Adapts any reader of a rectangle (`getBoundingClientRect()`, a native `getFrame()`) to a {@link FrameSource} that returns a plain object. */
export function frameSourceOf(read: () => { x: number; y: number; width: number; height: number }): FrameSource {
  return {
    getFrameInWindow() {
      const frame = read()
      return { x: frame.x, y: frame.y, width: frame.width, height: frame.height }
    },
  }
}

/** A ref callback. The runner passes one per node and uses it to find the node again. */
export type NodeRef = (instance: FrameSource | null) => void

export type BoxProps = {
  /** The fixture node id, or `$wrapper`. Renderers may set it as `data-testid` once the element supports it. */
  id: string
  /** The style as the fixture wrote it, in the web shape of `WebStyle`. Absent for a node without a style. */
  style: WebStyle | undefined
  /** A distinct 0xRRGGBBAA background so a failure can be looked at. Paint is not compared. */
  color: number
  nodeRef: NodeRef
  /** Set for a text leaf: the string, drawn in Ahem at 10 px with a 12 px line height (`textFont` in `fixture.ts`). Such a node has no children. */
  text?: string
  /**
   * The node's style as a compiled static rule (an entry of the `css.create` module generated for this fixture), when one
   * exists. Absent today: the generated modules are prepared (`bun run parity styles`) and wait for the compiler of milestone 03.
   * A renderer that can use it (`html.*`) passes it as `style` and falls back to the dynamic path with `style` when it is absent.
   */
  rule?: unknown
  children: ReactNode
}

/**
 * The one interface a device renderer implements. The runner builds the fixture tree (a fixed-size wrapper around the nodes,
 * every node a box) and asks the renderer for each box. Today `viewRenderer` renders NitroUI `View` with `layout` and
 * `style`; milestone 04 adds `htmlRenderer` that renders `html.div` and then replaces it in `./current.ts`, which is the
 * only line that chooses the renderer.
 */
export interface DeviceRenderer {
  /** Names the renderer in logs and reports, for example `nitro-view` or `html-div`. */
  readonly name: string
  /**
   * The renderer changes the layout node of a view after the commit (from a ref, which React runs after NitroUI solved the layout of
   * that commit), so the runner commits the tree once more to solve it again. `html.*` sets its layout properties before the first
   * solve and does not need this.
   */
  readonly relayoutAfterMount?: boolean
  /** The same, but only for fixtures with a text leaf: only those boxes are changed from a ref. */
  readonly relayoutForText?: boolean
  box(props: BoxProps): ReactNode
}
