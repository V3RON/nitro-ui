// Milestone 01 smoke test of nitro-strict-dom: the package resolves under the `nitro-ui` condition
// (NitroUI's bundler), its native entry exports the public API, and the stubs say what is missing.
import { describe, expect, it } from 'nitro-ui-harness'
import { css, html } from 'nitro-strict-dom'
import { SLOT_TABLE, slotId } from 'nitro-strict-dom/shared'

describe('nitro-strict-dom contract', () => {
  it('exports html and css from the native entry', () => {
    expect(typeof html.div).toBe('function')
    expect(typeof html.input).toBe('function')
    expect(typeof css.create).toBe('function')
    expect(typeof css.defineVars).toBe('function')
    expect(typeof css.keyframes).toBe('function')
  })

  it('names the milestone that is missing when a stub is called', () => {
    expect(() => css.create({})).toThrow('css.create is not implemented yet in nitro-strict-dom (milestone 03)')
    expect(() => html.div({})).toThrow('html.div is not implemented yet in nitro-strict-dom (milestone 04)')
  })

  it('runs the shared contract module on the device', () => {
    expect(slotId('display')).toBe(0)
    expect(SLOT_TABLE.length).toBeGreaterThan(100)
  })
})
