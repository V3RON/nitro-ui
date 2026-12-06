// The paired timing kit. Ported from spike 02 and spike 01's `timing.ts`, with the lessons of spike 02's review:
// - the two workloads alternate inside every round and swap which goes first each round, so drift hits both equally;
// - an A/A control (the same workload on both sides) sits right before and right after every group of pairs and at the end,
//   because on the Android emulator the same workload drifted with its position in the suite;
// - every run starts with a header naming the build (Release or Debug, the framework id, the platform), because a Debug number
//   quoted as a Release number was the cheapest mistake to make;
// - raw samples are logged, not only medians, so the host can write them to a file and anyone can recompute.
// Timings are wall time from `performance.now()` on the main thread, not CPU time. State that next to any number.

/** One prepared round of a workload. Only `run` is timed. */
export type PreparedRound = {
  run(): void | Promise<void>
  /** Checks the result after the timed window. Throw to fail the comparison. */
  verify?(): void | Promise<void>
  /** Undoes the round, for example by unmounting, after the timed window. */
  reset?(): void | Promise<void>
}

export type Workload = {
  name: string
  /** Called before every round, outside the timed window. */
  prepare(): PreparedRound | Promise<PreparedRound>
}

export type Comparison = {
  label: string
  a: string
  b: string
  /** True when `a` and `b` are the same workload: a noise-floor control. */
  control: boolean
  rounds: number
  /** Milliseconds of wall time per round, in round order. */
  aMs: number[]
  bMs: number[]
  aMedianMs: number
  bMedianMs: number
  /** Median of the per-round differences b - a. Positive means b is slower. */
  medianDifferenceMs: number
  /** `medianDifferenceMs` as a percentage of `aMedianMs`. */
  differencePercent: number
  /** Interquartile range of the per-round differences, a rough noise measure. */
  differenceIqrMs: number
}

export type Header = {
  /** `release` or `debug`. A Debug number is indicative only. */
  build: 'release' | 'debug'
  platform: string
  /** The Static Hermes framework id, so a run can be tied to a build. `none` when the app runs bytecode. */
  frameworkId: string
  /** Free-form: renderer names, round counts, the commit. */
  [extra: string]: string | number | boolean
}

export function quantile(sorted: number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const low = sorted[lower] ?? 0
  const high = sorted[upper] ?? low
  return low + (high - low) * (position - lower)
}

export function median(values: number[]): number {
  return quantile([...values].sort((left, right) => left - right), 0.5)
}

async function timeRound(workload: Workload): Promise<number> {
  const round = await workload.prepare()
  const start = performance.now()
  await round.run()
  const elapsed = performance.now() - start
  await round.verify?.()
  await round.reset?.()
  return elapsed
}

export type CompareOptions = { rounds?: number; warmup?: number; label?: string }

/**
 * Runs `a` and `b` for `rounds` rounds each, swapping which goes first every round. `control` is set when both sides are
 * the same workload, which the caller says (workload names can legitimately match for two renderers).
 */
export async function compare(a: Workload, b: Workload, options: CompareOptions & { control?: boolean } = {}): Promise<Comparison> {
  const rounds = options.rounds ?? 30
  const warmup = options.warmup ?? 3
  for (let index = 0; index < warmup; index++) {
    await timeRound(a)
    await timeRound(b)
  }
  const aMs: number[] = []
  const bMs: number[] = []
  for (let index = 0; index < rounds; index++) {
    if (index % 2 === 0) {
      aMs.push(await timeRound(a))
      bMs.push(await timeRound(b))
    } else {
      bMs.push(await timeRound(b))
      aMs.push(await timeRound(a))
    }
  }
  const differences = aMs.map((value, index) => (bMs[index] ?? 0) - value).sort((left, right) => left - right)
  const aMedianMs = median(aMs)
  const medianDifferenceMs = quantile(differences, 0.5)
  return {
    label: options.label ?? `${a.name} vs ${b.name}`,
    a: a.name,
    b: b.name,
    control: options.control ?? false,
    rounds: rounds,
    aMs: aMs,
    bMs: bMs,
    aMedianMs: aMedianMs,
    bMedianMs: median(bMs),
    medianDifferenceMs: medianDifferenceMs,
    differencePercent: aMedianMs === 0 ? 0 : (medianDifferenceMs / aMedianMs) * 100,
    differenceIqrMs: quantile(differences, 0.75) - quantile(differences, 0.25),
  }
}

const round3 = (value: number) => Math.round(value * 1000) / 1000

import { perfTags } from './tags'

export { perfTags }

export type Pair = { label: string; a: Workload; b: Workload; control?: boolean }

/**
 * Runs pairs in order with an A/A control before and after the pairs, and a third control when the group is long, then logs the
 * header, one result line and one raw line per comparison, and a done line. Returns the comparisons.
 *
 * `controlWorkload` is the workload used for the controls: the baseline side of the pairs, so the control measures the noise
 * of exactly what the pairs compare against.
 */
export async function runPairedSuite(options: {
  header: Header
  pairs: Pair[]
  controlWorkload: Workload
  rounds?: number
  warmup?: number
  /** Called after each comparison, for example to post it to a collector. */
  onResult?(comparison: Comparison): void | Promise<void>
}): Promise<Comparison[]> {
  const rounds = options.rounds ?? 30
  const warmup = options.warmup ?? 3
  console.log(`${perfTags.header} ${JSON.stringify({ ...options.header, rounds: rounds, warmup: warmup })}`)
  const results: Comparison[] = []
  const emit = async (comparison: Comparison) => {
    results.push(comparison)
    const { aMs, bMs, ...summary } = comparison
    console.log(`${perfTags.result} ${JSON.stringify({ ...summary, aMedianMs: round3(summary.aMedianMs), bMedianMs: round3(summary.bMedianMs), medianDifferenceMs: round3(summary.medianDifferenceMs), differencePercent: Math.round(summary.differencePercent * 10) / 10, differenceIqrMs: round3(summary.differenceIqrMs) })}`)
    // The system log truncates long lines (about 1 KB on iOS), so raw samples go out in chunks of 20 per line.
    for (const [side, samples] of [['a', aMs], ['b', bMs]] as const) {
      for (let offset = 0; offset < samples.length; offset += 20) {
        console.log(`${perfTags.raw} ${JSON.stringify({ label: comparison.label, side: side, offset: offset, ms: samples.slice(offset, offset + 20).map((value) => round3(value)) })}`)
      }
    }
    await options.onResult?.(comparison)
  }
  const control = (label: string) => compare(options.controlWorkload, options.controlWorkload, { rounds: rounds, warmup: warmup, label: label, control: true })
  await emit(await control('A/A control before the pairs'))
  for (const pair of options.pairs) {
    await emit(await compare(pair.a, pair.b, { rounds: rounds, warmup: warmup, label: pair.label, control: pair.control ?? false }))
  }
  await emit(await control('A/A control after the pairs'))
  console.log(`${perfTags.done} ${JSON.stringify({ comparisons: results.length })}`)
  return results
}

/**
 * How much to trust a pair given its control. A pair whose difference is smaller than the noise of the controls says nothing.
 * Returns the larger absolute difference among the controls, in percent.
 */
export function noiseFloorPercent(results: Comparison[]): number {
  return Math.max(0, ...results.filter((result) => result.control).map((result) => Math.abs(result.differencePercent)))
}
