import { describe, expect, it, render } from 'nitro-ui-harness'
import { getViewLayoutNode, View } from 'nitro-ui-renderer'

// `NLSetWebSizing` (spec 07 finding 20) is set incrementally: the engine value of a node's width and height is recomputed when the
// declared size, the aspect ratio, the position, the parent's direction or overflow or the flag itself changes, not in a walk before
// every solve. The parity fixtures set the flag once at mount; these tests change each of those inputs after the first solve, and
// check that the flag off leaves NitroUI's behaviour alone (an auto size is capped at the parent's inner size).

type Source = { getFrameInWindow(): { x: number; y: number; width: number; height: number } }
type Node = ReturnType<typeof getViewLayoutNode>

const nodeOf = (source: Source) => getViewLayoutNode(source as unknown as Parameters<typeof getViewLayoutNode>[0])
const size = (source: Source) => {
  const frame = source.getFrameInWindow()
  // Rounded: Android snaps frames to the pixel grid (a 300 point box is 300.19 at 2.625x).
  return { width: Math.round(frame.width), height: Math.round(frame.height) }
}

/**
 * p (200 by 200, column) holding c (auto, two children of 150 high: 300 of content) and s (40 by 20).
 * q is an empty 200 by 200 row next to it. `flag` is `NLSetWebSizing` on c, set after the first solve like a ref callback does.
 */
async function mount(flag: boolean) {
  const refs: { p?: Source; c?: Source; s?: Source; q?: Source } = {}
  await render(
    <View>
    <View ref={(view: Source | null) => void (refs.p = view ?? undefined)} layout={{ width: 200, height: 200 }}>
      <View ref={(view: Source | null) => void (refs.c = view ?? undefined)}>
        <View layout={{ width: 50, height: 150 }} />
        <View layout={{ width: 60, height: 150 }} />
      </View>
      <View ref={(view: Source | null) => void (refs.s = view ?? undefined)} layout={{ width: 40, height: 20 }} />
    </View>
    <View ref={(view: Source | null) => void (refs.q = view ?? undefined)} layout={{ width: 200, height: 200, flexDirection: 'row' }} />
    </View>,
  )
  const p = refs.p!
  const c = refs.c!
  const s = refs.s!
  const pNode: Node = nodeOf(p)
  const qNode: Node = nodeOf(refs.q!)
  const cNode: Node = nodeOf(c)
  let top = pNode
  const none = nitroLayout.NLNullNode()
  for (let parent = nitroLayout.NLParent(top); parent !== none; parent = nitroLayout.NLParent(top)) top = parent
  const solve = () => {
    nitroLayout.NLSolve(top, 390, 844)
    nitroLayout.NLApplyLayout(top)
  }
  if (flag) nitroLayout.NLSetWebSizing(cNode, true)
  solve()
  return { p, c, s, pNode, qNode, cNode, solve }
}

describe('NLSetWebSizing, changed after the first solve', () => {
  it('lays an auto height out as its content in a column', async () => {
    const t = await mount(true)
    expect(size(t.c)).toEqual({ width: 200, height: 300 })
    expect(size(t.s)).toEqual({ width: 40, height: 20 })
  })

  it('lays it out as NitroUI does with the flag off: capped at the parent', async () => {
    const t = await mount(false)
    expect(size(t.c)).toEqual({ width: 200, height: 200 })
  })

  it('follows the flag being turned off and on again', async () => {
    const t = await mount(true)
    nitroLayout.NLSetWebSizing(t.cNode, false)
    t.solve()
    expect(size(t.c).height).toBe(200)
    nitroLayout.NLSetWebSizing(t.cNode, true)
    t.solve()
    expect(size(t.c).height).toBe(300)
  })

  it("follows the parent's direction", async () => {
    const t = await mount(true)
    nitroLayout.NLSetFlexDirection(t.pNode, nitroLayout.NLRow)
    t.solve()
    // A row: c is its content wide (the widest child) and stretched to the height of p.
    expect(size(t.c)).toEqual({ width: 60, height: 200 })
    nitroLayout.NLSetFlexDirection(t.pNode, nitroLayout.NLColumnReverse)
    t.solve()
    expect(size(t.c)).toEqual({ width: 200, height: 300 })
    nitroLayout.NLSetFlexDirection(t.pNode, nitroLayout.NLColumn)
    t.solve()
    expect(size(t.c)).toEqual({ width: 200, height: 300 })
  })

  it('keeps an auto size when the node has an aspect ratio, and returns to content when it is removed', async () => {
    const t = await mount(true)
    nitroLayout.NLSetWidth(t.cNode, 100, nitroLayout.NLPoint)
    nitroLayout.NLSetAspectRatio(t.cNode, 2)
    t.solve()
    expect(size(t.c)).toEqual({ width: 100, height: 50 })
    nitroLayout.NLSetAspectRatio(t.cNode, Number.NaN)
    t.solve()
    expect(size(t.c)).toEqual({ width: 100, height: 300 })
  })

  it('gives an absolutely positioned node a content height unless top and bottom size it', async () => {
    const t = await mount(true)
    nitroLayout.NLSetPositionType(t.cNode, nitroLayout.NLAbsolute)
    nitroLayout.NLSetInset(t.cNode, nitroLayout.NLTop, 0, nitroLayout.NLPoint)
    nitroLayout.NLSetInset(t.cNode, nitroLayout.NLLeft, 0, nitroLayout.NLPoint)
    t.solve()
    expect(size(t.c).height).toBe(300)
    nitroLayout.NLSetInset(t.cNode, nitroLayout.NLBottom, 0, nitroLayout.NLPoint)
    t.solve()
    expect(size(t.c).height).toBe(200)
    nitroLayout.NLSetInset(t.cNode, nitroLayout.NLBottom, Number.NaN, nitroLayout.NLPoint)
    t.solve()
    expect(size(t.c).height).toBe(300)
    nitroLayout.NLSetPositionType(t.cNode, nitroLayout.NLRelative)
    t.solve()
    expect(size(t.c).height).toBe(300)
  })

  it("follows the parent's overflow", async () => {
    const t = await mount(true)
    nitroLayout.NLSetOverflow(t.pNode, nitroLayout.NLOverflowScroll)
    t.solve()
    expect(size(t.c).height).toBe(300)
    nitroLayout.NLSetOverflow(t.pNode, nitroLayout.NLOverflowVisible)
    t.solve()
    expect(size(t.c).height).toBe(300)
  })

  it("keeps NitroUI's scroll container rule with the flag off", async () => {
    const t = await mount(false)
    nitroLayout.NLSetOverflow(t.pNode, nitroLayout.NLOverflowScroll)
    t.solve()
    expect(size(t.c).height).toBe(300)
    nitroLayout.NLSetOverflow(t.pNode, nitroLayout.NLOverflowVisible)
    t.solve()
    expect(size(t.c).height).toBe(200)
  })

  it('follows the node to another parent', async () => {
    const t = await mount(true)
    // c goes from the column p to the row q, and back (the React tree is restored before it unmounts).
    nitroLayout.NLRemoveChild(t.pNode, t.cNode)
    nitroLayout.NLAppendChild(t.qNode, t.cNode)
    t.solve()
    expect(size(t.c).width).toBe(60)
    nitroLayout.NLRemoveChild(t.qNode, t.cNode)
    nitroLayout.NLAppendChild(t.pNode, t.cNode)
    t.solve()
    expect(size(t.c)).toEqual({ width: 200, height: 300 })
  })

  it('does not change a node that is never flagged, in either direction', async () => {
    const t = await mount(false)
    expect(size(t.c)).toEqual({ width: 200, height: 200 })
    nitroLayout.NLSetFlexDirection(t.pNode, nitroLayout.NLRow)
    t.solve()
    expect(size(t.c).height).toBe(200)
    expect(size(t.c).width).toBeLessThan(200)
  })
})
