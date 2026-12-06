import { beforeEach, expect, test } from 'bun:test'
import { useState } from 'react'
import { STATE_ACTIVE, STATE_HOVER } from '../../src/shared/format'
import { View, html, layoutValue, mount, nativeCalls, resetNativeCalls, rt, styleWriteCalls, totalNativeCalls } from './harness'
import * as rules from './rules'

type Props = { style?: unknown; children?: unknown; ref?: unknown }
const Div = html.div as unknown as (props: Props) => unknown

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
})

const CHILDREN = 100
const ROUNDS = 100

function children(make: (index: number, round: number) => unknown) {
  return (round: number) => (
    <Div>
      {Array.from({ length: CHILDREN }, (_, index) => (
        <Div key={index} style={make(index, round)} />
      ))}
    </Div>
  )
}

/** Mounts a tree of 100 children, then re-renders the parent 100 times and returns the native calls of the re-renders. */
function rerender(tree: (round: number) => unknown): { calls: Map<string, number>; work: typeof rt.stats } {
  const app = mount()
  app.render(tree(0) as never)
  const before = { ...rt.stats }
  resetNativeCalls()
  for (let round = 1; round <= ROUNDS; round++) app.render(tree(round) as never)
  const work = {
    ...rt.stats,
    merges: rt.stats.merges - before.merges,
    resolves: rt.stats.resolves - before.resolves,
    elementsFlushed: rt.stats.elementsFlushed - before.elementsFlushed,
    flushes: rt.stats.flushes - before.flushes,
    slotWrites: rt.stats.slotWrites - before.slotWrites,
  }
  return { calls: new Map(nativeCalls), work: work }
}

const VIEW_LAYOUT = { width: 10 }

function viewCalls(): Map<string, number> {
  const app = mount()
  const tree = (_round: number) => (
    <View>
      {Array.from({ length: CHILDREN }, (_, index) => (
        <View key={index} layout={VIEW_LAYOUT} />
      ))}
    </View>
  )
  app.render(tree(0))
  resetNativeCalls()
  for (let round = 1; round <= ROUNDS; round++) app.render(tree(round))
  return new Map(nativeCalls)
}

function expectNoStyleWork(result: ReturnType<typeof rerender>) {
  expect(result.work.merges).toBe(0)
  expect(result.work.resolves).toBe(0)
  expect(result.work.elementsFlushed).toBe(0)
  expect(result.work.flushes).toBe(0)
  expect(result.work.slotWrites).toBe(0)
  expect(styleWriteCalls()).toBe(0)
  expect(result.calls.get('view.afterUpdate') ?? 0).toBe(0)
  expect(result.calls.get('view.setHidden') ?? 0).toBe(0)
}

test('acceptance 3: 100 re-renders of a parent with unchanged static rules make no native call on any element and no style work', () => {
  const result = rerender(children(() => rules.card))
  expectNoStyleWork(result)
  // Nothing but what View's re-renders cost too: the layout pass of each commit.
  expect(new Map(result.calls)).toEqual(viewCalls())
})

test('acceptance 3: flat arrays of static rules, new array objects each render', () => {
  const result = rerender(children(() => [rules.card, rules.row, rules.grow]))
  expectNoStyleWork(result)
})

test('acceptance 3: nested arrays of static rules, which the renderer cannot skip, cost only the comparison', () => {
  const result = rerender(children(() => [rules.card, [rules.row, [rules.grow]]]))
  expectNoStyleWork(result)
  // The setter ran for each of them and found the same style.
  expect(rt.stats.styleSame).toBe(CHILDREN * ROUNDS)
})

test('acceptance 3: dynamic rules called with unchanged arguments, a new object per call', () => {
  const result = rerender(children((index) => rules.sized(index + 1)))
  expectNoStyleWork(result)
  expect(rt.stats.styleSame).toBe(CHILDREN * ROUNDS)
})

test('acceptance 3: dynamic rules next to static ones in an array, with different arguments per element', () => {
  const result = rerender(children((index) => [rules.card, rules.sized(index % 7), rules.tinted(0xff000000 + index)]))
  expectNoStyleWork(result)
})

test('a dynamic rule with a changed argument merges and writes once, for that element only', () => {
  const app = mount()
  const tree = (width: number) => (
    <Div>
      <Div style={rules.sized(1)} />
      <Div style={rules.sized(width)} />
    </Div>
  )
  app.render(tree(2))
  const before = { ...rt.stats }
  resetNativeCalls()
  app.render(tree(3))
  expect(rt.stats.merges - before.merges).toBe(1)
  expect(rt.stats.elementsFlushed - before.elementsFlushed).toBe(1)
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
  expect(layoutValue(app.root.children[0]?.children[1] as never, 'NLSetWidth')).toEqual([3, 0])
})

function capture<T>() {
  const box: { current: T | null; set: (value: T | null) => void } = {
    current: null,
    set: (value) => {
      if (value !== null) box.current = value
    },
  }
  return box
}
function record(box: { current: unknown }): InstanceType<typeof rt.DomElement> {
  if (!(box.current instanceof rt.DomElement)) throw new Error('missing record')
  return box.current
}

test('acceptance 4: a state bit changes the native background with no React commit', () => {
  const app = mount()
  let renders = 0
  const element = capture<unknown>()
  function Probe() {
    renders++
    return <Div ref={element.set} style={rules.hoverable} />
  }
  app.render(<Probe />)
  const view = app.root.children[0]
  if (view === undefined) throw new Error('no view')
  expect(view.backgroundColor).toBe(0x0000ffff)
  const solves = () => nativeCalls.get('layout.NLSolve') ?? 0
  const rendersBefore = renders
  resetNativeCalls()
  rt.setElementState(record(element), STATE_HOVER, true)
  rt.flushNow()
  expect(view.backgroundColor).toBe(0x00ff00ff)
  expect(renders).toBe(rendersBefore)
  // No commit: no layout pass from one either (a commit solves layout, and the colour is not a layout slot).
  expect(solves()).toBe(0)
  // One native colour write, then afterUpdate.
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(1)
  expect(nativeCalls.get('view.afterUpdate')).toBe(1)
  expect(styleWriteCalls()).toBe(1)
  rt.setElementState(record(element), STATE_HOVER, false)
  rt.flushNow()
  expect(view.backgroundColor).toBe(0x0000ffff)
  // A bit that no variant reads changes nothing and marks nothing.
  const flushes = rt.stats.flushes
  rt.setElementState(record(element), STATE_ACTIVE, true)
  rt.flushNow()
  expect(rt.stats.flushes).toBe(flushes)
})

test('a state bit change flushes in a microtask when nobody asks, and only layout changes ask for a layout pass', async () => {
  const app = mount()
  const hoverLayout = rules.rule([{ slot: 'width', value: 10 }], [{ slot: 'width', value: 20, condition: STATE_HOVER }])
  const paintRef = capture<unknown>()
  const layoutRef = capture<unknown>()
  app.render(
    <Div>
      <Div ref={paintRef.set} style={rules.hoverable} />
      <Div ref={layoutRef.set} style={hoverLayout} />
    </Div>,
  )
  const paint = record(paintRef)
  const layout = record(layoutRef)
  const solves = () => nativeCalls.get('layout.NLSolve') ?? 0
  resetNativeCalls()
  rt.setElementState(paint, STATE_HOVER, true)
  expect(nativeCalls.get('view.setBackgroundColor') ?? 0).toBe(0)
  await Promise.resolve()
  await Promise.resolve()
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(1)
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(solves()).toBe(0)
  rt.setElementState(layout, STATE_HOVER, true)
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
  expect(solves()).toBeGreaterThan(0)
})

test('a commit with a changed style after a state bit change keeps the state', () => {
  const app = mount()
  const element = rules.rule([{ slot: 'backgroundColor', value: 0x111111ff }], [{ slot: 'backgroundColor', value: 0x222222ff, condition: STATE_HOVER }])
  const other = rules.rule([{ slot: 'backgroundColor', value: 0x333333ff }], [{ slot: 'backgroundColor', value: 0x444444ff, condition: STATE_HOVER }])
  let setStyle: (value: typeof element) => void = () => {}
  function Card() {
    const [value, set] = useState(element)
    setStyle = set
    return <Div ref={ref.set} style={value} />
  }
  const ref = capture<unknown>()
  app.render(<Card />)
  rt.setElementState(record(ref), STATE_HOVER, true)
  rt.flushNow()
  expect(app.root.children[0]?.backgroundColor).toBe(0x222222ff)
  app.renderer.flushSync(() => setStyle(other))
  expect(app.root.children[0]?.backgroundColor).toBe(0x444444ff)
})
