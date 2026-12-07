import { Platform } from 'nitro-ui-core'
import { perfTags } from '../timing/tags'
import { benchConfig } from './benchConfig'

/**
 * Android only: NitroUI's `ViewState` keeps a JNI weak global reference per native view, and the runtime frees it only when the
 * Java object has been collected, which needs Hermes to drop its wrapper first. A benchmark that mounts and unmounts thousands of
 * views in a row overflows the table (51,200 entries) and the process aborts (`delivery/04-runtime.md`, section 9).
 *
 * The run therefore does fewer rounds per comparison and pauses between comparisons. During the pause the app logs a
 * `NSD_PERF_SETTLE` line, which the host answers by sending the app a memory pressure signal (`am send-trim-memory`). The
 * activity turns it into a Hermes collection, which drops the wrappers of the unmounted views, and the Java collector and the
 * native destructors then free the references while the app is idle. Both sides of every pair get the same treatment: it runs
 * between comparisons, never inside one, and the same number of times before the pair and after it.
 */
export function settleBetweenComparisons(): ((afterLabel: string) => Promise<void>) | undefined {
  if (benchConfig.settleMs <= 0 || Platform.OS !== 'android') return undefined
  return settleNow
}

let settles = 0

/** One pause with the request to the host. */
export async function settleNow(afterLabel: string): Promise<void> {
  console.log(`${perfTags.settle} ${JSON.stringify({ index: settles++, after: afterLabel, settleMs: benchConfig.settleMs })}`)
  await new Promise<void>((resolve) => setTimeout(resolve, benchConfig.settleMs))
}

/** What the run header says about the workaround, so a number is never quoted without it. */
export function settleHeader(): Record<string, string | number> {
  if (benchConfig.settleMs <= 0 || Platform.OS !== 'android') return {}
  return {
    settleMs: benchConfig.settleMs,
    settleEveryRounds: benchConfig.settleRounds,
    settle: 'android weak global reference table: fewer rounds per comparison, and a pause with a host-forced Hermes collection (am send-trim-memory) between comparisons',
  }
}

/** Rounds between pauses inside a comparison (0 for none): the config says it, only on Android. */
export function settleEveryRounds(): number {
  return benchConfig.settleMs <= 0 || Platform.OS !== 'android' ? 0 : benchConfig.settleRounds
}
