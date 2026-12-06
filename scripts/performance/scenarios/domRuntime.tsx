import { createRef, type ReactNode, type RefObject } from 'react'
import { expect, render } from 'nitro-ui-harness'
import { View, type ViewRef } from 'nitro-ui-renderer'
import { html } from 'nitro-strict-dom'
import { createRule, type CompiledRule } from 'nitro-strict-dom/shared'

// The paired scenario of the native runtime of nitro-strict-dom (milestone 04). The same tree of 256 styled leaves is mounted,
// re-rendered 20 times with unchanged styles, and restyled once, through one of two sides: a build whose `html.div` is a host
// type (the candidate) renders `html.div` with compiled rules, and a build that has none (the baseline: it is a stub that throws)
// renders NitroUI's `View` with its best case, constant `layout` and `style` objects. Comparing the two builds therefore compares
// `html.div` against `View`, on the same device, in Release, and the A/A control of the harness covers the noise. Because the
// baseline falls back to `View`, a change to the shared renderer paths shows up in the `View` side too.
const count = 256
const rounds = 20

const leafLayout = { width: 40, height: 16, margin: 2 } as const
const initialStyle = { opacity: 1, background: 0x104060ff } as const
const updatedStyle = { opacity: 0.5, background: 0x306080ff } as const

const initialRule: CompiledRule = createRule(1, [
  { slot: 'width', value: 40 },
  { slot: 'height', value: 16 },
  { slot: 'marginTop', value: 2, shorthand: 'margin' },
  { slot: 'marginRight', value: 2, shorthand: 'margin' },
  { slot: 'marginBottom', value: 2, shorthand: 'margin' },
  { slot: 'marginLeft', value: 2, shorthand: 'margin' },
  { slot: 'opacity', value: 1 },
  { slot: 'backgroundColor', value: 0x104060ff },
])
const updatedRule: CompiledRule = createRule(2, [
  { slot: 'width', value: 40 },
  { slot: 'height', value: 16 },
  { slot: 'marginTop', value: 2, shorthand: 'margin' },
  { slot: 'marginRight', value: 2, shorthand: 'margin' },
  { slot: 'marginBottom', value: 2, shorthand: 'margin' },
  { slot: 'marginLeft', value: 2, shorthand: 'margin' },
  { slot: 'opacity', value: 0.5 },
  { slot: 'backgroundColor', value: 0x306080ff },
])
const rowRule: CompiledRule = createRule(3, [
  { slot: 'width', value: 390 },
  { slot: 'flexDirection', value: 1 },
  { slot: 'flexWrap', value: 1 },
])

type ElementProps = { style?: unknown; children?: ReactNode; ref?: unknown }
const Div = html.div as unknown as (props: ElementProps) => ReactNode
// A build whose `html.div` is a host type string has the runtime of milestone 04.
const hasRuntime = typeof html.div === 'string'

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve()
    })
  })
}

type Leaf = { key: number; view: RefObject<ViewRef | null>; element: RefObject<{ view: ViewRef } | null> }

function tree(leaves: Leaf[], revision: number): ReactNode {
  const updated = revision > rounds
  if (hasRuntime) {
    return (
      <Div style={rowRule}>
        {leaves.map((leaf) => (
          <Div key={leaf.key} ref={leaf.element} style={updated ? updatedRule : initialRule} />
        ))}
      </Div>
    )
  }
  return (
    <View layout={{ width: 390, flexDirection: 'row', flexWrap: 'wrap' }}>
      {leaves.map((leaf) => (
        <View key={leaf.key} ref={leaf.view} layout={leafLayout} style={updated ? updatedStyle : initialStyle} />
      ))}
    </View>
  )
}

export async function prepareDomRuntime() {
  const host = await render(null)
  const leaves: Leaf[] = Array.from({ length: count }, (_, index) => ({ key: index, view: createRef<ViewRef>(), element: createRef<{ view: ViewRef }>() }))
  await nextFrame()
  return {
    async run() {
      await host.rerender(tree(leaves, 0))
      // A parent re-render with children whose styles did not change, each time a new element tree.
      for (let round = 1; round <= rounds; round++) await host.rerender(tree(leaves, round))
      await host.rerender(tree(leaves, rounds + 1))
      await nextFrame()
    },
    verify() {
      const last = leaves[count - 1]!
      const view = hasRuntime ? last.element.current?.view : last.view.current
      if (view === undefined || view === null || view.parent === undefined) throw new Error('The last leaf did not mount')
      expect(view.getFrame().width).toBe(leafLayout.width)
      expect(view.opacity).toBe(updatedStyle.opacity)
      expect(view.backgroundColor).toBe(updatedStyle.background)
    },
  }
}
