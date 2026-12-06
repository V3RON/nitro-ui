import { render, type RenderResult } from 'nitro-ui-harness'
import { median, frameAlignedShare } from '../timing'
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
export function mountTree(renderer: DeviceRenderer, count: number, sources: Map<number, FrameSource> | undefined, stamps?: MountStamps): ReactNode {
  const leaves: ReactNode[] = stamps === undefined ? [] : [<Stamp key="stamp" stamps={stamps} />]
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

/** Records when React first renders the mounted tree, so the wait before React starts can be told apart from the work after it. */
export type MountStamps = { renderedAt: number | undefined }

function Stamp({ stamps }: { stamps: MountStamps }): null {
  if (stamps.renderedAt === undefined) stamps.renderedAt = performance.now()
  return null
}

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

/**
 * A workload that mounts `count` leaves with `renderer`. The call is `rerender()` (commit, native views, layout) plus one frame read.
 *
 * Which part is the sample: `end-to-end` (the default) is the whole call; `work` is from the first render of the tree to the end of
 * the call. The review of milestone 02 saw 75 to 87% of the iOS Release samples within 1 ms of a 60 Hz multiple and suspected a
 * wait for the display inside the window. The scaling run (250, 500, 1,000 and 2,000 leaves) says otherwise: the time is linear in
 * the count (about 0.03 ms per leaf), React renders within about 0.5 ms of the call, and 1,000 leaves simply take about two frames'
 * worth, so the samples sit on a multiple by coincidence. The details (`waitMedianMs`, `workMedianMs`, `endToEndMedianMs`,
 * `endToEndFrameAligned`) are logged for every comparison so the claim can be checked on each run, and the suite warns when half the
 * samples align. `verify` checks, outside the window, that every leaf has its size. `reset` unmounts.
 */
export function mountWorkload(renderer: DeviceRenderer, count: number, window: 'work' | 'end-to-end' = 'end-to-end'): Workload {
  const waits: number[] = []
  const works: number[] = []
  const totals: number[] = []
  return {
    name: `mount ${count} ${renderer.name}`,
    details: () => ({ waitMedianMs: median(waits), workMedianMs: median(works), endToEndMedianMs: median(totals), endToEndFrameAligned: frameAlignedShare(totals) }),
    async prepare(): Promise<PreparedRound> {
      const sources = new Map<number, FrameSource>()
      const stamps: MountStamps = { renderedAt: undefined }
      let tree: RenderResult | undefined
      // An empty tree first, so the timed window is the mount of the leaves and not of the harness root.
      tree = await render(null)
      await nextFrame()
      return {
        async run() {
          const start = performance.now()
          // `render()` resolves once the commit is on screen and the frames are readable (spike 01: the first read after it is
          // final in 962 of 962 fixtures), so the window needs no frame wait of its own. A `requestAnimationFrame` wait here would quantise
          // every sample to whole 60 Hz frames (about 50 ms for 1,000 leaves, IQR under 1 ms) and hide a 10% difference.
          await tree!.rerender(mountTree(renderer, count, sources, stamps))
          // Read one frame inside the window: if the layout solve were lazy this would force it, and the cost would be counted.
          sources.get(count - 1)?.getFrameInWindow()
          const end = performance.now()
          const renderedAt = stamps.renderedAt ?? start
          waits.push(renderedAt - start)
          works.push(end - renderedAt)
          totals.push(end - start)
          return window === 'work' ? end - renderedAt : end - start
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
