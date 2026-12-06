import { createRef, type RefObject } from 'react'
import { expect, render } from 'nitro-ui-harness'
import { View, type ViewRef } from 'nitro-ui-renderer'

// The cross-build side of the DOM mount benchmark (milestone 02 of nitro-strict-dom). It mounts 1,000 styled leaves in a wrapping
// row through NitroUI's own `View`, the same tree the in-app pair in packages/nitro-strict-dom-harness mounts as its baseline,
// and is reported as a diagnostic. The suite stages this one file into the baseline and the candidate checkout, so it may import
// only what both have: it cannot import the harness package or `html.*`. The comparison of `html.div` against `View` inside one
// build is `bun run parity perf --release` there (spec 02, "Performance").
const leafLayout = { width: 40, height: 16, margin: 2 } as const
const count = 1000

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => { resolve() })
  })
}

export async function prepareDomMount() {
  const tree = await render(null)
  const leaves = Array.from({ length: count }, (_, index) => ({ key: index, view: createRef<ViewRef>() as RefObject<ViewRef | null> }))
  await nextFrame()
  return {
    async run() {
      await tree.rerender(
        <View layout={{ width: 390, flexDirection: 'row', flexWrap: 'wrap' }}>
          {leaves.map((leaf) => (
            <View key={leaf.key} ref={leaf.view} layout={leafLayout} style={{ background: 0x104060ff }} />
          ))}
        </View>,
      )
      await nextFrame()
    },
    verify() {
      const last = leaves[count - 1]!.view.current
      if (last === null || last.parent === undefined) throw new Error('The last leaf did not mount')
      expect(last.getFrame().width).toBe(leafLayout.width)
    },
  }
}
