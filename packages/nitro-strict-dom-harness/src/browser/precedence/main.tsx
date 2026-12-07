import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { html } from 'nitro-strict-dom'
import { styleOf, themes } from 'parity-precedence'
import { precedenceCases, type PrecedenceCase } from '../../precedence/cases'

// A box needs a size to be hovered: the text `x` gives every element a line.
const tags = html as unknown as Record<string, ComponentType<Record<string, unknown>>>

function Probe({ item }: { item: PrecedenceCase }) {
  const Tag = tags[item.element ?? 'div']!
  const Child = item.child === undefined ? undefined : tags[item.child]!
  let node = (
    <Tag data-probe={item.name} style={styleOf[item.name]!()} {...item.props}>
      {Child === undefined ? 'x' : <Child data-field={item.name} />}
    </Tag>
  )
  for (const name of [...(item.themes ?? [])].reverse()) {
    const Wrapper = html.div
    node = <Wrapper style={(themes as Record<string, never>)[name]}>{node}</Wrapper>
  }
  return <html.div data-case={item.name}>{node}</html.div>
}

createRoot(document.getElementById('root')!).render(
  <html.div>
    {precedenceCases.map((item) => (
      <Probe key={item.name} item={item} />
    ))}
  </html.div>,
)
;(window as unknown as { __precedence: { ready: boolean } }).__precedence = { ready: true }
