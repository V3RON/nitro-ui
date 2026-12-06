import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defaultRendererName, isRendererName, rendererNames, supportRendererName } from '../src/device/names'
import { frameAlignedShare, frameAlignmentWarning, frameMs } from '../src/timing'
import { styleModuleSource } from '../src/host/styles'
import { allFixtures } from '../src/fixtures'

const source = (path: string) => readFileSync(resolve(import.meta.dir, '..', path), 'utf8')

describe('renderers', () => {
  test('the default and the support renderer are registered names', () => {
    expect(isRendererName(defaultRendererName)).toBe(true)
    expect(isRendererName(supportRendererName)).toBe(true)
    expect(isRendererName('bogus')).toBe(false)
    expect(rendererNames).toContain('html-div')
  })

  test('current.ts takes its default from names.ts and does not replace the baseline: every renderer stays registered', () => {
    const current = source('src/device/current.ts')
    expect(current).toContain("import { defaultRendererName } from './names'")
    expect(current).toContain('renderers[defaultRendererName]')
    const registry = source('src/device/renderers/index.tsx')
    expect(registry).toContain('[viewRenderer.name]: viewRenderer')
  })

  test('the parity test files register every renderer, not one', () => {
    for (const set of ['core', 'followup', 'finding20', 'engine']) {
      const file = readFileSync(resolve(import.meta.dir, `../../../apps/example/__tests__/dom.parity.${set}.harness.tsx`), 'utf8')
      expect(file).toContain('Object.values(renderers)')
      expect(file).not.toContain('deviceRenderer')
    }
  })

  test('the view renderer is named as names.ts says', () => {
    expect(source('src/device/renderers/view.tsx')).toContain("makeViewRenderer('nitro-view')")
    expect(source('src/device/renderers/index.tsx')).toContain("makeViewRenderer('nitro-view-web', { webSizing: true })")
    expect(source('src/device/renderers/index.tsx')).toContain("makeViewRenderer('nitro-view-scaled', { displayScale: true })")
    for (const name of ['nitro-view', 'nitro-view-web', 'nitro-view-scaled'] as const) expect(rendererNames).toContain(name)
  })
})

describe('the frame adapter', () => {
  test('returns a plain object of numbers, and a bad value becomes NaN, which the host rejects', () => {
    const device = source('src/device/index.tsx')
    expect(device).toContain('plainFrame(source.getFrameInWindow())')
    const frame = source('src/device/frame.ts')
    expect(frame).toContain("typeof record[key] === 'number'")
  })
})

describe('timing: frame alignment', () => {
  test('samples bound to the refresh are flagged, spread samples are not', () => {
    const bound = [33.5, 33.9, 34.2, 49.9, 50.1, 33.3, 33.6, 33.4, 34.0, 50.3, 33.5, 66.9]
    expect(frameAlignedShare(bound)).toBeGreaterThanOrEqual(0.5)
    expect(frameAlignmentWarning('side', frameAlignedShare(bound))).toContain('bound to the display refresh')
    const spread = [21, 23.4, 26, 28.1, 29.9, 31, 36.2, 38.7, 41.3, 43.8, 45.9, 47.5]
    expect(frameAlignedShare(spread)).toBeLessThan(0.5)
    expect(frameAlignmentWarning('side', frameAlignedShare(spread))).toBeUndefined()
  })

  test('half is the threshold, a multiple means within 1 ms of k frames', () => {
    expect(frameAlignmentWarning('s', 0.5)).toBeString()
    expect(frameAlignmentWarning('s', 0.49)).toBeUndefined()
    expect(frameAlignedShare([frameMs * 2 + 0.99, frameMs * 2 + 1.01])).toBe(0.5)
    expect(frameAlignedShare([0.4])).toBe(0)
  })
})

describe('prepared static style modules', () => {
  test('one css.create module per fixture, keyed by node id, wrapper included', () => {
    const item = allFixtures.find((candidate) => candidate.name === 'defaults/child-of-row')!
    const text = styleModuleSource(item)
    expect(text).toContain("import { css } from 'nitro-strict-dom'")
    expect(text).toContain('css.create({')
    expect(text).toContain('"$wrapper": {"width":390,"height":844}')
  })
})
