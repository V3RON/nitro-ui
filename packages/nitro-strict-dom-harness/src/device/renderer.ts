import type { ReactNode } from 'react'
import type { Rect, WebStyle } from '../fixture'

/**
 * Anything that can report where it is on screen. NitroUI's `ViewRef` satisfies it today (`getFrameInWindow()`); the `html.*`
 * renderer of milestone 04 adapts a `StrictElement` with `getBoundingClientRect()` (milestone 17 provides it; until then
 * `getFrameInWindow()` on the native instance). Coordinates are in points and need only share one origin: the runner
 * subtracts the wrapper's.
 */
export type FrameSource = { getFrameInWindow(): Rect }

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
  box(props: BoxProps): ReactNode
}
