import type * as StyleModule from '../../../../packages/nitro-strict-dom/src/native/runtime/style'
import { STATE_HOVER, UnitTag, type CompiledRule } from '../../../../packages/nitro-strict-dom/src/shared/format'
import { createDynamicRule, createRule } from '../../../../packages/nitro-strict-dom/src/shared/rules'
import type { JsPerformanceArea, JsPerformanceCase } from '../case'

type Module = typeof StyleModule

// The style pipeline of nitro-strict-dom's native runtime (spec 04): merging a sequence of compiled
// rules, resolving it for a state, and diffing two resolved styles. These are the costs a mount
// pays per element with a cold cache and the costs a re-render pays per element with a warm one.
// No native view is involved. The compiled rules are written with the builders of the contract,
// which is what the compiler emits.

const ROWS = 1000
// Sized so that the measured calls dominate process startup and input creation.
const CALLS = 2_000_000

function distinctRule(index: number): CompiledRule {
  return createRule(100 + index, [
    { slot: 'width', value: 10 + (index % 50) },
    { slot: 'height', value: 20 + (index % 40) },
    { slot: 'backgroundColor', value: (0x10203000 + index) >>> 0 },
  ])
}

const shared = [
  createRule(1, [
    { slot: 'flexDirection', value: 1 },
    { slot: 'justifyContent', value: 3 },
    { slot: 'paddingTop', value: 8, shorthand: 'padding' },
    { slot: 'paddingRight', value: 8, shorthand: 'padding' },
    { slot: 'paddingBottom', value: 8, shorthand: 'padding' },
    { slot: 'paddingLeft', value: 8, shorthand: 'padding' },
  ]),
  createRule(2, [{ slot: 'borderTopLeftRadius', value: 6, shorthand: 'borderRadius' }, { slot: 'borderTopRightRadius', value: 6, shorthand: 'borderRadius' }, { slot: 'borderBottomRightRadius', value: 6, shorthand: 'borderRadius' }, { slot: 'borderBottomLeftRadius', value: 6, shorthand: 'borderRadius' }, { slot: 'opacity', value: 0.9 }]),
  createRule(3, [{ slot: 'flexGrow', value: 1 }, { slot: 'minWidth', value: 40, unit: UnitTag.Percent }]),
] as const

const hoverable = createRule(
  4,
  [{ slot: 'backgroundColor', value: 0x104060ff }, { slot: 'height', value: 40 }],
  [{ slot: 'backgroundColor', value: 0x306080ff, condition: STATE_HOVER }, { slot: 'height', value: 60, condition: STATE_HOVER }],
)
const sized = createDynamicRule(5, [{ slot: 'width' }, { slot: 'height' }], (width: number, height: number) => [width, height])

const area: JsPerformanceArea<Module> = {
  module: 'packages/nitro-strict-dom/src/native/runtime/style.ts',
  cases: [
    {
      // Mounting 1,000 elements whose rules are all different, nothing cached: merge, resolve and trie insert per element.
      name: 'merge and resolve, 1,000 distinct single rules, cold cache',
      calls: CALLS / ROWS / 4,
      prepare: (module) => {
        const rules = Array.from({ length: ROWS }, (_, index) => distinctRule(index))
        return () => {
          module.resetMergeCache()
          for (let index = 0; index < ROWS; index++) module.mergedFor(rules[index] ?? null, null).resolveShared(0)
        }
      },
    },
    {
      // The worst mount case of the spike: a three-rule array per element, all different, cold.
      name: 'merge and resolve, 1,000 distinct three-rule arrays, cold cache',
      calls: CALLS / ROWS / 4,
      prepare: (module) => {
        const arrays = Array.from({ length: ROWS }, (_, index) => [shared[0], distinctRule(index), shared[2]])
        return () => {
          module.resetMergeCache()
          for (let index = 0; index < ROWS; index++) module.mergedFor(arrays[index] ?? null, null).resolveShared(0)
        }
      },
    },
    {
      // A list of rows with the same three rules: one merge, then a lookup per row.
      name: 'merge lookup, 1,000 rows with the same three rules, warm cache',
      calls: CALLS / ROWS,
      prepare: (module) => {
        const arrays = Array.from({ length: ROWS }, () => [shared[0], shared[1], shared[2]])
        for (const array of arrays) module.mergedFor(array, null).resolveShared(0)
        return () => {
          for (let index = 0; index < ROWS; index++) module.mergedFor(arrays[index] ?? null, null).resolveShared(0)
        }
      },
    },
    {
      // A parent re-rendered with the same dynamic rules: the setter compares and does nothing.
      name: 'compare, 1,000 dynamic rules called with unchanged arguments',
      calls: CALLS / ROWS,
      prepare: (module) => {
        const before = Array.from({ length: ROWS }, (_, index) => [shared[0], sized(index, 20)])
        const after = Array.from({ length: ROWS }, (_, index) => [shared[0], sized(index, 20)])
        return () => {
          for (let index = 0; index < ROWS; index++) module.sameStyle(before[index], after[index])
        }
      },
    },
    {
      // A dynamic rule whose argument changed: a merge without the cache, a resolve and a diff per element.
      name: 'merge, resolve and diff, 1,000 dynamic rules with a new argument',
      calls: CALLS / ROWS / 4,
      prepare: (module) => {
        let turn = 0
        const resolved = Array.from({ length: ROWS }, (_, index) => module.resolveEntries(module.mergedFor(sized(index, 20), null), 0, true))
        return () => {
          turn += 1
          for (let index = 0; index < ROWS; index++) {
            const next = module.resolveEntries(module.mergedFor(sized(index + turn, 20), null), 0, true)
            const previous = resolved[index]
            if (previous !== undefined) module.diffResolved(previous, next)
            resolved[index] = next
          }
        }
      },
    },
    {
      // The writes between two shared resolved styles, as a state bit change asks for them: cached on the target.
      name: 'diff of shared resolved styles, cached, state bit on and off',
      calls: CALLS,
      prepare: (module) => {
        const merged = module.mergedFor(hoverable, null)
        const idle = merged.resolveShared(0)
        const hovered = merged.resolveShared(STATE_HOVER)
        let on = false
        return () => {
          on = !on
          if (on) module.cachedDiff(idle, hovered)
          else module.cachedDiff(hovered, idle)
        }
      },
    },
  ] satisfies JsPerformanceCase<Module>[],
}

export default area
