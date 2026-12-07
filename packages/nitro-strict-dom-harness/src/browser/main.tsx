import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
// `parity-fixtures` is an alias that the runner points at the fixture module it was given.
import fixtures from 'parity-fixtures'
import type { Fixture, Frames } from '../fixture'
import { measure } from './measure'
import { FixtureView } from './render'

const container = document.getElementById('root')!
const root = createRoot(container)
const byName = new Map((fixtures as Fixture[]).map((fixture) => [fixture.name, fixture]))

declare global {
  interface Window {
    __parity: { names: string[]; run(name: string): Frames }
  }
}

// The text fixtures need Ahem: measuring before the font has loaded would measure the fallback font.
void document.fonts.load('10px Ahem', 'x').then(() => {
  window.__parity = {
    names: [...byName.keys()],
    run(name) {
      const fixture = byName.get(name)
      if (fixture === undefined) throw new Error(`No fixture named ${name}`)
      flushSync(() => root.render(<FixtureView fixture={fixture} />))
      return measure(container)
    },
  }
})
