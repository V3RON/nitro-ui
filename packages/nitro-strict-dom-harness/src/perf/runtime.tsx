import type { ReactNode } from 'react'
import { render, type RenderResult } from 'nitro-ui-harness'
import { View } from 'nitro-ui-renderer'
import { html } from 'nitro-strict-dom'
import { STATE_HOVER, createDynamicRule, createRule, type CompiledRule } from 'nitro-strict-dom/shared'
import { DomElement, flushNow, resetMergeCache, setElementState } from 'nitro-strict-dom/runtime'
import { runPairedSuite, type Comparison, type Pair, type PreparedRound, type Workload } from '../timing'
import { perfHeader } from './suite'
import { benchConfig } from './benchConfig'
import { settleBetweenComparisons, settleEveryRounds, settleHeader } from './settle'

// The pairs of spec 04, "Performance": the runtime's mount, re-render and state bit scenarios against `View` given its best case
// (constant `layout` and `style` objects, which is the cheapest a `View` can be), on a device, with A/A controls around the pairs.
// Styles are written as compiled rules by hand until the compiler (milestone 03) lands: they are what it emits for the same
// `css.create` entries, built with the builders of the contract. Every leaf has the same visual result on both sides.

type ElementProps = { style?: unknown; children?: ReactNode; ref?: unknown }
const Div = html.div as unknown as (props: ElementProps) => ReactNode

export type Variant = 'one-rule' | 'distinct-rules' | 'three-rule-arrays' | 'dynamic-rules' | 'hover-variant' | 'three-rule-warm'
const variants: Variant[] = ['one-rule', 'distinct-rules', 'three-rule-arrays', 'dynamic-rules', 'hover-variant']
/**
 * A diagnostic pair, not one of the spec's scenarios: the same three-rule arrays with the merge cache kept between rounds (warm),
 * so the difference to `three-rule-arrays` is what the cold merge and resolution cost in place, inside a mount, with its allocations
 * and collections. Run with `--only warm`.
 */
const diagnosticVariants: Variant[] = ['three-rule-warm']

const LEAF_BACKGROUND = 0x104060ff
const margin = { shorthand: 'margin' } as const

function widthOf(index: number): number {
  // 50 widths times 20 heights: 1,000 distinct leaves up to 1,000 of them.
  return 40 + (index % 50) * 0.5
}
function heightOf(index: number): number {
  return 16 + Math.floor(index / 50) * 0.25
}

const leafRule: CompiledRule = createRule(1, [
  { slot: 'width', value: 40 },
  { slot: 'height', value: 16 },
  { slot: 'marginTop', value: 2, ...margin },
  { slot: 'marginRight', value: 2, ...margin },
  { slot: 'marginBottom', value: 2, ...margin },
  { slot: 'marginLeft', value: 2, ...margin },
  { slot: 'backgroundColor', value: LEAF_BACKGROUND },
])
const hoverRule: CompiledRule = createRule(
  2,
  [
    { slot: 'width', value: 40 },
    { slot: 'height', value: 16 },
    { slot: 'marginTop', value: 2, ...margin },
    { slot: 'marginRight', value: 2, ...margin },
    { slot: 'marginBottom', value: 2, ...margin },
    { slot: 'marginLeft', value: 2, ...margin },
    { slot: 'backgroundColor', value: LEAF_BACKGROUND },
  ],
  [{ slot: 'backgroundColor', value: 0x306080ff, condition: STATE_HOVER }],
)
const baseRule: CompiledRule = createRule(3, [
  { slot: 'marginTop', value: 2, ...margin },
  { slot: 'marginRight', value: 2, ...margin },
  { slot: 'marginBottom', value: 2, ...margin },
  { slot: 'marginLeft', value: 2, ...margin },
  { slot: 'backgroundColor', value: LEAF_BACKGROUND },
])
const heightRule: CompiledRule = createRule(4, [{ slot: 'height', value: 16 }])
const rowRule: CompiledRule = createRule(5, [
  { slot: 'width', value: 390 },
  { slot: 'flexDirection', value: 1 },
  { slot: 'flexWrap', value: 1 },
])
const widthRule: CompiledRule = createRule(8, [{ slot: 'width', value: 40 }])
const sized = createDynamicRule(6, [{ slot: 'width' }], (width: number) => [width])

const rowLayout = { width: 390, flexDirection: 'row', flexWrap: 'wrap' } as const
const viewStyle = { background: LEAF_BACKGROUND } as const

/** The `View` side with its best case: one constant `layout` object per distinct leaf and one constant `style`. */
function viewLayouts(variant: Variant, count: number): (typeof rowLayout | { width: number; height: number; margin: number })[] {
  if (variant === 'distinct-rules' || variant === 'three-rule-arrays' || variant === 'three-rule-warm' || variant === 'dynamic-rules') {
    return Array.from({ length: count }, (_, index) => ({ width: widthOf(index), height: variant === 'distinct-rules' ? heightOf(index) : 16, margin: 2 }))
  }
  const one = { width: 40, height: 16, margin: 2 }
  return Array.from({ length: count }, () => one)
}

type Leaf = (index: number, ref: ((instance: unknown) => void) | undefined) => ReactNode

/** `html.div` leaves for a variant. Rules that the author's render would build (dynamic rules) are built inside the call. */
function htmlLeaves(variant: Variant, count: number): Leaf {
  switch (variant) {
    case 'one-rule':
      return (index, ref) => <Div key={index} ref={ref} style={leafRule} />
    case 'hover-variant':
      return (index, ref) => <Div key={index} ref={ref} style={hoverRule} />
    case 'distinct-rules': {
      const rules = Array.from({ length: count }, (_, index) =>
        createRule(100 + index, [
          { slot: 'width', value: widthOf(index) },
          { slot: 'height', value: heightOf(index) },
          { slot: 'marginTop', value: 2, ...margin },
          { slot: 'marginRight', value: 2, ...margin },
          { slot: 'marginBottom', value: 2, ...margin },
          { slot: 'marginLeft', value: 2, ...margin },
          { slot: 'backgroundColor', value: LEAF_BACKGROUND },
        ]),
      )
      return (index, ref) => <Div key={index} ref={ref} style={rules[index]} />
    }
    case 'three-rule-warm':
    case 'three-rule-arrays': {
      const widths = Array.from({ length: count }, (_, index) => createRule(2000 + index, [{ slot: 'width', value: widthOf(index) }]))
      return (index, ref) => <Div key={index} ref={ref} style={[baseRule, widths[index], heightRule]} />
    }
    case 'dynamic-rules':
      return (index, ref) => <Div key={index} ref={ref} style={[baseRule, heightRule, sized(widthOf(index))]} />
  }
}

function viewLeaves(variant: Variant, count: number): Leaf {
  const layouts = viewLayouts(variant, count)
  return (index, ref) => <View key={index} ref={ref} layout={layouts[index]} style={viewStyle} />
}

function mountTree(leaf: Leaf, count: number, side: 'view' | 'html', lastRef: (instance: unknown) => void): ReactNode {
  const leaves = Array.from({ length: count }, (_, index) => leaf(index, index === count - 1 ? lastRef : undefined))
  return side === 'html' ? <Div style={rowRule}>{leaves}</Div> : <View layout={rowLayout}>{leaves}</View>
}

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

type Frameable = { getFrame(): { width: number } }

/**
 * Mounts `count` leaves. The window is one `rerender()` of the tree (commit, native views, layout) and one frame read. For
 * `html`, the merge cache is empty at the start of each round (a cold mount), and a tree builds its rules inside the window as an
 * author's render does.
 */
function mountWorkload(side: 'view' | 'html', variant: Variant, count: number): Workload {
  const name = `mount ${count} ${side} ${variant}`
  return {
    name: name,
    async prepare(): Promise<PreparedRound> {
      const leaf = side === 'html' ? htmlLeaves(variant, count) : viewLeaves(variant, count)
      let tree: RenderResult | undefined = await render(null)
      await nextFrame()
      let last: Frameable | null = null
      const capture = (instance: unknown) => {
        if (instance === null) return
        last = (instance instanceof DomElement ? instance.view : instance) as Frameable
      }
      if (side === 'html' && variant !== 'three-rule-warm') resetMergeCache()
      return {
        async run() {
          await tree!.rerender(mountTree(leaf, count, side, capture))
        },
        verify() {
          // Outside the window: the last leaf is mounted and laid out. The width is the leaf's own, 40 to 64.5.
          const width = last === null ? 0 : (last as Frameable).getFrame().width
          if (!(width >= 40 && width < 70)) throw new Error(`The last leaf has width ${width} (${name})`)
        },
        async reset() {
          await tree!.unmount()
          tree = undefined
          await nextFrame()
        },
      }
    },
  }
}

/** A parent re-rendered `renders` times over `count` children whose styles did not change. A new element tree each time, as React gets from a component's render. */
function rerenderWorkload(side: 'view' | 'html', kind: 'constant' | 'inline-array' | 'dynamic', count: number, renders: number): Workload {
  return {
    name: `re-render ${count} children x${renders} ${side} ${kind}`,
    async prepare(): Promise<PreparedRound> {
      const layouts = viewLayouts('one-rule', count)
      const tree = (round: number): ReactNode => {
        void round
        const leaves = Array.from({ length: count }, (_, index) => {
          if (side === 'view') return <View key={index} layout={layouts[index]} style={viewStyle} />
          if (kind === 'constant') return <Div key={index} style={leafRule} />
          if (kind === 'inline-array') return <Div key={index} style={[baseRule, heightRule, widthRule]} />
          return <Div key={index} style={[baseRule, heightRule, sized(widthOf(index))]} />
        })
        return side === 'html' ? <Div style={rowRule}>{leaves}</Div> : <View layout={rowLayout}>{leaves}</View>
      }
      const root = await render(tree(0))
      await nextFrame()
      return {
        async run() {
          for (let round = 1; round <= renders; round++) await root.rerender(tree(round))
        },
        async reset() {
          await root.unmount()
          await nextFrame()
        },
      }
    },
  }
}

/** `times` changes of one background: state bits for `html`, React commits for `View` (the cost without the runtime). */
function backgroundWorkload(side: 'state-bit' | 'react-commit', times: number): Workload {
  return {
    name: `${times * 2} background changes ${side}`,
    async prepare(): Promise<PreparedRound> {
      let element: DomElement | undefined
      const tree = (hovered: boolean) => (
        <View layout={rowLayout}>
          <Div ref={(value: unknown) => void (value instanceof DomElement && (element = value))} style={side === 'state-bit' ? hoverRule : hovered ? updatedRule : leafRule} />
        </View>
      )
      const root = await render(tree(false))
      await nextFrame()
      return {
        async run() {
          if (side === 'state-bit') {
            const target = element
            if (target === undefined) throw new Error('No element')
            for (let round = 0; round < times; round++) {
              setElementState(target, STATE_HOVER, true)
              flushNow()
              setElementState(target, STATE_HOVER, false)
              flushNow()
            }
          } else {
            for (let round = 0; round < times; round++) {
              await root.rerender(tree(true))
              await root.rerender(tree(false))
            }
          }
        },
        verify() {
          if (element?.view.backgroundColor !== LEAF_BACKGROUND) throw new Error('Unexpected background after the changes')
        },
        async reset() {
          await root.unmount()
          await nextFrame()
        },
      }
    },
  }
}
const updatedRule: CompiledRule = createRule(7, [
  { slot: 'width', value: 40 },
  { slot: 'height', value: 16 },
  { slot: 'marginTop', value: 2, ...margin },
  { slot: 'marginRight', value: 2, ...margin },
  { slot: 'marginBottom', value: 2, ...margin },
  { slot: 'marginLeft', value: 2, ...margin },
  { slot: 'backgroundColor', value: 0x306080ff },
])

export function runtimePairs(count: number, only: string[] = []): Pair[] {
  const pairs: Pair[] = []
  for (const variant of variants) {
    pairs.push({ label: `Mount ${count}, ${variant}: View against html.div`, a: mountWorkload('view', variant, count), b: mountWorkload('html', variant, count) })
  }
  for (const variant of diagnosticVariants) {
    pairs.push({ label: `Mount ${count}, ${variant} (diagnostic, merge cache kept): View against html.div`, a: mountWorkload('view', variant, count), b: mountWorkload('html', variant, count) })
  }
  pairs.push({ label: 'Re-render a parent x100, 100 children, constant rule', a: rerenderWorkload('view', 'constant', 100, 100), b: rerenderWorkload('html', 'constant', 100, 100) })
  pairs.push({ label: 'Re-render a parent x100, 100 children, inline three-rule array of static rules', a: rerenderWorkload('view', 'constant', 100, 100), b: rerenderWorkload('html', 'inline-array', 100, 100) })
  pairs.push({ label: 'Re-render a parent x100, 100 children, dynamic rule with an unchanged value', a: rerenderWorkload('view', 'constant', 100, 100), b: rerenderWorkload('html', 'dynamic', 100, 100) })
  pairs.push({ label: '200 background changes: React commits (View side) against state bits (html.div)', a: backgroundWorkload('react-commit', 100), b: backgroundWorkload('state-bit', 100) })
  // `only`: keep the pairs whose label contains one of the words, for a quick look at one scenario. The default is every pair of the spec.
  if (only.length > 0) return pairs.filter((pair) => only.some((word) => pair.label.includes(word)))
  return pairs.filter((pair) => !pair.label.includes('diagnostic'))
}

/**
 * The runtime's performance pairs of spec 04 with the A/A control of the timing kit around them: a control is the first pair
 * workload against itself, run before and after the group.
 */
export function runRuntimeSuite(options: { count?: number; rounds?: number; warmup?: number; emitDone?: boolean }): Promise<Comparison[]> {
  const count = options.count ?? 1000
  return runPairedSuite({
    header: perfHeader({ scenario: 'runtime', count: count, baseline: 'nitro-view', candidate: 'html-div', ...settleHeader() }),
    pairs: runtimePairs(count, benchConfig.only),
    controlWorkload: mountWorkload('view', 'one-rule', count),
    rounds: options.rounds,
    warmup: options.warmup,
    emitDone: options.emitDone,
    settle: settleBetweenComparisons(),
    settleEveryRounds: settleEveryRounds(),
  })
}
