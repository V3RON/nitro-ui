import { render } from 'nitro-ui-harness'
import { View } from 'nitro-ui-renderer'
import { perfHeader } from './suite'
import { settleNow } from './settle'
import { perfTags } from '../timing/tags'

/**
 * The minimal reproduction of the Android limit, with plain NitroUI `View`s and nothing of `nitro-strict-dom`: mount `count` views,
 * unmount them, and repeat. Each native view keeps a JNI weak global reference (`ViewState`, through the layout node) that is
 * released only after the Java object is collected, and `detachDeletedInstance` does not dispose views. The process aborts with
 * `JNI ERROR (app bug): weak global reference table overflow (max=51200)` after about 43,000 to 51,000 views, whatever `count` is.
 *
 * `settleEvery` (0 for none) pauses and asks the host for a collection every that many mounts: the same run then survives.
 * One progress line per mount, so the last line in the log says how far it got.
 */
export async function runWeakRefRepro(options: { count: number; mounts: number; settleEvery: number }): Promise<void> {
  console.log(`${perfTags.header} ${JSON.stringify({ ...perfHeader({ scenario: 'weakrefs', count: options.count, mounts: options.mounts, settleEvery: options.settleEvery }), rounds: options.mounts, warmup: 0 })}`)
  const layout = { width: 390, flexDirection: 'row', flexWrap: 'wrap' } as const
  const leaf = { width: 40, height: 16, margin: 2 } as const
  let created = 0
  for (let mount = 1; mount <= options.mounts; mount++) {
    const leaves = Array.from({ length: options.count }, (_, index) => <View key={index} layout={leaf} />)
    const tree = await render(<View layout={layout}>{leaves}</View>)
    created += options.count + 1
    await tree.unmount()
    console.log(`${perfTags.progress} ${JSON.stringify({ mount: mount, viewsCreated: created })}`)
    if (options.settleEvery > 0 && mount % options.settleEvery === 0) await settleNow(`mount ${mount}`)
  }
}
