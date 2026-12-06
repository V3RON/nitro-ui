// Smoke test of nitro-strict-dom: the package resolves under the `nitro-ui` condition (NitroUI's
// bundler), its native entry exports the public API, and what is not implemented yet says which
// milestone implements it. Box elements are host type strings since milestone 04.
import { describe, expect, it } from 'nitro-ui-harness'
import { css, html } from 'nitro-strict-dom'
import { SLOT_TABLE, slotId } from 'nitro-strict-dom/shared'

describe('nitro-strict-dom contract', () => {
  it('exports html and css from the native entry', () => {
    // A box element is a host type string, as NitroUI's `View` is: no component sits above it.
    expect(typeof html.div).toBe('string')
    expect(typeof html.button).toBe('string')
    // Text elements, images and fields are stubs until their milestones land.
    expect(typeof html.p).toBe('function')
    expect(typeof html.input).toBe('function')
    expect(typeof css.create).toBe('function')
    expect(typeof css.defineVars).toBe('function')
    expect(typeof css.keyframes).toBe('function')
  })

  it('names the milestone that is missing when a stub is called', () => {
    expect(() => html.p({})).toThrow('html.p is not implemented yet in nitro-strict-dom (milestone 09')
  })

  it('runs the shared contract module on the device', () => {
    expect(slotId('display')).toBe(0)
    expect(SLOT_TABLE.length).toBeGreaterThan(100)
  })
})
