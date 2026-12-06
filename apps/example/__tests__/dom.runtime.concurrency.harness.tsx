import { Activity, Component, StrictMode, Suspense, startTransition, useState, type ReactNode } from 'react'
import { describe, expect, it, render, waitFor } from 'nitro-ui-harness'
import { createListDataSource, List, View, type ListItem, type ListRenderers } from 'nitro-ui-renderer'
import { STATE_HOVER } from 'nitro-strict-dom/shared'
import { DomElement, MAX_RETRIES, describePending, environmentUserCount, flushNow, liveElements, parentOf, pendingCount, retryCount, setElementState } from 'nitro-strict-dom/runtime'
import { Div, capture, near, record } from '../dom-runtime/elements'
import * as rules from '../dom-runtime/rules'

// Spec 04, "Liveness", on a device: the element lifecycle under concurrent React, with real
// native views. `environmentUserCount()` is what the registry of environment readers holds: every
// element that is live and reads the viewport, a media query or a variable, and nothing else.

function live(): number {
  return liveElements === null ? 0 : liveElements.size
}
function suspender() {
  let resolved = false
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = () => {
      resolved = true
      resolve()
    }
  })
  function Suspender({ children }: { children?: ReactNode }) {
    if (!resolved) throw promise
    return <>{children}</>
  }
  return { Suspender: Suspender, release: () => release() }
}

describe('nitro-strict-dom runtime - liveness on a device', () => {
  it('Suspense hides a mounted element, takes it out of layout, and shows it again', async () => {
    const { Suspender, release } = suspender()
    let suspend: (value: boolean) => void = () => {}
    const content = capture()
    const marker = capture()
    function Content() {
      const [suspended, setSuspended] = useState(false)
      suspend = setSuspended
      return (
        <>
          <Div ref={content.set} style={rules.hoverable} />
          {suspended ? <Suspender /> : null}
        </>
      )
    }
    await render(
      <Div>
        <Suspense fallback={<Div style={rules.row} />}>
          <Content />
        </Suspense>
        <Div ref={marker.set} style={rules.row} />
      </Div>,
    )
    const element = record(content)
    const markerElement = record(marker)
    expect(markerElement.view.getFrame().y).toBeCloseTo(40, 0)
    suspend(true)
    // The 16-point fallback is in the layout, the hidden 40-point element is not.
    await waitFor(() => expect(markerElement.view.getFrame().y).toBeCloseTo(16, 0))
    expect(element.deleted).toBe(false)
    // A state change while hidden still reaches the view.
    setElementState(element, STATE_HOVER, true)
    flushNow()
    expect(element.view.backgroundColor).toBe(0x306080ff)
    release()
    await waitFor(() => expect(markerElement.view.getFrame().y).toBeCloseTo(40, 0), { timeout: 3000 })
    expect(element.view.backgroundColor).toBe(0x306080ff)
    expect(element.view.getFrame().height).toBeCloseTo(40, 0)
  })

  it('an element first committed inside a hidden Activity is live, before and after the reveal, and unmounting leaves nothing', async () => {
    const before = environmentUserCount()
    const liveBefore = live()
    const tree = (mode: 'visible' | 'hidden') => (
      <Div>
        <Activity mode={mode}>
          <Div style={rules.reads}>
            <View>
              <Div style={rules.reads} />
            </View>
            <Div style={rules.row} />
          </Div>
        </Activity>
      </Div>
    )
    const view = await render(tree('hidden'))
    await waitFor(() => expect(environmentUserCount()).toBe(before + 2), { timeout: 3000 })
    await view.rerender(tree('visible'))
    expect(environmentUserCount()).toBe(before + 2)
    await view.rerender(tree('hidden'))
    await view.rerender(tree('visible'))
    expect(environmentUserCount()).toBe(before + 2)
    await view.rerender(tree('hidden'))
    await view.unmount()
    await waitFor(() => expect(environmentUserCount()).toBe(before), { timeout: 3000 })
    await waitFor(() => expect(live()).toBe(liveBefore), { timeout: 3000 })
  })

  it('a transition that suspends leaves its elements unresolved and unregistered, and the retry registers its own', async () => {
    const { Suspender, release } = suspender()
    const before = environmentUserCount()
    let show: (value: boolean) => void = () => {}
    let bump: (value: number) => void = () => {}
    function App() {
      const [shown, setShown] = useState(false)
      const [count, setCount] = useState(0)
      show = setShown
      bump = setCount
      return (
        <Div style={count === 0 ? rules.row : rules.rowInitial}>
          {shown ? (
            <Div style={rules.reads}>
              <Div style={rules.reads} />
              <Suspender />
            </Div>
          ) : null}
        </Div>
      )
    }
    await render(<App />)
    startTransition(() => show(true))
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 50))
    // A commit while the transition holds elements that are not inserted.
    bump(1)
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 50))
    expect(environmentUserCount()).toBe(before)
    release()
    await waitFor(() => expect(environmentUserCount()).toBe(before + 2), { timeout: 3000 })
    // The elements of the render that was held back wait on the retry list, and are let go of after `MAX_RETRIES` flushes.
    for (let commit = 0; commit < MAX_RETRIES + 2; commit++) {
      bump(2 + commit)
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 5))
    }
    await waitFor(() => expect(retryCount()).toBe(0), { timeout: 3000 })
  })

  it('an error boundary that discards a render leaves nothing registered', async () => {
    const before = environmentUserCount()
    function Boom(): ReactNode {
      throw new Error('boom')
    }
    class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
      override state = { failed: false }
      static getDerivedStateFromError() {
        return { failed: true }
      }
      override render() {
        return this.state.failed ? <Div style={rules.reads} /> : this.props.children
      }
    }
    const view = await render(
      <Boundary>
        <Div style={rules.reads}>
          <Div style={rules.reads} />
          <Boom />
        </Div>
      </Boundary>,
    )
    await waitFor(() => expect(environmentUserCount()).toBe(before + 1))
    await view.unmount()
    await waitFor(() => expect(environmentUserCount()).toBe(before))
  })

  it('Strict Mode and keyed reorders create and register each element once', async () => {
    const before = environmentUserCount()
    const liveBefore = live()
    const items = (keys: string[]) => keys.map((key) => <Div key={key} style={rules.reads} />)
    const tree = (keys: string[]) => (
      <StrictMode>
        <Div>{items(keys)}</Div>
      </StrictMode>
    )
    const view = await render(tree(['a', 'b', 'c']))
    expect(environmentUserCount()).toBe(before + 3)
    expect(live() - liveBefore).toBe(4)
    await view.rerender(tree(['c', 'a', 'b']))
    expect(environmentUserCount()).toBe(before + 3)
    await view.rerender(tree(['c', 'b']))
    expect(environmentUserCount()).toBe(before + 2)
    await view.unmount()
    await waitFor(() => expect(environmentUserCount()).toBe(before))
    await waitFor(() => expect(live()).toBe(liveBefore))
  })

  it('an element inside a List row is styled and laid out in its cell, finds its ancestor above the cell, and leaves nothing behind', async () => {
    type RowTypes = { row: { index: number } }
    const items: ListItem<RowTypes>[] = Array.from({ length: 40 }, (_, index) => ({ key: `${index}`, type: 'row', data: { index: index } }))
    const rows = new Map<number, ReturnType<typeof capture>>()
    const renderers: ListRenderers<RowTypes> = {
      row: ({ item }) => {
        let box = rows.get(item.data.index)
        if (box === undefined) {
          box = capture()
          rows.set(item.data.index, box)
        }
        return (
          <Div ref={box.set} style={rules.card}>
            <Div style={rules.row} />
          </Div>
        )
      },
    }
    const dataSource = createListDataSource<RowTypes>()
    dataSource.replaceData(items)
    const outer = capture()
    const liveBefore = live()
    const view = await render(
      <Div ref={outer.set} style={rules.colored}>
        <List dataSource={dataSource} renderers={renderers} estimatedItemSize={52} layout={{ flex: 0, height: 320 }} />
      </Div>,
    )
    await waitFor(
      () => {
        const first = rows.get(0)?.current
        if (!(first instanceof DomElement)) throw new Error('The first row has not mounted')
        expect(first.view.getFrame().height).toBeCloseTo(48, 0)
      },
      { timeout: 5000 },
    )
    const first = record(rows.get(0) ?? { current: null })
    const frame = first.view.getFrame()
    expect({ width: frame.width, height: frame.height }).toEqual({ width: near(120), height: near(48) })
    expect(first.view.backgroundColor).toBe(0x104060ff)
    // The row's container is a second React container that names the list as its owner: the walk continues above the cell.
    expect(parentOf(first)).toBe(record(outer))
    // And the colour the outer element sets is inherited through the cell, by the second white border colour... of its own: the rule sets one.
    expect(first.inherited.color).toBe(0x336699ff)
    // Nothing of the rows waits to be resolved. (Elements of the discarded renders of the test before this one may still wait: they are let go of after `MAX_RETRIES` flushes.)
    const rowIds = [...rows.values()].filter((box) => box.current instanceof DomElement).map((box) => record(box).id)
    expect(describePending().filter((line) => rowIds.some((id) => line.includes(`#${id} `)))).toEqual([])
    expect(pendingCount()).toBeGreaterThanOrEqual(0)
    await view.unmount()
    await waitFor(() => expect(first.deleted).toBe(true), { timeout: 3000 })
    await waitFor(() => expect(live()).toBe(liveBefore), { timeout: 3000 })
  })
})
