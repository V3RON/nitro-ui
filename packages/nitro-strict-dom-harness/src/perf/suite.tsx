import { Platform } from 'nitro-ui-core'
import type { DeviceRenderer } from '../device/renderer'
import { runPairedSuite, type Comparison, type Header, type Pair } from '../timing'
import { mountWorkload } from './mount'

function frameworkId(): string {
  const framework: unknown = Reflect.get(globalThis, '__nitroUIFramework')
  return typeof framework === 'object' && framework !== null && 'id' in framework && typeof framework.id === 'string' ? framework.id : 'none'
}

export function perfHeader(extra: Record<string, string | number | boolean>): Header {
  return { build: __DEV__ ? 'debug' : 'release', platform: Platform.OS, frameworkId: frameworkId(), ...extra }
}

/**
 * The paired mount comparison of spec 02: `baseline` against `candidate`, with A/A controls around it. Today both are the
 * `View` renderer (an A/A pair, which is what milestone 02 delivers); milestone 04 passes `htmlRenderer` as `candidate`.
 * Further pairs of the same shape (re-render of a parent, update of 100 elements) are added by the milestone that owns them.
 */
export function runMountSuite(options: { baseline: DeviceRenderer; candidate: DeviceRenderer; count?: number; rounds?: number; warmup?: number; emitDone?: boolean }): Promise<Comparison[]> {
  const count = options.count ?? 1000
  const baseline = mountWorkload(options.baseline, count)
  const pairs: Pair[] = [
    { label: `Mount ${count}: ${options.baseline.name} against ${options.candidate.name}`, a: baseline, b: mountWorkload(options.candidate, count), control: options.baseline === options.candidate },
  ]
  return runPairedSuite({
    header: perfHeader({ scenario: 'mount', count: count, baseline: options.baseline.name, candidate: options.candidate.name }),
    pairs: pairs,
    controlWorkload: baseline,
    rounds: options.rounds,
    warmup: options.warmup,
    emitDone: options.emitDone,
  })
}
