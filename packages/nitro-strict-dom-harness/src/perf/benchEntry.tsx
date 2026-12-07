// App entry for the Release benchmark. `bun run parity perf --release` points `apps/example/src/index.tsx` at this file for the
// duration of one build, then restores it (spike 02's approach: the Xcode and Gradle builds both load that entry). On launch it
// waits for the first frame to settle, runs the paired mount suite once with the log tags the host collects, and stops.
import 'nitro-ui-runtime'
import { useEffect } from 'react'
import { Application, renderRoot, ViewController, Window } from 'nitro-ui-renderer'
import { HarnessRoot } from '../../../nitro-ui-harness/src/render'
import { candidateRenderer } from '../device/current'
import { viewWebRenderer } from '../device/renderers'
import { viewRenderer } from '../device/renderers/view'
import { perfTags } from '../timing/tags'
import { benchConfig } from './benchConfig'
import { runLayoutSuite } from './layout'
import { runRuntimeSuite } from './runtime'
import { runMountSuite } from './suite'
import { runStages } from './stages'
import { runWeakRefRepro } from './weakrefs'

async function run() {
  // Let the first frame and launch work settle before timing anything.
  await new Promise<void>((resolve) => setTimeout(resolve, 1500))
  // The reproduction of the Android limit runs first when asked for (`mounts` > 0), then the suite. It is plain views.
  if (benchConfig.mounts > 0) {
    await runWeakRefRepro({ count: benchConfig.counts[0] ?? 1000, mounts: benchConfig.mounts, settleEvery: benchConfig.settleEvery, variant: benchConfig.weakVariant })
    if (benchConfig.suite === 'weakrefs') {
      console.log(`${perfTags.done} ${JSON.stringify({ suite: 'weakrefs', mounts: benchConfig.mounts })}`)
      return
    }
  }
  if (benchConfig.suite === 'layout') {
    await runLayoutSuite({ baseline: viewRenderer, candidate: viewWebRenderer, rounds: benchConfig.rounds, warmup: benchConfig.warmup })
    console.log(`${perfTags.done} ${JSON.stringify({ counts: benchConfig.counts, suite: 'layout' })}`)
    return
  }
  if (benchConfig.suite === 'stages') {
    runStages({ count: benchConfig.counts[0] ?? 1000, reps: benchConfig.rounds })
    return
  }
  if (benchConfig.suite === 'runtime') {
    for (const count of benchConfig.counts) await runRuntimeSuite({ count: count, rounds: benchConfig.rounds, warmup: benchConfig.warmup, emitDone: false })
    console.log(`${perfTags.done} ${JSON.stringify({ counts: benchConfig.counts, suite: 'runtime' })}`)
    return
  }
  for (const count of benchConfig.counts) await runMountSuite({ baseline: viewRenderer, candidate: candidateRenderer, count: count, rounds: benchConfig.rounds, warmup: benchConfig.warmup, emitDone: false })
  console.log(`${perfTags.done} ${JSON.stringify({ counts: benchConfig.counts })}`)
}

function BenchRoot() {
  useEffect(() => {
    run().catch((error: unknown) => {
      const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
      console.log(`${perfTags.done} ${JSON.stringify({ error: message.slice(0, 600) })}`)
    })
  }, [])
  return <HarnessRoot />
}

Application.registerRoot((scene) => {
  const controller = new ViewController()
  controller.view.setBackgroundColor(0xffffffff)
  renderRoot(<BenchRoot />, controller)
  return new Window(scene, controller)
})
