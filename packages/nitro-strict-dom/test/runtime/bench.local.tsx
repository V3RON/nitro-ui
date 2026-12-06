// Local, not committed: host-side mount cost of View against html.div on the fake native layer (JIT, indicative).
import { Div, View, mount, rt, resetNativeCalls } from './harness'
import * as rules from './rules'
import type { ReactNode } from 'react'

const COUNT = 1000
const layout = { width: 40, height: 16, margin: 2 }
const viewStyle = { background: 0x104060ff }
const leaf = rules.rule([
  { slot: 'width', value: 40 },
  { slot: 'height', value: 16 },
  { slot: 'marginTop', value: 2, shorthand: 'margin' },
  { slot: 'marginRight', value: 2, shorthand: 'margin' },
  { slot: 'marginBottom', value: 2, shorthand: 'margin' },
  { slot: 'marginLeft', value: 2, shorthand: 'margin' },
  { slot: 'backgroundColor', value: 0x104060ff },
])
function viewTree(): ReactNode {
  return <View layout={{ flexDirection: 'row', flexWrap: 'wrap', width: 390 }}>{Array.from({ length: COUNT }, (_, i) => <View key={i} layout={layout} style={viewStyle} />)}</View>
}
function htmlTree(): ReactNode {
  return <Div>{Array.from({ length: COUNT }, (_, i) => <Div key={i} style={leaf} />)}</Div>
}
function time(name: string, tree: () => ReactNode, reset: () => void) {
  const samples: number[] = []
  for (let round = 0; round < 25; round++) {
    reset()
    const app = mount()
    const start = performance.now()
    app.render(tree())
    samples.push(performance.now() - start)
    app.unmount()
  }
  samples.sort((a, b) => a - b)
  console.log(`${name}: median ${samples[12]!.toFixed(2)} ms min ${samples[0]!.toFixed(2)} ms`)
}
for (let pass = 0; pass < 2; pass++) {
  time('View ', viewTree, resetNativeCalls)
  time('html.div', htmlTree, () => { resetNativeCalls(); rt.resetStats() })
}
