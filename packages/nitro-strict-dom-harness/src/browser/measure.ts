import { wrapperId, type Frames } from '../fixture'

/** Frames of every `data-testid` element under `container`, relative to the wrapper's top left corner, in CSS px. */
export function measure(container: Element): Frames {
  const wrapper = container.querySelector(`[data-testid="${wrapperId}"]`)!.getBoundingClientRect()
  const frames: Frames = {}
  for (const element of container.querySelectorAll('[data-testid]')) {
    const rect = element.getBoundingClientRect()
    frames[element.getAttribute('data-testid')!] = { x: rect.left - wrapper.left, y: rect.top - wrapper.top, width: rect.width, height: rect.height }
  }
  return frames
}
