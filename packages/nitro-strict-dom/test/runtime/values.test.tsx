import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Activity, useState } from 'react'
import { COLOR_CURRENT, UnitTag } from '../../src/shared/format'
import { Button, Div, Hr, layoutValue, mount, mountSized, nativeCalls, type FakeViewType, resetLayoutValues, resetNativeCalls, rt, settle, cleanup } from './harness'
import * as rules from './rules'


afterEach(cleanup)

beforeEach(() => {
  resetNativeCalls()
  resetLayoutValues()
  rt.resetStats()
  rt.setViewportSize(0, 0)
  rt.setFontScale(1)
})

function first(app: ReturnType<typeof mount>): FakeViewType {
  const view = app.root.children[0]
  if (view === undefined) throw new Error('no view')
  return view
}
function nth(view: FakeViewType, ...path: number[]): FakeViewType {
  let current = view
  for (const index of path) {
    const next = current.children[index]
    if (next === undefined) throw new Error('no child')
    current = next
  }
  return current
}

// the layout engine's edges
const LEFT = 0
const RIGHT = 1
const TOP = 2
const BOTTOM = 3

test('flex container and item slots reach their layout functions with the engine enums', () => {
  const app = mount()
  app.render(
    <Div
      style={rules.rule([
        { slot: 'flexDirection', value: 1 },
        { slot: 'flexWrap', value: 2 },
        { slot: 'justifyContent', value: 3 },
        { slot: 'alignItems', value: 4 },
        { slot: 'alignSelf', value: 2 },
        { slot: 'flexGrow', value: 2 },
        { slot: 'flexShrink', value: 1 },
        { slot: 'flexBasis', value: 30 },
        { slot: 'rowGap', value: 5 },
        { slot: 'columnGap', value: 50, unit: UnitTag.Percent },
        { slot: 'aspectRatio', value: 1.5 },
        { slot: 'position', value: 0 },
      ])}
    />,
  )
  const view = first(app)
  expect(layoutValue(view, 'NLSetFlexDirection')).toEqual([1])
  expect(layoutValue(view, 'NLSetFlexWrap')).toEqual([2])
  expect(layoutValue(view, 'NLSetJustifyContent')).toEqual([3])
  expect(layoutValue(view, 'NLSetAlignItems')).toEqual([4])
  expect(layoutValue(view, 'NLSetAlignSelf')).toEqual([2])
  expect(layoutValue(view, 'NLSetFlexGrow')).toEqual([2])
  expect(layoutValue(view, 'NLSetFlexShrink')).toEqual([1])
  expect(layoutValue(view, 'NLSetFlexBasis')).toEqual([30])
  expect(layoutValue(view, 'NLSetRowGap')).toEqual([5, 0])
  expect(layoutValue(view, 'NLSetColumnGap')).toEqual([50, 1])
  expect(layoutValue(view, 'NLSetAspectRatio')).toEqual([1.5])
  expect(layoutValue(view, 'NLSetPositionType')).toEqual([0])
})

test('margin, padding and inset, physical and from shorthands, per edge', () => {
  const app = mount()
  app.render(
    <Div
      style={rules.rule([
        { slot: 'marginTop', value: 1, shorthand: 'margin' },
        { slot: 'marginRight', value: 1, shorthand: 'margin' },
        { slot: 'marginBottom', value: 1, shorthand: 'margin' },
        { slot: 'marginLeft', value: 1, shorthand: 'margin' },
        { slot: 'marginTop', value: 9 },
        { slot: 'paddingLeft', value: 3 },
        { slot: 'top', value: 10, unit: UnitTag.Percent },
        { slot: 'left', value: 0, unit: UnitTag.Auto },
      ])}
    />,
  )
  const view = first(app)
  // The longhand beats the shorthand of the same edge, whatever the order in the rule.
  expect(layoutValue(view, 'NLSetMargin', TOP)).toEqual([9, 0])
  expect(layoutValue(view, 'NLSetMargin', LEFT)).toEqual([1, 0])
  expect(layoutValue(view, 'NLSetMargin', BOTTOM)).toEqual([1, 0])
  expect(layoutValue(view, 'NLSetPadding', LEFT)).toEqual([3, 0])
  expect(layoutValue(view, 'NLSetInset', TOP)).toEqual([10, 1])
  // `auto` is NaN in points.
  const left = layoutValue(view, 'NLSetInset', LEFT)
  expect(left?.[0]).toBeNaN()
  // Each slot is written once.
  expect(nativeCalls.get('layout.NLSetMargin')).toBe(4)
})

test('logical slots follow the direction of the element: left-to-right and right-to-left', () => {
  const start = rules.rule([{ slot: 'marginInlineStart', value: 7, shorthand: 'marginInline' }])
  const rtl = rules.rule([{ slot: 'direction', value: 1 }])
  const app = mount()
  app.render(
    <Div>
      <Div style={start} />
      <Div style={rtl}>
        <Div style={start} />
      </Div>
    </Div>,
  )
  const outer = first(app)
  expect(layoutValue(nth(outer, 0), 'NLSetMargin', LEFT)).toEqual([7, 0])
  expect(layoutValue(nth(outer, 0), 'NLSetMargin', RIGHT)).toBeUndefined()
  expect(layoutValue(nth(outer, 1, 0), 'NLSetMargin', RIGHT)).toEqual([7, 0])
  expect(layoutValue(nth(outer, 1, 0), 'NLSetMargin', LEFT)).toBeUndefined()
})

test('changing the direction of an ancestor writes the descendants again, without rendering them', () => {
  const start = rules.rule([{ slot: 'marginInlineStart', value: 7, shorthand: 'marginInline' }])
  const rtl = rules.rule([{ slot: 'direction', value: 1 }])
  const app = mount()
  let renders = 0
  function Child() {
    renders++
    return <Div style={start} />
  }
  const child = <Child />
  let setDirection: (value: boolean) => void = () => {}
  function Parent() {
    const [on, set] = useState(false)
    setDirection = set
    return <Div style={on ? rtl : null}>{child}</Div>
  }
  app.render(<Parent />)
  expect(layoutValue(nth(first(app), 0), 'NLSetMargin', LEFT)).toEqual([7, 0])
  renders = 0
  app.renderer.flushSync(() => setDirection(true))
  expect(renders).toBe(0)
  expect(layoutValue(nth(first(app), 0), 'NLSetMargin', RIGHT)).toEqual([7, 0])
  // The left margin goes back to its initial value.
  expect(layoutValue(nth(first(app), 0), 'NLSetMargin', LEFT)).toEqual([0, 0])
})

test('border width is layout edges and a uniform view border, and the colour defaults to the element colour', () => {
  const color = rules.rule([{ slot: 'color', value: 0x336699ff }])
  const app = mount()
  app.render(
    <Div style={color}>
      <Div style={rules.rule([{ slot: 'borderTopWidth', value: 2, shorthand: 'borderWidth' }, { slot: 'borderRightWidth', value: 2, shorthand: 'borderWidth' }, { slot: 'borderBottomWidth', value: 2, shorthand: 'borderWidth' }, { slot: 'borderLeftWidth', value: 2, shorthand: 'borderWidth' }])} />
    </Div>,
  )
  const view = nth(first(app), 0)
  expect(layoutValue(view, 'NLSetBorder', TOP)).toEqual([2])
  expect(layoutValue(view, 'NLSetBorder', LEFT)).toEqual([2])
  expect(view.borderWidth).toBe(2)
  // `border-color: currentcolor`
  expect(view.borderColor).toBe(0x336699ff)
})

test('the colour of a border follows the colour of the element when it changes, with no render of the element', () => {
  const dark = rules.rule([{ slot: 'color', value: 0x111111ff }])
  const light = rules.rule([{ slot: 'color', value: 0xeeeeeeff }])
  const border = rules.rule([{ slot: 'borderTopWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderRightWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderBottomWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderLeftWidth', value: 1, shorthand: 'borderWidth' }])
  const app = mount()
  const child = <Div style={border} />
  let setStyle: (value: boolean) => void = () => {}
  function Parent() {
    const [on, set] = useState(false)
    setStyle = set
    return <Div style={on ? light : dark}>{child}</Div>
  }
  app.render(<Parent />)
  const view = nth(first(app), 0)
  expect(view.borderColor).toBe(0x111111ff)
  app.renderer.flushSync(() => setStyle(true))
  expect(view.borderColor).toBe(0xeeeeeeff)
})

test('an explicit border colour beats the element colour, and `currentcolor` is the sentinel before int conversion', () => {
  const explicit = rules.rule([{ slot: 'borderTopWidth', value: 1 }, { slot: 'borderRightWidth', value: 1 }, { slot: 'borderBottomWidth', value: 1 }, { slot: 'borderLeftWidth', value: 1 }, { slot: 'borderTopColor', value: 0xff0000ff }, { slot: 'borderRightColor', value: 0xff0000ff }, { slot: 'borderBottomColor', value: 0xff0000ff }, { slot: 'borderLeftColor', value: 0xff0000ff }])
  const current = rules.rule([{ slot: 'backgroundColor', value: COLOR_CURRENT }])
  const color = rules.rule([{ slot: 'color', value: 0x00ff00ff }])
  const app = mount()
  app.render(
    <Div style={color}>
      <Div style={explicit} />
      <Div style={current} />
    </Div>,
  )
  const outer = first(app)
  expect(nth(outer, 0).borderColor).toBe(0xff0000ff)
  // -1 is also opaque white as a signed 32-bit number: it must not reach native as a colour.
  expect(nth(outer, 1).backgroundColor).toBe(0x00ff00ff)
  expect(nth(outer, 1).backgroundColor).not.toBe(COLOR_CURRENT)
})

test('radius is a uniform view radius, and opacity and background are direct', () => {
  const app = mount()
  app.render(
    <Div
      style={rules.rule([
        { slot: 'borderTopLeftRadius', value: 8, shorthand: 'borderRadius' },
        { slot: 'borderTopRightRadius', value: 8, shorthand: 'borderRadius' },
        { slot: 'borderBottomRightRadius', value: 8, shorthand: 'borderRadius' },
        { slot: 'borderBottomLeftRadius', value: 8, shorthand: 'borderRadius' },
        { slot: 'opacity', value: 0.5 },
        { slot: 'backgroundColor', value: 0x01020304 },
      ])}
    />,
  )
  const view = first(app)
  expect(view.cornerRadius).toBe(8)
  expect(view.opacity).toBe(0.5)
  expect(view.backgroundColor).toBe(0x01020304)
  // The radius is a paint write, and so is followed by afterUpdate.
  expect(nativeCalls.get('view.afterUpdate')).toBe(1)
})

test('overflow hidden clips the view and the layout node', () => {
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'overflowX', value: 1, shorthand: 'overflow' }, { slot: 'overflowY', value: 1, shorthand: 'overflow' }])} />)
  const view = first(app)
  expect(view.clipsToBounds).toBe(true)
  expect(layoutValue(view, 'NLSetOverflow')).toEqual([1])
})

test('overflow scroll and auto are the engine scroll mode, as NitroUI maps them, and clip; visible does neither', () => {
  const app = mount()
  app.render(
    <Div>
      <Div style={rules.rule([{ slot: 'overflowX', value: 2, shorthand: 'overflow' }, { slot: 'overflowY', value: 2, shorthand: 'overflow' }])} />
      <Div style={rules.rule([{ slot: 'overflowY', value: 4 }])} />
      <Div style={rules.rule([{ slot: 'overflowX', value: 0, shorthand: 'overflow' }, { slot: 'overflowY', value: 0, shorthand: 'overflow' }])} />
    </Div>,
  )
  const outer = first(app)
  expect(layoutValue(nth(outer, 0), 'NLSetOverflow')).toEqual([2])
  expect(nth(outer, 0).clipsToBounds).toBe(true)
  expect(layoutValue(nth(outer, 1), 'NLSetOverflow')).toEqual([2])
  expect(layoutValue(nth(outer, 2), 'NLSetOverflow')).toEqual([0])
  expect(nth(outer, 2).clipsToBounds).toBe(false)
})

test('rem, em and viewport units are resolved to points, and again when what they depend on changes', async () => {
  const em = rules.rule([{ slot: 'width', value: 2, unit: UnitTag.Em }])
  const rem = rules.rule([{ slot: 'height', value: 2, unit: UnitTag.Rem }])
  const vw = rules.rule([{ slot: 'minWidth', value: 10, unit: UnitTag.Vw }])
  const vh = rules.rule([{ slot: 'minHeight', value: 10, unit: UnitTag.Vh }])
  const big = rules.rule([{ slot: 'fontSize', value: 20 }])
  const app = mountSized(400, 800)
  app.render(
    <Div style={big}>
      <Div style={[em, rem, vw, vh]} />
    </Div>,
  )
  const view = nth(first(app), 0)
  expect(layoutValue(view, 'NLSetWidth')).toEqual([40, 0])
  expect(layoutValue(view, 'NLSetHeight')).toEqual([32, 0])
  expect(layoutValue(view, 'NLSetMinWidth')).toEqual([40, 0])
  expect(layoutValue(view, 'NLSetMinHeight')).toEqual([80, 0])
  // The element is live and registered for the environment: a resize writes the viewport units, only.
  resetNativeCalls()
  app.root.frame = { x: 0, y: 0, width: 500, height: 600 }
  app.renderer.requestLayout()
  await settle(5)
  expect(layoutValue(view, 'NLSetMinWidth')).toEqual([50, 0])
  expect(layoutValue(view, 'NLSetMinHeight')).toEqual([60, 0])
  expect(nativeCalls.get('layout.NLSetWidth') ?? 0).toBe(0)
  expect(nativeCalls.get('layout.NLSetMinWidth')).toBe(1)
  // A font scale change writes the rem.
  rt.setFontScale(2)
  await settle(5)
  expect(layoutValue(view, 'NLSetHeight')).toEqual([64, 0])
})

test('em follows an inherited font size that changes above, with no render of the element', () => {
  const em = rules.rule([{ slot: 'width', value: 2, unit: UnitTag.Em }])
  const small = rules.rule([{ slot: 'fontSize', value: 10 }])
  const large = rules.rule([{ slot: 'fontSize', value: 30 }])
  const app = mount()
  let renders = 0
  function Leaf() {
    renders++
    return <Div style={em} />
  }
  const leaf = <Leaf />
  const middle = <Div>{leaf}</Div>
  let set: (value: boolean) => void = () => {}
  function Parent() {
    const [on, setOn] = useState(false)
    set = setOn
    return <Div style={on ? large : small}>{middle}</Div>
  }
  app.render(<Parent />)
  const view = nth(first(app), 0, 0)
  expect(layoutValue(view, 'NLSetWidth')).toEqual([20, 0])
  renders = 0
  app.renderer.flushSync(() => set(true))
  expect(renders).toBe(0)
  expect(layoutValue(view, 'NLSetWidth')).toEqual([60, 0])
})

test('an em in font size is relative to the parent, and other ems to the element', () => {
  const both = rules.rule([
    { slot: 'fontSize', value: 2, unit: UnitTag.Em },
    { slot: 'width', value: 1, unit: UnitTag.Em },
  ])
  const base = rules.rule([{ slot: 'fontSize', value: 10 }])
  const app = mount()
  app.render(
    <Div style={base}>
      <Div style={both} />
    </Div>,
  )
  // font size 20, and 1em of 20
  expect(layoutValue(nth(first(app), 0), 'NLSetWidth')).toEqual([20, 0])
})

test('button and hr start with the rule of their tag', () => {
  const app = mount()
  app.render(
    <Div>
      <Button />
      <Hr />
      <Button style={rules.rule([{ slot: 'borderTopWidth', value: 3 }])} />
    </Div>,
  )
  const outer = first(app)
  expect(nth(outer, 0).borderWidth).toBe(1)
  expect(layoutValue(nth(outer, 0), 'NLSetBorder', LEFT)).toEqual([1])
  expect(nth(outer, 0).borderColor).toBe(0x000000ff)
  expect(layoutValue(nth(outer, 1), 'NLSetHeight')).toEqual([1, 0])
  expect(nth(outer, 1).backgroundColor).toBe(0x000000ff)
  // The author's style comes after the tag's.
  expect(layoutValue(nth(outer, 2), 'NLSetBorder', TOP)).toEqual([3])
  expect(layoutValue(nth(outer, 2), 'NLSetBorder', LEFT)).toEqual([1])
})

test('a slot that is no longer declared goes back to its initial value', () => {
  const app = mount()
  let set: (value: boolean) => void = () => {}
  function Box() {
    const [on, setOn] = useState(true)
    set = setOn
    return <Div style={on ? rules.card : rules.row} />
  }
  app.render(<Box />)
  const view = first(app)
  expect(view.backgroundColor).toBe(0xff0000ff)
  app.renderer.flushSync(() => set(false))
  expect(view.backgroundColor).toBeUndefined()
  const width = layoutValue(view, 'NLSetWidth')
  expect(width?.[0]).toBeNaN()
  expect(layoutValue(view, 'NLSetFlexDirection')).toEqual([1])
})

test('display none hides the view and its layout node, with two reasons that nest with Activity', async () => {
  const none = rules.rule([{ slot: 'display', value: 1 }])
  const app = mount()
  const tree = (mode: 'visible' | 'hidden', style: unknown) => (
    <Activity mode={mode}>
      <Div style={style} />
    </Activity>
  )
  app.render(tree('visible', none))
  const view = first(app)
  expect(view.hidden).toBe(true)
  expect(layoutValue(view, 'NLSetHidden')).toEqual([true])
  app.render(tree('visible', null))
  expect(view.hidden).toBe(false)
  expect(layoutValue(view, 'NLSetHidden')).toEqual([false])
  // Hidden by React, then display none on top, then revealed: still hidden.
  app.render(tree('hidden', null))
  await settle(50)
  expect(view.hidden).toBe(true)
  app.render(tree('hidden', none))
  await settle(50)
  app.render(tree('visible', none))
  expect(view.hidden).toBe(true)
  app.render(tree('visible', null))
  expect(view.hidden).toBe(false)
})

test('afterUpdate is called for paint writes and not for layout writes', () => {
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'width', value: 3 }, { slot: 'flexGrow', value: 1 }])} />)
  expect(nativeCalls.get('view.afterUpdate') ?? 0).toBe(0)
  resetNativeCalls()
  app.render(<Div style={rules.rule([{ slot: 'opacity', value: 0.3 }])} />)
  expect(nativeCalls.get('view.afterUpdate')).toBe(1)
})

test('elements that depend on the element only through its colour share one resolved style per colour', () => {
  const border = rules.rule([{ slot: 'borderTopWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderRightWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderBottomWidth', value: 1, shorthand: 'borderWidth' }, { slot: 'borderLeftWidth', value: 1, shorthand: 'borderWidth' }])
  const red = rules.rule([{ slot: 'color', value: 0xff0000ff }])
  const app = mount()
  const seen: InstanceType<typeof rt.DomElement>[] = []
  const keep = (value: unknown) => {
    if (value instanceof rt.DomElement) seen.push(value)
  }
  app.render(
    <Div>
      <Div ref={keep} style={border} />
      <Div ref={keep} style={border} />
      <Div style={red}>
        <Div ref={keep} style={border} />
      </Div>
    </Div>,
  )
  const [first, second, third] = seen
  expect(first?.resolved).toBe(second?.resolved)
  expect(first?.resolved).not.toBe(third?.resolved)
  expect(first?.resolved?.shared).toBe(true)
})
