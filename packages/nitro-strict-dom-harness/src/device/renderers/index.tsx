import type { DeviceRenderer } from '../renderer'
import { viewRenderer } from './view'

/**
 * Every renderer that can run on a device, by name. The parity test files register one `describe` block per renderer in this
 * table, tagged `[<name>]`, and the host selects which ones run with `nitro-ui test -t '\[<name>\]'`, so `View` and `html.*`
 * are two runs of the same bundle, judged side by side, and neither replaces the other.
 * Milestone 04 adds `[htmlRenderer.name]: htmlRenderer` here.
 */
export const renderers: Record<string, DeviceRenderer> = {
  [viewRenderer.name]: viewRenderer,
}
