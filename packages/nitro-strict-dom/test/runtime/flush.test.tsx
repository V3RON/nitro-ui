import { afterEach, beforeEach, expect, test } from 'bun:test'
import { STATE_HOVER, UnitTag } from '../../src/shared/format'
import { Div, FakeView, View, cleanup, createByHand, layoutValue, mount, nativeCalls, resetNativeCalls, rt, styleWriteCalls } from './harness'
import * as rules from './rules'

afterEach(cleanup)

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
  rt.resetFlushOrder()
})

const bordered = rules.rule([
  { slot: 'borderTopWidth', value: 1, shorthand: 'borderWidth' },
  { slot: 'borderRightWidth', value: 1, shorthand: 'borderWidth' },
  { slot: 'borderBottomWidth', value: 1, shorthand: 'borderWidth' },
  { slot: 'borderLeftWidth', value: 1, shorthand: 'borderWidth' },
])

function capture() {
  const box: { current: unknown; set: (value: unknown) => void } = {
    current: null,
    set: (value) => {
      if (value !== null) box.current = value
    },
  }
  return box
}
function record(box: { current: unknown }): InstanceType<typeof rt.DomElement> {
  if (!(box.current instanceof rt.DomElement)) throw new Error('Missing record')
  return box.current
}

test('a flush resolves parents before children, whatever the order they were marked in', () => {
  const app = mount()
  app.render(
    <Div style={rules.row}>
      <Div style={rules.card}>
        <Div style={rules.grow} />
      </Div>
      <Div style={rules.percent} />
    </Div>,
  )
  // React creates the children before their parents.
  const order = rt.flushOrder ?? []
  const elements = [...(rt.liveElements?.values() ?? [])].slice(-4)
  const byId = new Map(elements.map((element) => [element.id, element]))
  expect(order.length).toBe(4)
  for (const id of order) {
    const element = byId.get(id)
    const parent = element?.parent
    if (parent !== null && parent !== undefined && byId.has(parent.id)) {
      expect(order.indexOf(parent.id)).toBeLessThan(order.indexOf(id))
    }
  }
})

test('an element dirtied after its parent in the list still resolves after it', () => {
  const app = mount()
  const parent = capture()
  const child = capture()
  app.render(
    <Div ref={parent.set} style={rules.hoverable}>
      <Div ref={child.set} style={rules.hoverable} />
    </Div>,
  )
  rt.resetFlushOrder()
  rt.setElementState(record(child), STATE_HOVER, true)
  rt.setElementState(record(parent), STATE_HOVER, true)
  rt.flushNow()
  const order = rt.flushOrder ?? []
  expect(order).toEqual([record(parent).id, record(child).id])
})

test('open question 5: elements of a tree that is not inserted yet are not resolved, and are when it is', () => {
  const app = mount()
  const color = rules.rule([{ slot: 'color', value: 0x336699ff }, { slot: 'fontSize', value: 10 }])
  const border = rules.rule([{ slot: 'borderTopWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderRightWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderBottomWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderLeftWidth', value: 1, shorthand: 'borderWidth' }])
  const em = rules.rule([{ slot: 'width', value: 2, unit: UnitTag.Em }])
  const parent = capture()
  app.render(<Div ref={parent.set} style={color} />)
  const parentView = app.root.children[0]
  if (parentView === undefined) throw new Error('no view')
  // A subtree that React built in a render it has not committed: the grandchild is attached to the child.
  const child = createByHand(border)
  const grandchild = createByHand(em)
  child.attach(grandchild)
  resetNativeCalls()
  // Something else flushes: a state bit, or the commit of another root.
  rt.flushNow()
  expect(rt.retryCount()).toBe(2)
  expect(styleWriteCalls()).toBe(0)
  expect(child.view.borderColor).toBeUndefined()
  // The commit inserts the subtree: its top is attached to a committed element.
  child.attachTo(parentView)
  rt.flushNow()
  expect(rt.retryCount()).toBe(0)
  expect(child.view.borderColor).toBe(0x336699ff)
  expect(layoutValue(grandchild.view, 'NLSetWidth')).toEqual([20, 0])
  // Parents first, also on the way in.
  const order = rt.flushOrder ?? []
  expect(order.indexOf(child.element.id)).toBeLessThan(order.indexOf(grandchild.element.id))
})

test('open question 5: elements of a tree that is never inserted are let go of after a bounded number of flushes', () => {
  const never = createByHand(rules.card)
  const other = createByHand(rules.card)
  never.attach(other)
  rt.flushNow()
  expect(rt.retryCount()).toBe(2)
  const app = mount()
  const live = capture()
  app.render(<Div ref={live.set} style={rules.hoverable} />)
  for (let flushes = 0; flushes < rt.MAX_RETRIES + 2; flushes++) {
    // A flush that finds work: an element that is inserted becomes dirty.
    rt.markDirty(record(live))
    rt.flushNow()
  }
  expect(rt.retryCount()).toBe(0)
  expect(rt.pendingCount()).toBe(0)
})

/** Flushes more often than an element waits for its tree. */
function outlastTheWait(): void {
  for (let flushes = 0; flushes < rt.MAX_RETRIES + 2; flushes++) rt.flushNow()
}

test('a tree inserted after its elements were resolved by expiry is resolved again with its context', () => {
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'color', value: 0x336699ff }, { slot: 'fontSize', value: 10 }])} />)
  const parentView = app.root.children[0]
  if (parentView === undefined) throw new Error('no view')
  const child = createByHand(bordered)
  const grandchild = createByHand(rules.rule([{ slot: 'width', value: 2, unit: UnitTag.Em }]))
  child.attach(grandchild)
  outlastTheWait()
  expect(rt.retryCount()).toBe(0)
  // Resolved without its ancestors: black, and the root's font size.
  expect(child.view.borderColor).toBe(0x000000ff)
  expect(layoutValue(grandchild.view, 'NLSetWidth')).toEqual([32, 0])
  child.attachTo(parentView)
  rt.flushNow()
  expect(child.view.borderColor).toBe(0x336699ff)
  expect(layoutValue(grandchild.view, 'NLSetWidth')).toEqual([20, 0])
  expect(rt.pendingCount()).toBe(0)
})

test('the same when the top of the inserted tree had nothing to resolve of its own', () => {
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'color', value: 0x336699ff }])} />)
  const parentView = app.root.children[0]
  if (parentView === undefined) throw new Error('no view')
  const top = createByHand(undefined)
  const child = createByHand(bordered)
  top.attach(child)
  outlastTheWait()
  expect(child.view.borderColor).toBe(0x000000ff)
  top.attachTo(parentView)
  rt.flushNow()
  expect(child.view.borderColor).toBe(0x336699ff)
})

test('an element behind a foreign view that expired takes its context when its ancestor is found', () => {
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'color', value: 0x336699ff }])} />)
  const parentView = app.root.children[0]
  if (parentView === undefined) throw new Error('no view')
  const foreign = new FakeView('view')
  const child = createByHand(bordered)
  child.attachTo(foreign)
  outlastTheWait()
  expect(child.view.borderColor).toBe(0x000000ff)
  // Only the foreign view is inserted, which tells the element nothing: its next flush looks again.
  parentView.appendChild(foreign)
  rt.markDirty(child.element)
  rt.flushNow()
  expect(child.view.borderColor).toBe(0x336699ff)
})

test('an element deleted while it waits is dropped', () => {
  const lonely = createByHand(rules.card)
  rt.flushNow()
  expect(rt.retryCount()).toBe(1)
  lonely.element.deleted = true
  rt.flushNow()
  expect(rt.retryCount()).toBe(0)
  expect(lonely.view.backgroundColor).toBeUndefined()
})

test('a root-level element of a second container is final, and so is one in a nested foreign view', () => {
  const app = mount()
  const element = capture()
  app.render(
    <View>
      <View>
        <Div ref={element.set} style={rules.card} />
      </View>
    </View>,
  )
  expect(rt.isFinal(record(element))).toBe(true)
  expect(app.root.children[0]?.children[0]?.children[0]?.backgroundColor).toBe(0xff0000ff)
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(1)
})
