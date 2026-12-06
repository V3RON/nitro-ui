import type { Fixture } from '../../fixture'
import absolute from './absolute'
import align from './align'
import defaults from './defaults'
import direction from './direction'
import findings from './findings'
import flex from './flex'
import gaps from './gaps'
import justify from './justify'
import margins from './margins'
import rounding from './rounding'

/** Spike 01 round one: 208 fixtures in 15 groups. */
const core: Fixture[] = [...defaults, ...direction, ...justify, ...align, ...flex, ...gaps, ...margins, ...absolute, ...rounding, ...findings]
export default core
