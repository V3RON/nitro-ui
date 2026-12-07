import { html } from 'nitro-strict-dom'
import type { ReactNode } from 'react'
import { createRule, type CompiledRule } from 'nitro-strict-dom/shared'
import { frameSourceOf, type BoxProps, type DeviceRenderer, type FrameSource } from '../renderer'
import { viewDomRenderer } from './viewDom'
import { ruleFromWebStyle } from './webStyle'

// A box as the fixture tests see it with `html.div`: the node's style as a compiled rule, and a ref that is the element
// record of milestone 04. Its native view reports the frame, until milestone 17 provides `getBoundingClientRect()`.
type Element = (props: { style?: unknown; children?: ReactNode; ref?: (instance: unknown) => void }) => ReactNode
const Div = html.div as unknown as Element

type Frame = { x: number; y: number; width: number; height: number }
type WithView = { view: { getFrameInWindow(): Frame } }

function frameSourceOfElement(instance: unknown): FrameSource | null {
  if (instance === null || typeof instance !== 'object' || !('view' in instance)) return null
  const view = (instance as WithView).view
  return frameSourceOf(() => view.getFrameInWindow())
}

/**
 * `html.div`, judged side by side with `nitro-view-dom`. A fixture style is compiled by the stand-in in `./webStyle` until milestone
 * 03's output is used. Text is milestone 09: a text leaf is the `Text` of `nitro-view-dom`, so those fixtures judge `html.div`
 * containers around NitroUI's text.
 */
export const htmlRenderer: DeviceRenderer = {
  name: 'html-div',
  relayoutForText: true,
  box(props: BoxProps) {
    if (props.text !== undefined) return viewDomRenderer.box(props)
    const { id, style, color, nodeRef, rule, children } = props
    const fixtureRule = rule ?? ruleFromWebStyle(style)
    // The background is not compared (paint), it makes a failure visible.
    const paint = backgroundRule(color)
    return (
      <Div key={id} ref={(instance) => nodeRef(frameSourceOfElement(instance))} style={fixtureRule === undefined ? paint : [fixtureRule, paint]}>
        {children}
      </Div>
    )
  },
}

const paintCache = new Map<number, CompiledRule>()
/** The background as a rule of its own, so that it is one more static rule in an array, as an author's style would be. */
function backgroundRule(color: number): CompiledRule {
  let rule = paintCache.get(color)
  if (rule === undefined) {
    rule = createRule(0x50000000 + (color >>> 8), [{ slot: 'backgroundColor', value: color }])
    paintCache.set(color, rule)
  }
  return rule
}
