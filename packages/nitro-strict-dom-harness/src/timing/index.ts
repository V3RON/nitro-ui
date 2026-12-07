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
  /**
   * The timed part. It may resolve with a number of milliseconds, which is then the sample instead of the wall time of the call:
   * for a workload whose call includes waiting for something that is not its work (the next frame, a scheduler tick). Say in the
   * workload why, and keep the end-to-end time as well.
   */
  run(): void | number | Promise<void | number>
  /** Checks the result after the timed window. Throw to fail the comparison. */
  verify?(): void | Promise<void>
  /** Undoes the round, for example by unmounting, after the timed window. */
  reset?(): void | Promise<void>
}

export type Workload = {
  name: string
  /** Called before every round, outside the timed window. */
  prepare(): PreparedRound | Promise<PreparedRound>
  /** Auxiliary numbers for the result line (medians of what the workload recorded besides the sample), read once after the rounds. */
  details?(): Record<string, number>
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
  /** Share of the samples (0 to 1) that sit within 1 ms of a multiple of the frame time, per side. */
  frameAligned: { a: number; b: number }
  /** What each workload says about its own samples (`Workload.details`). */
  aDetails?: Record<string, number>
  bDetails?: Record<string, number>
  /** Set when the samples look bound to the display refresh instead of to the work: see {@link frameAlignmentWarning}. */
  warnings: string[]
}

/** The refresh interval the samples are checked against: 60 Hz. */
export const frameMs = 1000 / 60

/**
 * The share of `samples` that lie within `band` ms of a whole multiple (1 or more) of `frame` ms. Samples that are bound to the
 * display refresh pile up there: in the first Release run of the mount scenario every sample was 49.4 to 50.0 ms, three frames,
 * whatever the work was. Uniformly spread samples would put about `2 * band / frame` (12%) there.
 */
export function frameAlignedShare(samples: number[], frame: number = frameMs, band = 1): number {
  if (samples.length === 0) return 0
  const near = samples.filter((sample) => {
    const multiple = Math.round(sample / frame)
    return multiple >= 1 && Math.abs(sample - multiple * frame) <= band
  })
  return near.length / samples.length
}

/** Half or more of the samples within 1 ms of a frame multiple is a warning: the window contains a wait for the display, so the numbers cannot show a difference smaller than a frame. */
export function frameAlignmentWarning(side: string, share: number): string | undefined {
  if (share < 0.5) return undefined
  return `${side}: ${Math.round(share * 100)}% of the samples are within 1 ms of a multiple of the ${frameMs.toFixed(2)} ms frame time. The timed window may be bound to the display refresh and not to the work, or the work may just be a whole number of frames long. Run the same workload at 0.5x and 2x its size: if the time does not scale with the size it is the display, and differences smaller than a frame cannot be read from it.`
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
  const reported = await round.run()
  const elapsed = typeof reported === 'number' ? reported : performance.now() - start
  await round.verify?.()
  await round.reset?.()
  return elapsed
}

export type CompareOptions = {
  rounds?: number
  warmup?: number
  label?: string
  /** Called between rounds (outside every timed window, after both sides ran) every `settleEvery` rounds, warm-up included. */
  settle?: (label: string) => void | Promise<void>
  settleEvery?: number
}

/**
 * Runs `a` and `b` for `rounds` rounds each, swapping which goes first every round. `control` is set when both sides are
 * the same workload, which the caller says (workload names can legitimately match for two renderers).
 */
export async function compare(a: Workload, b: Workload, options: CompareOptions & { control?: boolean } = {}): Promise<Comparison> {
  const rounds = options.rounds ?? 30
  const warmup = options.warmup ?? 3
  let roundsRun = 0
  const settle = async () => {
    roundsRun++
    if (options.settle !== undefined && options.settleEvery !== undefined && options.settleEvery > 0 && roundsRun % options.settleEvery === 0) await options.settle(`${options.label ?? a.name} round ${roundsRun}`)
  }
  for (let index = 0; index < warmup; index++) {
    await timeRound(a)
    await timeRound(b)
    await settle()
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
    await settle()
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
    frameAligned: { a: frameAlignedShare(aMs), b: frameAlignedShare(bMs) },
    aDetails: a.details?.(),
    bDetails: b.details?.(),
    warnings: [frameAlignmentWarning(`${a.name}`, frameAlignedShare(aMs)), frameAlignmentWarning(`${b.name}`, frameAlignedShare(bMs))].filter((warning): warning is string => warning !== undefined),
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
  /** Log the done line at the end (default true). A caller that runs several suites in a row logs one itself. */
  emitDone?: boolean
  /** Called after each comparison, for example to post it to a collector. */
  onResult?(comparison: Comparison): void | Promise<void>
  /**
   * Called between comparisons, outside any timed window, with the label of the comparison that just ended. A platform that
   * collects garbage on its own schedule uses it to pause and force a collection (the Android Release run: see `settle.ts`).
   */
  settle?(afterLabel: string): void | Promise<void>
  /** Also pause inside a comparison, between rounds, every this many rounds (default: only between comparisons). */
  settleEveryRounds?: number
}): Promise<Comparison[]> {
  const rounds = options.rounds ?? 30
  const warmup = options.warmup ?? 3
  console.log(`${perfTags.header} ${JSON.stringify({ ...options.header, rounds: rounds, warmup: warmup })}`)
  const results: Comparison[] = []
  const emit = async (comparison: Comparison) => {
    results.push(comparison)
    const { aMs, bMs, ...summary } = comparison
    console.log(`${perfTags.result} ${JSON.stringify({ ...summary, aMedianMs: round3(summary.aMedianMs), bMedianMs: round3(summary.bMedianMs), medianDifferenceMs: round3(summary.medianDifferenceMs), differencePercent: Math.round(summary.differencePercent * 10) / 10, differenceIqrMs: round3(summary.differenceIqrMs), frameAligned: { a: Math.round(summary.frameAligned.a * 100) / 100, b: Math.round(summary.frameAligned.b * 100) / 100 } })}`)
    for (const warning of comparison.warnings) console.warn(`WARNING (${comparison.label}) ${warning}`)
    // The system log truncates long lines (about 1 KB on iOS), so raw samples go out in chunks of 20 per line.
    for (const [side, samples] of [['a', aMs], ['b', bMs]] as const) {
      for (let offset = 0; offset < samples.length; offset += 20) {
        console.log(`${perfTags.raw} ${JSON.stringify({ label: comparison.label, side: side, offset: offset, ms: samples.slice(offset, offset + 20).map((value) => round3(value)) })}`)
      }
    }
    await options.onResult?.(comparison)
    await options.settle?.(comparison.label)
  }
  const control = (label: string) => compare(options.controlWorkload, options.controlWorkload, { rounds: rounds, warmup: warmup, label: label, control: true, settle: options.settle, settleEvery: options.settleEveryRounds })
  await emit(await control('A/A control before the pairs'))
  for (const pair of options.pairs) {
    await emit(await compare(pair.a, pair.b, { rounds: rounds, warmup: warmup, label: pair.label, control: pair.control ?? false, settle: options.settle, settleEvery: options.settleEveryRounds }))
  }
  await emit(await control('A/A control after the pairs'))
  if (options.emitDone !== false) console.log(`${perfTags.done} ${JSON.stringify({ comparisons: results.length })}`)
  return results
}

/**
 * How much to trust a pair given its control. A pair whose difference is smaller than the noise of the controls says nothing.
 * Returns the larger absolute difference among the controls, in percent.
 */
export function noiseFloorPercent(results: Comparison[]): number {
  return Math.max(0, ...results.filter((result) => result.control).map((result) => Math.abs(result.differencePercent)))
}
