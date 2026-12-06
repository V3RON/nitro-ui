// The renderer a run uses when nothing selects another. Both sides stay available: `renderers` (./renderers) holds every renderer
// by name and the parity test files register all of them, so a run picks `View`, `html-div` or both without a rebuild
// (`bun run parity device --renderers nitro-view,html-div`). Which name is the default lives in ./names.ts, which the host can import.
import { defaultRendererName } from './names'
import { renderers } from './renderers'

export { defaultRendererName }
export const deviceRenderer = renderers[defaultRendererName]!

/** The candidate side of the mount pair: `html-div` once milestone 04 registers it, otherwise `View` again (an A/A pair). */
export const candidateRenderer = renderers['html-div'] ?? deviceRenderer
