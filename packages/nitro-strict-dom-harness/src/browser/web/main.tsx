import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { html } from 'nitro-strict-dom'
// Aliases the runner points at the fixtures and at the table of generated style modules (`bun run parity styles`).
import fixtures from 'parity-fixtures'
import { styleTable } from 'parity-styles'
import { wrapperId, type Fixture, type FixtureNode, type Frames } from '../../fixture'
import { measure } from '../measure'
import './harness.css'

const container = document.getElementById('root')!
const root = createRoot(container)
const byName = new Map((fixtures as Fixture[]).map((fixture) => [fixture.name, fixture]))

type Rules = (typeof styleTable)[string]

/** The same tree as `../render.tsx`, as `html.div` with the compiled rule of each node: this is the web target of nitro-strict-dom. */
function renderNode(node: FixtureNode, rules: Rules) {
  return (
    <html.div key={node.id} data-testid={node.id} data-text={node.text === undefined ? undefined : ''} style={rules[node.id]}>
      {node.text ?? node.children?.map((child) => renderNode(child, rules))}
    </html.div>
  )
}

function FixtureView({ fixture, rules }: { fixture: Fixture; rules: Rules }) {
  return (
    <html.div data-testid={wrapperId} data-reset={fixture.webResetWithoutMinSize ? 'auto-min' : undefined} style={rules[wrapperId]}>
      {renderNode(fixture.root, rules)}
    </html.div>
  )
}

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
      const rules = styleTable[name]
      if (fixture === undefined || rules === undefined) throw new Error(`No fixture named ${name}`)
      flushSync(() => root.render(<FixtureView fixture={fixture} rules={rules} />))
      return measure(container)
    },
  }
})
