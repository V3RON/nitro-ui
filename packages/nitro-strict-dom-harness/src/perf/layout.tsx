import { render, type RenderResult } from 'nitro-ui-harness'
import { getViewLayoutNode } from 'nitro-ui-renderer'
import type { ReactNode } from 'react'
import { colorFor } from '../fixture'
import type { DeviceRenderer, FrameSource } from '../device/renderer'
import { runPairedSuite, type Comparison, type PreparedRound, type Workload } from '../timing'
import { perfHeader } from './suite'

/**
 * The tree of the layout scenario (spec 07 finding 20, Release timing of `NLSetWebSizing`): a column of sections, each a column of
 * rows, each a row of cells, each cell a column holding one leaf. Every container has an auto size, so the flag changes the engine
 * value of the sections (height), the rows (height) and the cells (width): `sections * (1 + rows * (1 + 2 * cells)) + 1` nodes.
 */
export type LayoutShape = { sections: number; rows: number; cells: number }
export const defaultLayoutShape: LayoutShape = { sections: 8, rows: 20, cells: 15 }
export const layoutNodeCount = (shape: LayoutShape) => shape.sections * (1 + shape.rows * (1 + 2 * shape.cells)) + 1

type Nodes = { root: FrameSource | undefined; leaf: FrameSource | undefined; leaves: Map<string, FrameSource> }

function layoutTree(renderer: DeviceRenderer, shape: LayoutShape, nodes: Nodes): ReactNode {
  const sections: ReactNode[] = []
  for (let s = 0; s < shape.sections; s++) {
    const rows: ReactNode[] = []
    for (let r = 0; r < shape.rows; r++) {
      const cells: ReactNode[] = []
      for (let c = 0; c < shape.cells; c++) {
        const id = `${s}-${r}-${c}`
        const last = s === shape.sections - 1 && r === shape.rows - 1 && c === shape.cells - 1
        const leaf = renderer.box({
          id: `leaf-${id}`,
          style: { width: 16, height: 16 },
          color: colorFor(`leaf-${c % 16}`),
          nodeRef: (instance) => {
            if (instance === null) nodes.leaves.delete(id)
            else nodes.leaves.set(id, instance)
            if (last) nodes.leaf = instance ?? undefined
          },
          children: null,
        })
        cells.push(renderer.box({ id: `cell-${id}`, style: { marginRight: 2 }, color: 0xffffffff, nodeRef: () => {}, children: leaf }))
      }
      rows.push(renderer.box({ id: `row-${s}-${r}`, style: { flexDirection: 'row' }, color: 0xffffffff, nodeRef: () => {}, children: cells }))
    }
    sections.push(renderer.box({ id: `section-${s}`, style: {}, color: 0xffffffff, nodeRef: () => {}, children: rows }))
  }
  return renderer.box({
    id: 'layout-root',
    style: { width: 390 },
    color: 0xffffffff,
    nodeRef: (instance) => {
      nodes.root = instance ?? undefined
    },
    children: sections,
  })
}

type WithLayoutNode = Parameters<typeof getViewLayoutNode>[0]
const nodeOf = (source: FrameSource) => getViewLayoutNode(source as unknown as WithLayoutNode)

/** The node the renderer solves: the top of the tree. */
function solveRoot(source: FrameSource) {
  let node = nodeOf(source)
  const none = nitroLayout.NLNullNode()
  for (let parent = nitroLayout.NLParent(node); parent !== none; parent = nitroLayout.NLParent(node)) node = parent
  return node
}

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

/** Commit, native views and layout of the whole tree, as the mount scenario measures it. */
export function layoutMountWorkload(renderer: DeviceRenderer, shape: LayoutShape): Workload {
  return {
    name: `layout mount ${layoutNodeCount(shape)} ${renderer.name}`,
    async prepare(): Promise<PreparedRound> {
      const nodes: Nodes = { root: undefined, leaf: undefined, leaves: new Map() }
      const tree: RenderResult = await render(null)
      await nextFrame()
      return {
        async run() {
          await tree.rerender(layoutTree(renderer, shape, nodes))
          nodes.leaf?.getFrameInWindow()
        },
        verify() {
          const frame = nodes.root?.getFrameInWindow()
          if (frame === undefined || Math.abs(frame.width - 390) > 1 || !(frame.height > 0)) throw new Error(`Layout root has no size with ${renderer.name}`)
        },
        async reset() {
          await tree.unmount()
          await nextFrame()
        },
      }
    },
  }
}

/**
 * Re-solves a mounted tree, timing `NLSolve` alone (no React, no native views): `repeats` solves per sample, the sample is the mean.
 * `change` is what makes the solve do work: one leaf (the cache keeps the rest of the tree) or every leaf (nothing is cached). Only the `NLSolve` call is on the clock.
 */
export function layoutSolveWorkload(renderer: DeviceRenderer, shape: LayoutShape, change: 'one-leaf' | 'whole-tree', repeats: number): Workload {
  return {
    name: `layout solve ${change} ${layoutNodeCount(shape)} ${renderer.name}`,
    async prepare(): Promise<PreparedRound> {
      const nodes: Nodes = { root: undefined, leaf: undefined, leaves: new Map() }
      const tree: RenderResult = await render(null)
      await tree.rerender(layoutTree(renderer, shape, nodes))
      await nextFrame()
      const root = solveRoot(nodes.root!)
      const changing = change === 'one-leaf' ? [nodeOf(nodes.leaf!)] : [...nodes.leaves.values()].map(nodeOf)
      const height = Math.max(844, nodes.root!.getFrameInWindow().height)
      return {
        run() {
          let total = 0
          for (let index = 0; index < repeats; index++) {
            // Outside the clock: change every node of `changing`, which dirties it and its ancestors.
            for (const node of changing) nitroLayout.NLSetWidth(node, 16 + (index % 2), nitroLayout.NLPoint)
            const start = performance.now()
            nitroLayout.NLSolve(root, 390, height)
            total += performance.now() - start
          }
          return total / repeats
        },
        verify() {
          const frame = nodes.root!.getFrameInWindow()
          if (!(frame.height > 0)) throw new Error(`Layout root has no height with ${renderer.name}`)
        },
        async reset() {
          await tree.unmount()
          await nextFrame()
        },
      }
    },
  }
}

/** Mount, one-leaf solve and whole-tree solve, `baseline` against `candidate` (flag off against flag on), controls around each. */
export async function runLayoutSuite(options: { baseline: DeviceRenderer; candidate: DeviceRenderer; shape?: LayoutShape; rounds?: number; warmup?: number }): Promise<Comparison[]> {
  const shape = options.shape ?? defaultLayoutShape
  const results: Comparison[] = []
  const kinds: { name: string; make: (renderer: DeviceRenderer) => Workload }[] = [
    { name: 'mount', make: (renderer) => layoutMountWorkload(renderer, shape) },
    { name: 'solve one leaf', make: (renderer) => layoutSolveWorkload(renderer, shape, 'one-leaf', 20) },
    { name: 'solve whole tree', make: (renderer) => layoutSolveWorkload(renderer, shape, 'whole-tree', 5) },
  ]
  for (const kind of kinds) {
    const baseline = kind.make(options.baseline)
    results.push(
      ...(await runPairedSuite({
        header: perfHeader({ scenario: `layout ${kind.name}`, nodes: layoutNodeCount(shape), baseline: options.baseline.name, candidate: options.candidate.name }),
        pairs: [{ label: `Layout ${kind.name}, ${layoutNodeCount(shape)} nodes: ${options.baseline.name} against ${options.candidate.name}`, a: baseline, b: kind.make(options.candidate) }],
        controlWorkload: baseline,
        rounds: options.rounds,
        warmup: options.warmup,
        emitDone: false,
      })),
    )
  }
  return results
}
