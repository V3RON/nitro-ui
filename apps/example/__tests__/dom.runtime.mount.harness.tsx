import { useState } from 'react'
import { describe, expect, it, render, waitFor } from 'nitro-ui-harness'
import { View } from 'nitro-ui-renderer'
import { STATE_ACTIVE, STATE_HOVER } from 'nitro-strict-dom/shared'
import { flushNow, resetStats, setElementState, stats } from 'nitro-strict-dom/runtime'
import { countNativeCalls } from '../dom-runtime/counting'
import { Div, capture, near, record } from '../dom-runtime/elements'
import * as rules from '../dom-runtime/rules'

// The runtime (milestone 04) against real native views and the real layout engine. The host-side
// tests in packages/nitro-strict-dom/test/runtime count every call of the whole fake native layer;
// these check that real views and the engine agree, and that the counters hold on a device.

function frameOf(value: unknown): { x: number; y: number; width: number; height: number } {
  if (value === null || typeof value !== 'object' || !('getFrame' in value) || typeof value.getFrame !== 'function') throw new Error('Missing view')
  const frame: unknown = value.getFrame()
  if (frame === null || typeof frame !== 'object') throw new Error('Missing frame')
  return frame as { x: number; y: number; width: number; height: number }
}

describe('nitro-strict-dom runtime - html.div on a device', () => {
  it('mounts with the values of its rule, and the same frame as the equivalent View', async () => {
    const div = capture()
    const inner = capture()
    const view = capture()
    const viewInner = capture()
    await render(
      <View>
        <Div ref={div.set} style={rules.card}>
          <Div ref={inner.set} style={rules.row} />
        </Div>
        <View
          ref={view.set}
          layout={{ width: 120, height: 48, marginBottom: 4, padding: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: 6, borderWidth: 1 }}
          style={{ background: 0x104060ff, opacity: 0.9, cornerRadius: 8, borderColor: 0xffffffff }}
        >
          <View ref={viewInner.set} layout={{ height: 16 }} />
        </View>
      </View>,
    )
    const native = record(div).view
    expect(native.backgroundColor).toBe(0x104060ff)
    expect(native.opacity).toBeCloseTo(0.9, 5)
    expect(native.cornerRadius).toBe(8)
    expect(native.borderWidth).toBe(1)
    expect(native.borderColor).toBe(0xffffffff)
    const frame = native.getFrame()
    expect({ width: frame.width, height: frame.height, y: frame.y }).toEqual({ width: near(120), height: near(48), y: 0 })
    expect(frameOf(view.current)).toEqual({ ...frame, y: near(52) })
    // The children sit at the same place inside both: border, padding and centering agree.
    expect(frameOf(viewInner.current)).toEqual(record(inner).view.getFrame())
  })

  it('a three-rule array and a percentage resolve like the single rule', async () => {
    const merged = capture()
    const half = capture()
    await render(
      <Div style={rules.size}>
        <Div ref={merged.set} style={[rules.base, rules.size, rules.tone]} />
        <Div ref={half.set} style={rules.half} />
      </Div>,
    )
    const native = record(merged).view
    expect(native.backgroundColor).toBe(0x104060ff)
    expect(native.opacity).toBeCloseTo(0.9, 5)
    expect(native.borderWidth).toBe(1)
    const frame = native.getFrame()
    expect({ width: frame.width, height: frame.height }).toEqual({ width: near(120), height: near(48) })
    const halfFrame = record(half).view.getFrame()
    expect({ width: halfFrame.width, height: halfFrame.height }).toEqual({ width: near(60), height: near(20) })
  })

  it('a ref is the element record, and the native view points back at it', async () => {
    const outer = capture()
    const inner = capture()
    await render(
      <Div ref={outer.set} style={rules.card}>
        <Div ref={inner.set} style={rules.row} />
      </Div>,
    )
    const outerElement = record(outer)
    const innerElement = record(inner)
    expect(innerElement.parent).toBe(outerElement)
    const nativeParent = innerElement.view.parent
    expect(nativeParent === outerElement.view).toBe(true)
    expect(typeof innerElement.view.layoutNodePtr).toBe('number')
    expect(innerElement.view.getFrame().height).toBeCloseTo(16, 0)
  })

  it('acceptance 3: re-rendering a parent 100 times with unchanged child styles makes no call on any element view', async () => {
    const refs = Array.from({ length: 40 }, () => capture())
    const parent = capture()
    let revision = 0
    // New elements, new style arrays and new dynamic rule objects on every render, so React cannot bail out.
    const tree = () => {
      revision += 1
      return (
        <Div ref={parent.set} style={rules.row} key="parent">
          {Array.from({ length: 10 }, (_, index) => (
            <Div key={index} ref={refs[index * 4]?.set} style={rules.card}>
              <Div ref={refs[index * 4 + 1]?.set} style={[rules.base, rules.size, rules.tone]} />
              <Div ref={refs[index * 4 + 2]?.set} style={[rules.base, null, revision < 0 && rules.row, [rules.tone]]} />
              <Div ref={refs[index * 4 + 3]?.set} style={[rules.size, rules.sized(index + 1)]} />
            </Div>
          ))}
        </Div>
      )
    }
    const view = await render(tree())
    const counter = countNativeCalls()
    try {
      counter.watch(record(parent).view)
      for (const ref of refs) counter.watch(record(ref).view)
      resetStats()
      counter.reset()
      for (let round = 0; round < 100; round++) await view.rerender(tree())
      const counts = counter.snapshot()
      // What is left is the layout pass the renderer runs in every commit.
      expect(counts).toEqual({ 'layout.NLApplyLayout': 100, 'layout.NLNodeFromHandle': 100, 'layout.NLSolve': 100 })
      expect(stats.flushes).toBe(0)
      expect(stats.elementsFlushed).toBe(0)
      expect(stats.merges).toBe(0)
      expect(stats.resolves).toBe(0)
      expect(stats.slotWrites).toBe(0)
    } finally {
      counter.restore()
    }
  })

  it('the counter does see a write when a style changes', async () => {
    const ref = capture()
    const view = await render(<Div ref={ref.set} style={rules.rowInitial} />)
    const counter = countNativeCalls()
    try {
      counter.watch(record(ref).view)
      counter.reset()
      await view.rerender(<Div ref={ref.set} style={rules.rowUpdated} />)
      expect(counter.snapshot()).toEqual({
        'layout.NLApplyLayout': 1,
        'layout.NLNodeFromHandle': 1,
        'layout.NLSetHeight': 1,
        'layout.NLSolve': 1,
        'view.afterUpdate': 1,
        'view.opacity=': 1,
        'view.setBackgroundColor': 1,
      })
    } finally {
      counter.restore()
    }
    expect(record(ref).view.backgroundColor).toBe(0x306080ff)
  })

  it('acceptance 4: a state bit changes the native background with no React commit, and later commits leave it', async () => {
    const ref = capture()
    let renders = 0
    let setOther: (value: number) => void = () => {}
    function Sibling() {
      const [value, setValue] = useState(0)
      setOther = setValue
      renders += 1
      return <Div style={value === 0 ? rules.rowInitial : rules.rowUpdated} />
    }
    function App() {
      renders += 1
      return (
        <Div>
          <Div ref={ref.set} style={rules.hoverable} />
          <Sibling />
        </Div>
      )
    }
    const view = await render(<App />)
    const element = record(ref)
    const native = element.view
    expect(native.backgroundColor).toBe(0x104060ff)
    const rendersBefore = renders
    const counter = countNativeCalls()
    try {
      counter.watch(native)
      counter.reset()
      setElementState(element, STATE_HOVER, true)
      flushNow()
      // The setter and, after it, afterUpdate.
      expect(counter.snapshot()).toEqual({ 'view.setBackgroundColor': 1, 'view.afterUpdate': 1 })
    } finally {
      counter.restore()
    }
    expect(native.backgroundColor).toBe(0x306080ff)
    expect(renders).toBe(rendersBefore)
    // An unrelated commit of a sibling.
    setOther(1)
    await waitFor(() => expect(renders).toBe(rendersBefore + 1))
    expect(native.backgroundColor).toBe(0x306080ff)
    // A commit that renders the hovered element again with the same rule.
    await view.rerender(<App />)
    expect(native.backgroundColor).toBe(0x306080ff)
    setElementState(element, STATE_HOVER, false)
    // Without flushNow(): the runtime flushes in a microtask.
    await Promise.resolve()
    expect(native.backgroundColor).toBe(0x104060ff)
    // A bit that no variant reads does nothing.
    const flushes = stats.flushes
    setElementState(element, STATE_ACTIVE, true)
    flushNow()
    expect(stats.flushes).toBe(flushes)
  })

  it('a state bit that changes the height gets a layout pass with no React commit', async () => {
    const ref = capture()
    const below = capture()
    let renders = 0
    function App() {
      renders += 1
      return (
        <Div>
          <Div ref={ref.set} style={rules.hoverGrows} />
          <Div ref={below.set} style={rules.row} />
        </Div>
      )
    }
    await render(<App />)
    const element = record(ref)
    expect(element.view.getFrame().height).toBeCloseTo(40, 0)
    expect(record(below).view.getFrame().y).toBeCloseTo(40, 0)
    const rendersBefore = renders
    setElementState(element, STATE_HOVER, true)
    await waitFor(() => expect(element.view.getFrame().height).toBeCloseTo(60, 0))
    expect(record(below).view.getFrame().y).toBeCloseTo(60, 0)
    expect(renders).toBe(rendersBefore)
  })

  it('display none takes the element out of layout and brings it back', async () => {
    const hidden = capture()
    const below = capture()
    let setNone: (value: boolean) => void = () => {}
    function App() {
      const [on, set] = useState(true)
      setNone = set
      return (
        <Div>
          <Div ref={hidden.set} style={on ? [rules.size, rules.none] : rules.size} />
          <Div ref={below.set} style={rules.row} />
        </Div>
      )
    }
    await render(<App />)
    expect(record(below).view.getFrame().y).toBeCloseTo(0, 0)
    setNone(false)
    await waitFor(() => expect(record(below).view.getFrame().y).toBeCloseTo(48, 0))
    setNone(true)
    await waitFor(() => expect(record(below).view.getFrame().y).toBeCloseTo(0, 0))
  })

  it('overflow hidden clips the view', async () => {
    const ref = capture()
    await render(<Div ref={ref.set} style={rules.clip} />)
    expect(record(ref).view.clipsToBounds).toBe(true)
  })

  it('a border takes the colour of the element, which changes it when it changes above', async () => {
    const ref = capture()
    let setStyle: (value: boolean) => void = () => {}
    function App() {
      const [on, set] = useState(false)
      setStyle = set
      return (
        <Div style={on ? rules.colored : null}>
          <Div ref={ref.set} style={rules.bordered} />
        </Div>
      )
    }
    await render(<App />)
    const native = record(ref).view
    expect(native.borderWidth).toBe(2)
    // The initial colour: black.
    expect(native.borderColor).toBe(0x000000ff)
    setStyle(true)
    await waitFor(() => expect(native.borderColor).toBe(0x336699ff))
  })

  it('em follows an inherited font size, and logical margins follow the direction of an ancestor', async () => {
    const em = capture()
    const start = capture()
    await render(
      <Div>
        <Div style={rules.big}>
          <Div ref={em.set} style={rules.em} />
        </Div>
        <Div style={rules.rtl}>
          <Div ref={start.set} style={rules.start} />
        </Div>
      </Div>,
    )
    expect(record(em).view.getFrame().width).toEqual(near(40))
    // The start margin is on the right in right-to-left: the element is pushed to the left of a stretched parent.
    const parentWidth = record(start).parent?.view.getFrame().width ?? 0
    expect(record(start).view.getFrame().x).toEqual(near(0))
    expect(parentWidth).toBeGreaterThan(30)
  })
})
