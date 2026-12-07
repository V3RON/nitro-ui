import { Platform } from 'nitro-ui-core'
import { perfTags } from '../timing/tags'
import { benchConfig } from './benchConfig'

/**
 * Android only: NitroUI's `ViewState` keeps a JNI weak global reference per native view, and the runtime frees it only when the
 * Java object has been collected, which needs Hermes to drop its wrapper first. A benchmark that mounts and unmounts thousands of
 * views in a row overflows the table (51,200 entries) and the process aborts (`delivery/04-runtime.md`, section 9).
 *
 * The run therefore does fewer rounds per comparison and pauses between rounds and between comparisons. Before each pause the app
 * collects Hermes garbage (`churnHermes`), which drops the wrappers of the unmounted views, and the Java collector and the
 * native destructors then free the references while the app is idle. It logs a `NSD_PERF_SETTLE` line, which the host only notes. Both sides of every pair get the same treatment: it runs
 * between comparisons, never inside one, and the same number of times before the pair and after it.
 */
export function settleBetweenComparisons(): ((afterLabel: string) => Promise<void>) | undefined {
  if (benchConfig.settleMs <= 0 || Platform.OS !== 'android') return undefined
  return settleNow
}

let settles = 0

/**
 * Allocates and drops about 64 MB of JavaScript arrays, which makes Hermes run full collections (the young generation is promoted
 * and the old one swept) and so run the finalizers of the wrappers of unmounted native views. Nothing in an app can ask Hermes for
 * a collection otherwise: `gc()` is not exposed, and the activity's memory pressure handler can be reached from `adb` only when
 * Android accepts the trim level, which it does not for an app in the foreground.
 */
function churnHermes(): void {
  const keep: number[][] = []
  for (let chunk = 0; chunk < 64; chunk++) keep.push(new Array<number>(131072).fill(chunk))
  keep.length = 0
}

/** One pause, after a Hermes collection. The log line is for the host, which only notes it (no adb call may run during a timed round). */
export async function settleNow(afterLabel: string): Promise<void> {
  console.log(`${perfTags.settle} ${JSON.stringify({ index: settles++, after: afterLabel, settleMs: benchConfig.settleMs })}`)
  churnHermes()
  await new Promise<void>((resolve) => setTimeout(resolve, benchConfig.settleMs))
}

/** What the run header says about the workaround, so a number is never quoted without it. */
export function settleHeader(): Record<string, string | number> {
  if (benchConfig.settleMs <= 0 || Platform.OS !== 'android') return {}
  return {
    settleMs: benchConfig.settleMs,
    settleEveryRounds: benchConfig.settleRounds,
    settle: 'android weak global reference table: fewer rounds per comparison, and a pause after a Hermes collection forced from JavaScript (64 MB of garbage), between rounds and comparisons',
  }
}

/** Rounds between pauses inside a comparison (0 for none): the config says it, only on Android. */
export function settleEveryRounds(): number {
  return benchConfig.settleMs <= 0 || Platform.OS !== 'android' ? 0 : benchConfig.settleRounds
}
