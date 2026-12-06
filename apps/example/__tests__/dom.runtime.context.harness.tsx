import { useState } from 'react'
import { describe, expect, it, render, waitFor } from 'nitro-ui-harness'
import { View } from 'nitro-ui-renderer'
import { environment, setColorScheme } from 'nitro-strict-dom/runtime'
import { countNativeCalls } from '../dom-runtime/counting'
import { Div, capture, record } from '../dom-runtime/elements'
import * as rules from '../dom-runtime/rules'

// Variables, themes and media queries on a device: values resolved per element scope, flipped by
// the environment with no React commit.

describe('nitro-strict-dom runtime - variables, themes and the environment on a device', () => {
  it('a variable reads its definition, a theme overrides it for its subtree, and the nearest scope wins', async () => {
    const plain = capture()
    const inRed = capture()
    const inGreen = capture()
    await render(
      <Div>
        <Div ref={plain.set} style={rules.paint} />
        <Div style={rules.red}>
          <Div ref={inRed.set} style={rules.paint} />
          <Div style={rules.green}>
            <Div ref={inGreen.set} style={rules.paint} />
          </Div>
        </Div>
      </Div>,
    )
    expect(record(plain).view.backgroundColor).toBe(0x111111ff)
    expect(record(inRed).view.backgroundColor).toBe(0xff0000ff)
    expect(record(inGreen).view.backgroundColor).toBe(0x00ff00ff)
  })

  it('switching a theme on an ancestor updates descendants through a foreign view, without rendering them', async () => {
    const leaf = capture()
    let renders = 0
    function Leaf() {
      renders += 1
      return <Div ref={leaf.set} style={rules.paint} />
    }
    const content = (
      <View>
        <Leaf />
      </View>
    )
    let set: (value: 'red' | 'green' | 'none') => void = () => {}
    function Themed() {
      const [which, setWhich] = useState<'red' | 'green' | 'none'>('red')
      set = setWhich
      return <Div style={which === 'red' ? rules.red : which === 'green' ? rules.green : null}>{content}</Div>
    }
    await render(<Themed />)
    expect(record(leaf).view.backgroundColor).toBe(0xff0000ff)
    renders = 0
    set('green')
    await waitFor(() => expect(record(leaf).view.backgroundColor).toBe(0x00ff00ff))
    set('none')
    await waitFor(() => expect(record(leaf).view.backgroundColor).toBe(0x111111ff))
    expect(renders).toBe(0)
  })

  it('a media query on a variable flips every element that reads it with one write each, and no layout pass', async () => {
    const refs = Array.from({ length: 20 }, () => capture())
    await render(
      <Div>
        {refs.map((ref, index) => (
          <Div key={index} ref={ref.set} style={rules.paintSurface} />
        ))}
      </Div>,
    )
    expect(record(refs[3] ?? capture()).view.backgroundColor).toBe(0x222222ff)
    const counter = countNativeCalls()
    try {
      for (const ref of refs) counter.watch(record(ref).view)
      counter.reset()
      setColorScheme(1)
      await waitFor(() => expect(record(refs[3] ?? capture()).view.backgroundColor).toBe(0xeeeeeeff))
      expect(counter.snapshot()['view.setBackgroundColor']).toBe(20)
      expect(counter.snapshot()['layout.NLSolve'] ?? 0).toBe(0)
      setColorScheme(0)
      await waitFor(() => expect(record(refs[3] ?? capture()).view.backgroundColor).toBe(0x222222ff))
    } finally {
      counter.restore()
      setColorScheme(0)
    }
  })

  it('a viewport unit is a share of the root, which the renderer reports before the first layout', async () => {
    const ref = capture()
    await render(<Div ref={ref.set} style={rules.reads} />)
    const native = record(ref).view
    expect(environment.width).toBeGreaterThan(0)
    // `minWidth: 10vw` is 10% of the root, and the layout engine agrees: the element is at least that wide.
    expect(record(ref).resolved?.values[0]).toBeCloseTo(environment.width / 10, 3)
    expect(native.getFrame().width).toBeGreaterThanOrEqual(environment.width / 10 - 1)
  })
})
