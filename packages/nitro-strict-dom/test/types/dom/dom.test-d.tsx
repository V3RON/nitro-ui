/**
 * Spec 17, acceptance 7: a ref to a tier 1 element type-checks against both `StrictElement` and
 * the DOM element type. Checked with `lib.dom` (`tsconfig.dom.json`), so a DOM element is
 * structurally a `StrictElement` and the same ref can go to `html.*` and to a DOM API.
 */
import { useRef } from 'react'
import { html } from 'nitro-strict-dom'
import type { StrictElement, StrictImageElement, StrictInputElement, StrictTextAreaElement } from 'nitro-strict-dom'

export function Refs() {
  const div = useRef<HTMLDivElement>(null)
  const span = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const anchor = useRef<HTMLAnchorElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const label = useRef<HTMLLabelElement>(null)
  const generic = useRef<HTMLElement>(null)
  return (
    <>
      <html.div ref={div} />
      <html.section ref={generic} />
      <html.span ref={span} />
      <html.button ref={button} />
      <html.a ref={anchor} />
      <html.input ref={input} />
      <html.textarea ref={area} />
      <html.img ref={image} />
      <html.ul ref={list} />
      <html.h1 ref={heading} />
      <html.form ref={form} />
      <html.label ref={label} />
    </>
  )
}

// A DOM element is a StrictElement, and the strict element types are what a ref holds
export function structural(
  div: HTMLDivElement,
  input: HTMLInputElement,
  area: HTMLTextAreaElement,
  image: HTMLImageElement,
): [StrictElement, StrictInputElement, StrictTextAreaElement, StrictImageElement] {
  return [div, input, area, image]
}

// The tree accessors return what the DOM returns
export function tree(element: StrictElement): number {
  return element.children.length + (element.firstElementChild?.childElementCount ?? 0) + element.getClientRects().length
}
