import * as stylex from '@stylexjs/stylex'
import { createElement, type ComponentType } from 'react'
import { RESET_CLASSES } from '../shared/defaults'
import { ELEMENT_TABLE, type ElementTag } from '../shared/elements'
import type { Html } from '../types/html'
import { createPropValidator } from './dev'

type Handler = ((event: never) => void) | undefined
type HostProps = Record<string, unknown>

/** `a` then `b`, either may be missing. */
function both(a: Handler, b: Handler): Handler {
  if (a === undefined) return b
  if (b === undefined) return a
  return (event) => {
    a(event)
    b(event)
  }
}

/** Only for events that are at the element itself: React's `onFocus` and `onBlur` also bubble, the DOM's `focus` and `blur` do not. */
function atTarget(handler: Handler): Handler {
  if (handler === undefined) return undefined
  return (event) => {
    const { target, currentTarget } = event as unknown as { target: unknown; currentTarget: unknown }
    if (target === currentTarget) handler(event)
  }
}

/**
 * One `html.<tag>` element of the web target (spec 06, "Elements"): a function component that
 * renders the DOM element, the reset class of its kind and the classes of its `style`.
 *
 * No hooks, no context and no client-only code, so it renders on the server and in server
 * components. Props go to the DOM element unchanged except for these, which are the RSD web
 * mapping and the contract's:
 *
 * - `for` is `htmlFor`; `role="none"` is `presentation` (wider browser support).
 * - `button` is `type="button"` unless the author says otherwise; `input` and `textarea` are `dir="auto"`.
 * - `nativeProps` is dropped (native only).
 * - `onFocusIn` and `onFocusOut` are React's `onFocus` and `onBlur` (React's focus events are the
 *   bubbling `focusin` and `focusout`); `onFocus` and `onBlur` fire only for the element itself,
 *   as the DOM's `focus` and `blur` do (spec 10, which says these two do not bubble), and run
 *   before `onFocusIn` and `onFocusOut` of the same element.
 * - `ref` is the DOM element.
 */
function createElementComponent(tag: ElementTag, resetClass: string): ComponentType<HostProps> {
  const validate = process.env.NODE_ENV !== 'production' ? createPropValidator(tag) : undefined
  const isButton = tag === 'button'
  const isField = tag === 'input' || tag === 'textarea'

  function Element(props: HostProps) {
    validate?.(props)
    const {
      style,
      nativeProps: _nativeProps,
      for: htmlFor,
      role,
      onFocus,
      onBlur,
      onFocusIn,
      onFocusOut,
      onFocusInCapture,
      onFocusOutCapture,
      onFocusCapture,
      onBlurCapture,
      ...host
    } = props
    const compiled = stylex.props(style as never)
    host.className = compiled.className === undefined || compiled.className === '' ? resetClass : `${resetClass} ${compiled.className}`
    if (compiled.style !== undefined) host.style = compiled.style
    if (htmlFor !== undefined) host.htmlFor = htmlFor
    if (role !== undefined) host.role = role === 'none' ? 'presentation' : role
    if (isButton && host.type === undefined) host.type = 'button'
    if (isField && host.dir === undefined) host.dir = 'auto'
    // The DOM's order on the focused element: `focus` before `focusin`, `blur` before `focusout`.
    const focus = both(atTarget(onFocus as Handler), onFocusIn as Handler)
    if (focus !== undefined) host.onFocus = focus
    const blur = both(atTarget(onBlur as Handler), onFocusOut as Handler)
    if (blur !== undefined) host.onBlur = blur
    const focusCapture = both(onFocusCapture as Handler, onFocusInCapture as Handler)
    if (focusCapture !== undefined) host.onFocusCapture = focusCapture
    const blurCapture = both(onBlurCapture as Handler, onFocusOutCapture as Handler)
    if (blurCapture !== undefined) host.onBlurCapture = blurCapture
    return createElement(tag, host)
  }
  Element.displayName = `html.${tag}`
  return Element
}

const elements: Record<string, ComponentType<HostProps>> = {}
for (const entry of ELEMENT_TABLE) elements[entry.tag] = createElementComponent(entry.tag, RESET_CLASSES[entry.kind])

/** `html.div`, `html.span`, and the rest of tier 1 (spec 05). */
export const html = elements as unknown as Html
