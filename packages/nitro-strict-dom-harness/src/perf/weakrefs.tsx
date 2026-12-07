import { render } from 'nitro-ui-harness'
import { View } from 'nitro-ui-renderer'
import { perfHeader } from './suite'
import { settleNow } from './settle'
import { perfTags } from '../timing/tags'
import { viewRenderer } from '../device/renderers/view'
import { mountWorkload } from './mount'

/**
 * Probes of NitroUI's JNI reference limits on Android (51,200 entries per table) with plain `View`s and nothing of
 * `nitro-strict-dom`: mount `count` views, unmount them, and repeat.
 *
 * - One mount of more than about 51,000 views aborts with `global reference table overflow`: every live view holds one.
 * - The abort the paired benchmark hit, `weak global reference table overflow` with about 43,000 `ViewState` entries, is NOT
 *   reproduced by this loop: 90 mounts of 1,000 views without a pause finished, in both variants.
 *
 * `settleEvery` (0 for none) collects and pauses every that many mounts. One progress line per mount, so the last line in the
 * log says how far it got. Details and the issue draft: `delivery/04-runtime.md`.
 */
export async function runWeakRefRepro(options: { count: number; mounts: number; settleEvery: number; variant: 'simple' | 'harness' }): Promise<void> {
  console.log(`${perfTags.header} ${JSON.stringify({ ...perfHeader({ scenario: 'weakrefs', count: options.count, mounts: options.mounts, settleEvery: options.settleEvery, variant: options.variant }), rounds: options.mounts, warmup: 0 })}`)
  const layout = { width: 390, flexDirection: 'row', flexWrap: 'wrap' } as const
  const leaf = { width: 40, height: 16, margin: 2 } as const
  let created = 0
  // `harness`: the mount workload of the paired benchmark, with plain `View`s on both sides of nothing: an empty tree first, then a
  // rerender that mounts the leaves with node refs, a frame read, an unmount and a frame wait.
  const workload = options.variant === 'harness' ? mountWorkload(viewRenderer, options.count) : undefined
  for (let mount = 1; mount <= options.mounts; mount++) {
    if (workload !== undefined) {
      const round = await workload.prepare()
      await round.run()
      await round.verify?.()
      await round.reset?.()
      created += options.count + 1
      console.log(`${perfTags.progress} ${JSON.stringify({ mount: mount, viewsCreated: created })}`)
      if (options.settleEvery > 0 && mount % options.settleEvery === 0) await settleNow(`mount ${mount}`)
      continue
    }
    const leaves = Array.from({ length: options.count }, (_, index) => <View key={index} layout={leaf} />)
    const tree = await render(<View layout={layout}>{leaves}</View>)
    created += options.count + 1
    await tree.unmount()
    console.log(`${perfTags.progress} ${JSON.stringify({ mount: mount, viewsCreated: created })}`)
    if (options.settleEvery > 0 && mount % options.settleEvery === 0) await settleNow(`mount ${mount}`)
  }
}
