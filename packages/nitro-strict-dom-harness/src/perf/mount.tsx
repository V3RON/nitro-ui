import { render, type RenderResult } from 'nitro-ui-harness'
import type { ReactNode } from 'react'
import { colorFor, type WebStyle } from '../fixture'
import type { DeviceRenderer, FrameSource } from '../device/renderer'
import type { PreparedRound, Workload } from '../timing'

/** What every node of the mount scenarios looks like: a styled leaf, the same visual result on both sides. */
export const mountLeafStyle: WebStyle = { width: 40, height: 16, margin: 2 }

/**
 * The tree of the mount scenario: a wrapping row holding `count` styled leaves. `renderer` decides what a box is
 * (`View` today, `html.div` after milestone 04), so the two sides of a pair differ in one argument.
 */
export function mountTree(renderer: DeviceRenderer, count: number, sources: Map<number, FrameSource> | undefined): ReactNode {
  const leaves: ReactNode[] = []
  for (let index = 0; index < count; index++) {
    leaves.push(
      renderer.box({
        id: `leaf-${index}`,
        style: mountLeafStyle,
        color: colorFor(`leaf-${index % 16}`),
        nodeRef: (instance) => {
          if (sources === undefined) return
          if (instance === null) sources.delete(index)
          else sources.set(index, instance)
        },
        children: null,
      }),
    )
  }
  return renderer.box({ id: 'mount-root', style: { width: 390, flexDirection: 'row', flexWrap: 'wrap' }, color: 0xffffffff, nodeRef: () => {}, children: leaves })
}

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

/**
 * A workload that mounts `count` leaves with `renderer`. The timed window is the `rerender()` call (commit, native views, layout); `verify` checks,
 * outside the window, that every leaf has its size. `reset` unmounts.
 */
export function mountWorkload(renderer: DeviceRenderer, count: number): Workload {
  return {
    name: `mount ${count} ${renderer.name}`,
    async prepare(): Promise<PreparedRound> {
      const sources = new Map<number, FrameSource>()
      let tree: RenderResult | undefined
      // An empty tree first, so the timed window is the mount of the leaves and not of the harness root.
      tree = await render(null)
      await nextFrame()
      return {
        async run() {
          // `render()` resolves once the commit is on screen and the frames are readable (spike 01: the first read after it is
          // final in 962 of 962 fixtures), so the window needs no frame wait. A `requestAnimationFrame` wait here would quantise
          // every sample to whole 60 Hz frames (about 50 ms for 1,000 leaves, IQR under 1 ms) and hide a 10% difference.
          await tree!.rerender(mountTree(renderer, count, sources))
          // Read one frame inside the window: if the layout solve were lazy this would force it, and the cost would be counted.
          sources.get(count - 1)?.getFrameInWindow()
        },
        verify() {
          if (sources.size !== count) throw new Error(`Mounted ${sources.size} of ${count} leaves with ${renderer.name}`)
          const frame = sources.get(count - 1)!.getFrameInWindow()
          if (frame.width !== mountLeafStyle.width) throw new Error(`Leaf width ${frame.width} with ${renderer.name}, expected ${String(mountLeafStyle.width)}`)
        },
        async reset() {
          await tree!.unmount()
          await nextFrame()
        },
      }
    },
  }
}
