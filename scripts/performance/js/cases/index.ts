import type { JsPerformanceArea } from '../case'
import dom from './dom'
import list from './list'
import styleDynamic from './styleDynamic'
import styleFallback from './styleFallback'

/**
 * Every area the suite runs. To add one, create `cases/<name>.ts` with a default
 * export and register it here under the same name.
 */
export const areas: Record<string, JsPerformanceArea<never>> = {
  list: list,
  styleFallback: styleFallback,
  styleDynamic: styleDynamic,
  dom: dom,
}
