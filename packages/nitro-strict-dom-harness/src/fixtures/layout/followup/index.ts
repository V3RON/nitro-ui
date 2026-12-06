import type { Fixture } from '../../../fixture'
import absolute from './absolute'
import autosize from './autosize'
import finding11 from './finding11'
import finding3 from './finding3'
import fractional from './fractional'
import minmax from './minmax'
import nested from './nested'
import overflow from './overflow'
import reverse from './reverse'
import tolerance from './tolerance'
import wrap from './wrap'

// The follow-up set. Groups are named `v2-*` so they cannot be confused with round one (`cases/index.ts`, 208 fixtures).
const followup: Fixture[] = [...wrap, ...nested, ...minmax, ...reverse, ...absolute, ...autosize, ...fractional, ...finding11, ...finding3, ...overflow, ...tolerance]
export default followup
