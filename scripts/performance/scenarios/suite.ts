import { ThreadBenchmark } from '@callstack/nitro-performance-analytics'
import { it } from 'nitro-ui-harness'
import { post } from '../workloads'
import { prepareAndroidViewLayout } from './androidViewLayout'
import { prepareBoxShadowMount } from './boxShadowMount'
import { prepareDomRuntime } from './domRuntime'
import { prepareImageCacheRebind } from './imageCache'
import { prepareScroll, prepareTextInput } from './interactions'
import type { InteractionAction, PhotoAction } from './interactionTypes'
import { prepareHardwareImages, prepareImages } from './images'
import { prepareListEquivalentUpdate } from './listEquivalentUpdate'
import { prepareMount, prepareUpdate } from './render'

export function registerSuite(nonce: string) {
  const measuredScenarios = [
    ['mount', prepareMount],
    ['update', prepareUpdate],
    ['android-view-layout', prepareAndroidViewLayout],
    ['image-cache-rebind', () => prepareImageCacheRebind(async (color, count) => {
      await post('/verify-image-cache', { nonce: nonce, color: color, count: count })
    })],
    ['list-equivalent-update', prepareListEquivalentUpdate],
    ['box-shadow-mount', prepareBoxShadowMount],
    ['dom-runtime', prepareDomRuntime],
  ] as const
  for (const [name, prepare] of measuredScenarios) {
    it(name, async () => {
      const scenario = await prepare()
      const window = new ThreadBenchmark(name)
      await scenario.run()
      const measurement = window.end()
      await scenario.verify()
      await post('/scenario', { nonce: nonce, name: name, window: measurement })
    })
  }

  async function drive(action: InteractionAction) {
    await post('/drive', { nonce: nonce, action: action })
  }
  async function verifyPhotos(action: PhotoAction, hardwareBitmaps: number) {
    await post('/verify-photos', { nonce: nonce, action: action, hardwareBitmaps: hardwareBitmaps })
  }
  const interactions = [
    ['text-input', prepareTextInput],
    ['scroll', prepareScroll],
    ['images', prepareImages],
    ['hardware-images', prepareHardwareImages],
  ] as const
  for (const [name, prepare] of interactions) {
    it(name, async () => {
      const scenario = await prepare(drive, verifyPhotos)
      await scenario.run()
      await scenario.verify()
    })
  }
}
