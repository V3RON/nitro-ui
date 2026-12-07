import { platformTolerance, type Platform } from '../fixture'

// Platform-free: the Bun host, the Hermes bundle and the unit tests all read the renderer names from here. A device renderer
// itself (React, NitroUI) lives under ./renderers and cannot be imported by the host.

/** Every renderer the harness knows. A log that names any other renderer is rejected by `report`. */
export const rendererNames = ['nitro-view', 'nitro-view-web', 'nitro-view-scaled', 'nitro-view-dom', 'html-div'] as const

/**
 * Renderers that pass the real display scale to every layout node (spec 07 finding 21), so iOS frames snap to the pixel grid
 * and not to whole points. They are judged at the Android tolerance on iOS too. `html-div` is one: the runtime calls
 * `NLSetScale` for every element, and `NLSetWebSizing`, and `nitro-view-dom` is the `View` that gets both, which `html-div`
 * is judged against.
 */
export const scaledRenderers: readonly string[] = ['nitro-view-scaled', 'nitro-view-dom', 'html-div']
export type RendererName = (typeof rendererNames)[number]

/**
 * The renderer a run uses when nothing selects another: `report --expect-renderer` defaults to it and `./current.ts` exports it
 * as `deviceRenderer`. Changing it changes which renderer the support table is generated from. `View` is the baseline that
 * milestone 04 judges `html-div` against, so it stays the default until `html-div` is the thing being measured.
 */
export const defaultRendererName: RendererName = 'nitro-view'

/** Which renderer `support.generated.json` and the merge into `support.json` come from, unless `support --renderer` says otherwise. */
export const supportRendererName: RendererName = 'nitro-view'

export function isRendererName(value: string): value is RendererName {
  return (rendererNames as readonly string[]).includes(value)
}

/** The geometry tolerance of a renderer on a platform: the platform's, except that a renderer with the real display scale is judged as Android is. */
export function rendererTolerance(renderer: string, platform: Platform): number {
  return scaledRenderers.includes(renderer) ? platformTolerance.android : platformTolerance[platform]
}
