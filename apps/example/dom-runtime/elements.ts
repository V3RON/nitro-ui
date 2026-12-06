import type { ReactNode } from 'react'
import { DomElement } from 'nitro-strict-dom/runtime'
import { html } from 'nitro-strict-dom'
import { expect } from 'nitro-ui-harness'

// The compiler (milestone 03) types `style` as `Styles`; rules written by hand are the compiled
// objects themselves, and a host element's ref is its element record, so the tests use loose types.
export type ElementProps = { style?: unknown; children?: ReactNode; ref?: unknown }
type ElementComponent = (props: ElementProps) => ReactNode

export const Div = html.div as unknown as ElementComponent
export const Button = html.button as unknown as ElementComponent
export const Hr = html.hr as unknown as ElementComponent

/** A ref callback that keeps the last non-null value: unmounting calls it with null. */
export function capture() {
  const box: { current: unknown; set: (value: unknown) => void } = {
    current: null,
    set: (value) => {
      if (value !== null) box.current = value
    },
  }
  return box
}

export function record(box: { current: unknown }): DomElement {
  const value = box.current
  if (value instanceof DomElement) return value
  throw new Error('Expected the ref to hold an element record')
}

/** Android snaps frames to whole pixels, so a length in points can come back up to half a point off. */
export const near = (points: number) => expect.closeTo(points, 0)

