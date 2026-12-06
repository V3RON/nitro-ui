import { describe, expect, test } from 'bun:test'
import { fixture, n } from '../src/builders'
import { judge, type ReferenceFixture } from '../src/compare'
import { emptyExpectations, verdictOf, type Expectations, type FixtureRow } from '../src/expectations'
import type { Frames, Platform } from '../src/fixture'
import { findingOf } from '../src/host/findings'
import { pinExclusions, seedExpectations } from '../src/host/seed'

const a = fixture('finding-4', 'padding-one-item', n('root'))
const b = fixture('wrap', 'basic', n('root'))
const frame = (width: number): Frames => ({ root: { x: 0, y: 0, width: width, height: 10 } })
const reference: ReferenceFixture = { chromium: frame(100), webkit: frame(100), browserMaxDelta: 0 }

function row(item: typeof a, platform: Platform, width: number | 'excluded', expectations: Expectations): FixtureRow {
  const result = width === 'excluded' ? judge(item.name, { ...reference, webkit: frame(200) }, frame(100), 1) : judge(item.name, reference, frame(width), 1)
  const judged = verdictOf(expectations.renderers.r?.known ?? {}, platform, result, 1)
  return { fixture: item, platform: platform, renderer: 'r', result: result, verdict: judged.verdict, reasons: judged.reasons, tolerance: 1 }
}

describe('seedExpectations', () => {
  const empty = emptyExpectations()

  test('seeds every difference with the finding the rules assign and the nodes and amounts that differ', () => {
    const seeded = seedExpectations([row(a, 'ios', 60, empty), row(a, 'android', 60, empty), row(b, 'ios', 130, empty), row(b, 'android', 100, empty)], 'r', empty, 'seed').renderers.r!.known
    expect(seeded[a.name]).toEqual({ finding: 4, cause: 'shrink weighted by the border-box base size', diffs: { ios: { root: { x: 0, y: 0, width: -40, height: 0 } }, android: { root: { x: 0, y: 0, width: -40, height: 0 } } } })
    expect(seeded[b.name]).toEqual({ finding: null, cause: 'unclassified', diffs: { ios: { root: { x: 0, y: 0, width: 30, height: 0 } } } })
  })

  test('update re-records a changed difference and removes a platform that was fixed', () => {
    const old = seedExpectations([row(a, 'ios', 60, empty), row(a, 'android', 60, empty)], 'r', empty, 'seed')
    const updated = seedExpectations([row(a, 'ios', 100, old), row(a, 'android', 70, old), row(b, 'ios', 130, old)], 'r', old, 'update').renderers.r!.known
    expect(Object.keys(updated[a.name]!.diffs)).toEqual(['android'])
    expect(updated[a.name]!.diffs.android!.root!.width).toBe(-30)
    expect(updated[b.name]!.diffs.ios!.root!.width).toBe(30)
  })

  test('an excluded fixture is neither accepted nor removed', () => {
    const old = seedExpectations([row(a, 'ios', 60, empty)], 'r', empty, 'seed')
    const updated = seedExpectations([row(a, 'ios', 'excluded', old)], 'r', old, 'update').renderers.r!.known
    expect(updated[a.name]!.diffs.ios!.root!.width).toBe(-40)
  })

  test('renderers are recorded apart: seeding one leaves the other alone', () => {
    const view = seedExpectations([row(a, 'ios', 60, empty)], 'view', empty, 'seed')
    const both = seedExpectations([row(b, 'ios', 130, view)], 'html', view, 'seed')
    expect(Object.keys(both.renderers).sort()).toEqual(['html', 'view'])
    expect(Object.keys(both.renderers.view!.known)).toEqual([a.name])
  })

  test('exclusions are pinned per pixel ratio', () => {
    const pinned = pinExclusions(emptyExpectations(), { '3': ['z', 'y'], '2.625': ['y'] })
    expect(pinned.excluded).toEqual({ '3': ['y', 'z'], '2.625': ['y'] })
  })
})

describe('findingOf', () => {
  test('assigns the findings of spec 07 by group and name', () => {
    const named = (group: string, name: string) => findingOf(fixture(group, name, n('root'))).finding
    expect(named('finding-3', 'space-between-no-gap')).toBe(3)
    expect(named('v2-minmax', 'min-greater-than-max-grow')).toBe(17)
    expect(named('v2-absolute', 'auto-margins-horizontal-only')).toBe(18)
    expect(named('v2-absolute', 'static-position-padded-border-flex-start')).toBe(19)
    expect(named('f20-column', 'anything')).toBe(20)
    expect(named('align', 'center')).toBe(null)
  })
})
