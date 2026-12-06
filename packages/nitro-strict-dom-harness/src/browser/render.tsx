import type { CSSProperties, ReactNode } from 'react'
import { colorFor, defaultViewport, textFont, wrapperId, type Fixture, type FixtureNode, type WebStyle } from '../fixture'
import './reset.css'

const unitless = new Set(['flexGrow', 'flexShrink', 'aspectRatio'])

function length(value: unknown, key: string): string | number | undefined {
  if (typeof value === 'number') return unitless.has(key) ? value : `${value}px`
  return value as string | undefined
}

/**
 * Translates a fixture style to CSS. Numbers become px, `flexGrow`, `flexShrink` and `aspectRatio` stay unitless. Shorthand
 * precedence is the contract's (spec 01, "Style merging"): a physical side wins over its logical axis, which wins over the
 * shorthand, whatever the order in the object.
 */
export function toCss(style: WebStyle | undefined): CSSProperties {
  if (style === undefined) return {}
  const css: Record<string, string | number | undefined> = {}
  for (const [key, value] of Object.entries(style)) {
    if (/^(margin|padding)(Inline|Block)?$/.test(key)) continue
    if (key === 'borderWidth') css.borderWidth = `${value}px`
    else css[key] = length(value, key)
  }
  for (const kind of ['margin', 'padding'] as const) {
    const all = style[kind]
    const inline = style[`${kind}Inline`]
    const block = style[`${kind}Block`]
    const sides = {
      Left: style[`${kind}Left`] ?? inline ?? all,
      Right: style[`${kind}Right`] ?? inline ?? all,
      Top: style[`${kind}Top`] ?? block ?? all,
      Bottom: style[`${kind}Bottom`] ?? block ?? all,
    }
    for (const [side, value] of Object.entries(sides)) if (value !== undefined) css[`${kind}${side}`] = length(value, kind)
  }
  return css as CSSProperties
}

function renderNode(node: FixtureNode): ReactNode {
  const color = colorFor(node.id)
  const background = `rgb(${color >>> 24}, ${(color >>> 16) & 255}, ${(color >>> 8) & 255})`
  if (node.text !== undefined) {
    // A text leaf is a block with the text in it. Its width and height come from the text, as a measured leaf's do on a device.
    const font = { fontFamily: textFont.family, fontSize: textFont.size, lineHeight: `${textFont.lineHeight}px`, display: 'block' }
    return (
      <div key={node.id} className="nud-box" data-testid={node.id} style={{ ...toCss(node.style), ...font, background: background }}>
        {node.text}
      </div>
    )
  }
  return (
    <div key={node.id} className="nud-box" data-testid={node.id} style={{ ...toCss(node.style), background: background }}>
      {node.children?.map(renderNode)}
    </div>
  )
}

export function FixtureView({ fixture }: { fixture: Fixture }) {
  const { width, height } = fixture.viewport ?? defaultViewport
  return (
    <div className="nud-box" data-testid={wrapperId} data-reset={fixture.webResetWithoutMinSize ? 'auto-min' : undefined} style={{ width: width, height: height }}>
      {renderNode(fixture.root)}
    </div>
  )
}
