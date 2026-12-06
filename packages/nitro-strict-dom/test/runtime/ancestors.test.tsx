import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Div, FakeView, View, cleanup, createByHand, mount, type FakeViewType, nativeCalls, resetNativeCalls, rt } from './harness'
import * as rules from './rules'

afterEach(cleanup)

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
})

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

test('the ancestor of an element under a DOM element is that element, with no native read', () => {
  const app = mount()
  const outer = capture()
  const inner = capture()
  app.render(
    <Div ref={outer.set}>
      <Div ref={inner.set} />
    </Div>,
  )
  resetNativeCalls()
  expect(rt.parentOf(record(inner))).toBe(record(outer))
  expect(nativeCalls.get('view.parent') ?? 0).toBe(0)
})

test('the walk across foreign views is made once for siblings under one foreign view, and its answer is kept', () => {
  const app = mount()
  const outer = capture()
  const leaves = [capture(), capture(), capture()]
  app.render(
    <Div ref={outer.set} style={rules.row}>
      <View>
        <View>
          {leaves.map((leaf, index) => (
            <Div key={index} ref={leaf.set} style={rules.card} />
          ))}
        </View>
      </View>
    </Div>,
  )
  for (const leaf of leaves) expect(rt.parentOf(record(leaf))).toBe(record(outer))
  // One walk for the root view the outer element sits in, and one for the three leaves: the first
  // of them stored its answer on the foreign view they share.
  expect(rt.lookups.walks).toBeLessThanOrEqual(2)
  const walks = rt.lookups.walks
  const reads = nativeCalls.get('view.parent') ?? 0
  for (const leaf of leaves) rt.parentOf(record(leaf))
  expect(nativeCalls.get('view.parent') ?? 0).toBe(reads)
  expect(rt.lookups.walks).toBe(walks)
})

test('a walk that ends at the top of a subtree that is not inserted is not final and caches nothing; once inserted it is found and kept', () => {
  const app = mount()
  const outer = capture()
  app.render(<Div ref={outer.set} />)
  const outerView = app.root.children[0]
  if (outerView === undefined) throw new Error('no view')
  // A foreign view that React has not inserted, with an element attached to it.
  const top = new FakeView('top') as FakeViewType & { domAncestor?: unknown }
  const middle = new FakeView('middle') as FakeViewType & { domAncestor?: unknown }
  top.appendChild(middle)
  const element = createByHand(rules.card)
  middle.appendChild(element.view)
  ;(element.element as { parentPending: boolean; foreignParent: object | null }).parentPending = true
  ;(element.element as { foreignParent: object | null }).foreignParent = middle
  expect(rt.isFinal(element.element)).toBe(false)
  expect(middle.domAncestor).toBeUndefined()
  expect(top.domAncestor).toBeUndefined()
  // The commit inserts the top under a DOM element's view.
  outerView.appendChild(top)
  expect(rt.isFinal(element.element)).toBe(true)
  expect(rt.parentOf(element.element)).toBe(record(outer))
  expect(middle.domAncestor).toBe(record(outer))
})

test('a container that names no owner ends the walk at its marked root, for sure', () => {
  const app = mount()
  const outer = capture()
  const inner = capture()
  const cell = new FakeView('cell')
  const owner = new FakeView('owner')
  const tree = (withOwner: boolean) => (
    <Div ref={outer.set}>
      {app.renderer.createPortal(<Div ref={inner.set} />, withOwner ? { rootView: cell, owner: owner } : { rootView: cell }, 'cell')}
    </Div>
  )
  app.render(<Div ref={outer.set} />)
  const outerView = app.root.children[0]
  if (outerView === undefined) throw new Error('no view')
  outerView.appendChild(owner)
  // A container that names no owner: its root is marked, so the walk ends there for sure, with no DOM ancestor.
  app.render(tree(false))
  expect(rt.parentOf(record(inner))).toBeNull()
  expect(rt.isFinal(record(inner))).toBe(true)
})
