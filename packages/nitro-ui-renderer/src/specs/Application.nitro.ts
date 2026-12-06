import { Android, iOS, type HybridObject } from 'nitro-core'
import type { WindowScene } from './WindowScene.nitro'
import type { Window } from './Window.nitro'
import type { ContainerView } from './ContainerView.nitro'
import type { TextInput } from './TextInput/TextInput.nitro'

export * from '#nitro/Application'

@Android({
  language: 'kotlin',
  implementation: { className: 'HybridApplication' },
})
@iOS({
  language: 'swift',
  implementation: {
    className: 'HybridApplication',
  },
})
export declare class Application extends HybridObject {
  /** Whether box shadows and drop-shadow filters are available on this platform. */
  static readonly supportsShadows: boolean

  /**
   * Physical pixels per point of the main screen: `UIScreen.scale` on iOS, the display density on Android.
   * Layout nodes of existing views snap frames to whole points on iOS (they are created with a scale of 1). A caller that wants
   * frames on the pixel grid passes this number to `nitroLayout.NLSetScale(node, scale)` for its own nodes.
   */
  static readonly displayScale: number

  /** Creates an ordinary container view. */
  static createView(): ContainerView

  /** Creates an editable view. Multiline inputs wrap and scroll vertically. */
  static createTextInput(multiline: boolean): TextInput

  static registerRoot(onSceneCreated: (scene: WindowScene) => Window): void

  static reloadRuntime(): void
}
