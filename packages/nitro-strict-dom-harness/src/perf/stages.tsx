import { createRule, type CompiledRule } from 'nitro-strict-dom/shared'
import { buildMerged, declaredFlags, mergedFor, resetMergeCache, resolveEntries } from 'nitro-strict-dom/runtime'
import { median, quantile } from '../timing'
import { perfTags } from '../timing/tags'
import { perfHeader } from './suite'

// The cost of the stages of a cold mount, JavaScript only, on the device (Hermes, Static Hermes for the framework): which part of
// the +11.6% of the cold three-rule arrays (spec 04, mount scenarios) is the merge, the trie, the resolution. No native view
// is touched. Each stage is timed over 1,000 elements, `reps` times; the line is the median of those. The numbers say where the
// time is, not what a mount costs.

const margin = { shorthand: 'margin' } as const
const BACKGROUND = 0x104060ff
const baseRule: CompiledRule = createRule(3, [
  { slot: 'marginTop', value: 2, ...margin },
  { slot: 'marginRight', value: 2, ...margin },
  { slot: 'marginBottom', value: 2, ...margin },
  { slot: 'marginLeft', value: 2, ...margin },
  { slot: 'backgroundColor', value: BACKGROUND },
])
const heightRule: CompiledRule = createRule(4, [{ slot: 'height', value: 16 }])

const widthOf = (index: number) => 40 + (index % 50) * 0.5

function distinctSingle(count: number): CompiledRule[] {
  return Array.from({ length: count }, (_, index) =>
    createRule(100 + index, [
      { slot: 'width', value: widthOf(index) },
      { slot: 'height', value: 16 },
      { slot: 'marginTop', value: 2, ...margin },
      { slot: 'marginRight', value: 2, ...margin },
      { slot: 'marginBottom', value: 2, ...margin },
      { slot: 'marginLeft', value: 2, ...margin },
      { slot: 'backgroundColor', value: BACKGROUND },
    ]),
  )
}

function distinctArrays(count: number): CompiledRule[][] {
  const widths = Array.from({ length: count }, (_, index) => createRule(2000 + index, [{ slot: 'width', value: widthOf(index) }]))
  return widths.map((width) => [baseRule, width, heightRule])
}

function emit(label: string, samples: number[], note: string): void {
  const sorted = [...samples].sort((left, right) => left - right)
  const value = Math.round(median(samples) * 1000) / 1000
  console.log(`${perfTags.result} ${JSON.stringify({ label: `${label}${note}`, a: label, b: label, control: false, rounds: samples.length, aMedianMs: value, bMedianMs: value, medianDifferenceMs: 0, differencePercent: 0, differenceIqrMs: Math.round((quantile(sorted, 0.75) - quantile(sorted, 0.25)) * 1000) / 1000, frameAligned: { a: 0, b: 0 }, warnings: [] })}`)
}

export function runStages(options: { count: number; reps: number }): void {
  const { count, reps } = options
  console.log(`${perfTags.header} ${JSON.stringify({ ...perfHeader({ scenario: 'stages', count: count }), rounds: reps, warmup: 3 })}`)
  const singles = distinctSingle(count)
  const arrays = distinctArrays(count)
  const time = (label: string, body: () => void, before?: () => void) => {
    const samples: number[] = []
    for (let rep = 0; rep < reps + 3; rep++) {
      before?.()
      const start = performance.now()
      body()
      const elapsed = performance.now() - start
      if (rep >= 3) samples.push(elapsed)
    }
    emit(label, samples, ` (${count} elements)`)
  }
  let sink = 0
  time('empty loop, per-element array read', () => {
    for (let index = 0; index < count; index++) sink += (arrays[index] as CompiledRule[]).length
  })
  time('declaredFlags, three-rule arrays', () => {
    for (let index = 0; index < count; index++) sink += declaredFlags(arrays[index] as CompiledRule[])
  })
  time('mergedFor cold, single rules', () => {
    for (let index = 0; index < count; index++) sink += mergedFor(singles[index] ?? null, null).flags
  }, resetMergeCache)
  time('mergedFor cold, three-rule arrays', () => {
    for (let index = 0; index < count; index++) sink += mergedFor(arrays[index] ?? null, null).flags
  }, resetMergeCache)
  time('buildMerged alone, three rules, no trie', () => {
    for (let index = 0; index < count; index++) sink += buildMerged(arrays[index] as CompiledRule[], []).flags
  })
  time('buildMerged alone, one rule with seven entries', () => {
    for (let index = 0; index < count; index++) sink += buildMerged([singles[index] as CompiledRule], []).flags
  })
  const merged = arrays.map((rules) => buildMerged(rules, []))
  const mergedSingle = singles.map((rule) => buildMerged([rule], []))
  time('resolveEntries (shared, no variants), merged three-rule arrays', () => {
    for (let index = 0; index < count; index++) sink += resolveEntries(merged[index]!, 0, false).slots.length
  })
  time('resolveEntries (shared, no variants), single rules', () => {
    for (let index = 0; index < count; index++) sink += resolveEntries(mergedSingle[index]!, 0, false).slots.length
  })
  time('mergedFor cold + resolveShared, single rules', () => {
    for (let index = 0; index < count; index++) sink += mergedFor(singles[index] ?? null, null).resolveShared(0).slots.length
  }, resetMergeCache)
  time('mergedFor cold + resolveShared, three-rule arrays', () => {
    for (let index = 0; index < count; index++) sink += mergedFor(arrays[index] ?? null, null).resolveShared(0).slots.length
  }, resetMergeCache)
  // The cost of the access forms the runtime's hot loops use: a typed array and a plain array, 7 reads and 7 writes per element.
  const typed = new Int32Array(0x7100)
  const plain: number[] = new Array<number>(0x7100).fill(0)
  time('typed array, 7 reads + 7 writes per element', () => {
    for (let index = 0; index < count; index++) {
      for (let at = 0; at < 7; at++) {
        const key = (index * 7 + at) & 0x3fff
        if (typed[key] === index) sink++
        typed[key] = index
      }
    }
  })
  time('plain array, 7 reads + 7 writes per element', () => {
    for (let index = 0; index < count; index++) {
      for (let at = 0; at < 7; at++) {
        const key = (index * 7 + at) & 0x3fff
        if (plain[key] === index) sink++
        plain[key] = index
      }
    }
  })
  time('array push, 7 pushes into two fresh arrays per element', () => {
    for (let index = 0; index < count; index++) {
      const a: number[] = []
      const b: number[] = []
      for (let at = 0; at < 7; at++) {
        a.push(at)
        b.push(at)
      }
      sink += a.length + b.length
    }
  })
  time('array fill by index, 7 stores into two preallocated arrays per element', () => {
    for (let index = 0; index < count; index++) {
      const a: number[] = new Array<number>(7)
      const b: number[] = new Array<number>(7)
      for (let at = 0; at < 7; at++) {
        a[at] = at
        b[at] = at
      }
      sink += a.length + b.length
    }
  })
  console.log(`${perfTags.done} ${JSON.stringify({ suite: 'stages', sink: sink })}`)
}
