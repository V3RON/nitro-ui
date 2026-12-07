import { afterEach, beforeEach, expect, test } from 'bun:test'
import { useState } from 'react'
import { COLOR_CURRENT, UnitTag, VarKind } from '../../src/shared/format'
import { Div, View, layoutValue, mount, mountSized, nativeCalls, resetNativeCalls, rt, settle, styleWriteCalls, cleanup } from './harness'
import * as rules from './rules'

// Variables and themes resolved per element scope (spec 01, "Variables and themes"), inherited
// values, and the environment (media queries, viewport) that flips them without a commit.

afterEach(cleanup)

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
  rt.setViewportSize(0, 0)
  rt.setColorScheme(0)
})

function viewAt(app: ReturnType<typeof mount>, ...path: number[]) {
  let current = app.root
  for (const index of path) {
    const next = current.children[index]
    if (next === undefined) throw new Error('no view')
    current = next
  }
  return current
}

const background = rules.colorVar(1, 0x111111ff)
const text = rules.colorVar(2, 0x222222ff, [{ media: rules.dark, value: 0xeeeeeeff }])
const paint = rules.rule([{ slot: 'backgroundColor', value: rules.ref(background) }])
const paintText = rules.rule([{ slot: 'backgroundColor', value: rules.ref(text) }])
const red = rules.theme(10, [{ variable: background, value: 0xff0000ff }])
const green = rules.theme(11, [{ variable: background, value: 0x00ff00ff }])
const nothing = rules.theme(12, [{ variable: text, value: 0x123456ff }])

test('a variable with no theme above reads its definition, and with a theme the override of the nearest scope', () => {
  const app = mount()
  app.render(
    <Div>
      <Div style={paint} />
      <Div style={red}>
        <Div style={paint} />
        <Div style={green}>
          <Div style={paint} />
        </Div>
      </Div>
      <Div style={paint} />
    </Div>,
  )
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0x111111ff)
  expect(viewAt(app, 0, 1, 0).backgroundColor).toBe(0xff0000ff)
  expect(viewAt(app, 0, 1, 1, 0).backgroundColor).toBe(0x00ff00ff)
  expect(viewAt(app, 0, 2).backgroundColor).toBe(0x111111ff)
})

test('a theme in an array with rules gives the element its own style the theme too', () => {
  const app = mount()
  app.render(<Div style={[red, paint]} />)
  expect(viewAt(app, 0).backgroundColor).toBe(0xff0000ff)
})

test('elements that apply the same theme under the same scope share one scope object', () => {
  const app = mount()
  const a = rt.liveElements?.size ?? 0
  void a
  const refs: unknown[] = []
  app.render(
    <Div>
      <Div ref={(value: unknown) => void refs.push(value)} style={red} />
      <Div ref={(value: unknown) => void refs.push(value)} style={red} />
      <Div ref={(value: unknown) => void refs.push(value)} style={green} />
    </Div>,
  )
  const [first, second, third] = refs as InstanceType<typeof rt.DomElement>[]
  expect(first?.scope).not.toBeNull()
  expect(first?.scope).toBe(second?.scope)
  expect(first?.scope).not.toBe(third?.scope)
})

test('switching a theme on an ancestor updates descendants that are not rendered again', () => {
  const app = mount()
  let renders = 0
  function Leaf() {
    renders++
    return <Div style={paint} />
  }
  const leaf = <Leaf />
  const middle = (
    <View>
      <Div>{leaf}</Div>
    </View>
  )
  let set: (value: 'red' | 'green' | 'none') => void = () => {}
  function Themed() {
    const [which, setWhich] = useState<'red' | 'green' | 'none'>('red')
    set = setWhich
    return <Div style={which === 'red' ? red : which === 'green' ? green : null}>{middle}</Div>
  }
  app.render(<Themed />)
  // Through a foreign view, to the element two levels down.
  const leafView = viewAt(app, 0, 0, 0, 0)
  expect(leafView.backgroundColor).toBe(0xff0000ff)
  renders = 0
  resetNativeCalls()
  app.renderer.flushSync(() => set('green'))
  expect(renders).toBe(0)
  expect(leafView.backgroundColor).toBe(0x00ff00ff)
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(1)
  app.renderer.flushSync(() => set('none'))
  expect(leafView.backgroundColor).toBe(0x111111ff)
})

test('a media query on a variable flips every element that reads it, with no render and one write each', async () => {
  const app = mount()
  let renders = 0
  function Leaf() {
    renders++
    return <Div style={paintText} />
  }
  app.render(
    <Div>
      {Array.from({ length: 50 }, (_, index) => (
        <Leaf key={index} />
      ))}
    </Div>,
  )
  expect(viewAt(app, 0, 7).backgroundColor).toBe(0x222222ff)
  renders = 0
  resetNativeCalls()
  rt.setColorScheme(1)
  await settle(5)
  expect(renders).toBe(0)
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(50)
  expect(viewAt(app, 0, 7).backgroundColor).toBe(0xeeeeeeff)
  rt.setColorScheme(0)
  await settle(5)
  expect(viewAt(app, 0, 7).backgroundColor).toBe(0x222222ff)
  // No layout slot changed, so no layout pass was asked for.
  expect(nativeCalls.get('layout.NLSolve') ?? 0).toBe(0)
})

test('an override replaces the whole value list of the variable: its own media conditions no longer apply', async () => {
  const app = mount()
  app.render(
    <Div style={nothing}>
      <Div style={paintText} />
    </Div>,
  )
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0x123456ff)
  rt.setColorScheme(1)
  await settle(5)
  // The override has no dark value; the variable's own would have been 0xeeeeeeff.
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0x123456ff)
})

test('an override with its own conditions applies them', async () => {
  const themed = rules.theme(13, [{ variable: text, value: 0x010101ff, conditions: [{ media: rules.dark, value: 0xfefefeff }] }])
  const app = mount()
  app.render(
    <Div style={themed}>
      <Div style={paintText} />
    </Div>,
  )
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0x010101ff)
  rt.setColorScheme(1)
  await settle(5)
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0xfefefeff)
})

test('a media variant of a rule follows the size of the root, and only writes what changed', async () => {
  const wide = rules.rule([{ slot: 'width', value: 100 }, { slot: 'height', value: 10 }], [{ slot: 'width', value: 300, condition: 0, media: rules.minWidth(500) }])
  const app = mountSized(400, 800)
  app.render(<Div style={wide} />)
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
  resetNativeCalls()
  app.root.frame = { x: 0, y: 0, width: 600, height: 800 }
  app.renderer.requestLayout()
  await settle(5)
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
  expect(nativeCalls.get('layout.NLSetHeight') ?? 0).toBe(0)
  // A layout slot changed: a layout pass was asked for.
  expect(nativeCalls.get('layout.NLSolve')).toBeGreaterThan(0)
  app.root.frame = { x: 0, y: 0, width: 400, height: 800 }
  app.renderer.requestLayout()
  await settle(5)
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(2)
})

test('a variable that holds a keyword is encoded for the property it is used in', () => {
  const direction = rules.defineVar(20, VarKind.String, 'row')
  const justify = rules.rule([
    { slot: 'flexDirection', value: rules.ref(direction) },
    { slot: 'justifyContent', value: rules.ref(direction) },
  ])
  const app = mount()
  app.render(<Div style={justify} />)
  // `row` is a flex direction (1) and not a justification: that slot gets no value.
  expect(nativeCalls.get('layout.NLSetFlexDirection')).toBe(1)
  expect(nativeCalls.get('layout.NLSetJustifyContent') ?? 0).toBe(0)
})

test('a length variable carries its unit', () => {
  const size = rules.defineVar(21, VarKind.Length, 50, UnitTag.Percent)
  const app = mount()
  app.render(<Div style={rules.rule([{ slot: 'width', value: rules.ref(size) }])} />)
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
})

test('a theme switch across 1,000 elements is one flush with one write per element', async () => {
  const app = mount()
  const count = 1000
  app.render(
    <Div style={rules.row}>
      {Array.from({ length: count }, (_, index) => (
        <Div key={index} style={paintText} />
      ))}
    </Div>,
  )
  resetNativeCalls()
  const started = performance.now()
  rt.setColorScheme(1)
  rt.flushNow()
  const elapsed = performance.now() - started
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(count)
  expect(styleWriteCalls()).toBe(count)
  // Indicative: host JavaScript, not Hermes, and the fake native layer.
  console.log(`RUNTIME_THEME_SWITCH ${count} elements flushed in ${elapsed.toFixed(2)} ms`)
  expect(elapsed).toBeLessThan(100)
})

test('the size of the root reaches viewport units at the end of the commit that needs it, and a resize writes before one layout pass', async () => {
  const app = mount()
  const vw = rules.rule([{ slot: 'minWidth', value: 50, unit: UnitTag.Vw }])
  rt.setViewportSize(0, 0)
  app.render(<Div style={vw} />)
  const view = app.root.children[0]
  if (view === undefined) throw new Error('no view')
  // The root of the fake native layer is 320 by 60: the first layout is already right.
  expect(layoutValue(view, 'NLSetMinWidth')).toEqual([160, 0])
  resetNativeCalls()
  app.root.frame = { x: 0, y: 0, width: 400, height: 80 }
  app.renderer.requestLayout()
  await settle(5)
  expect(layoutValue(view, 'NLSetMinWidth')).toEqual([200, 0])
  // One solve: the resize flushed before the layout pass, not after it.
  expect(nativeCalls.get('layout.NLSolve')).toBe(1)
  app.root.frame = { x: 0, y: 0, width: 320, height: 60 }
  app.renderer.requestLayout()
  await settle(5)
})

test('a variable whose value is em follows the inherited font size and the font scale', () => {
  const app = mount()
  const width = rules.defineVar(40, VarKind.Length, 2, UnitTag.Em)
  const child = <Div style={rules.rule([{ slot: 'width', value: rules.ref(width) }])} />
  const sized = (fontSize: number) => rules.rule([{ slot: 'fontSize', value: fontSize }])
  const small = sized(10)
  const large = sized(30)
  app.render(<Div style={small}>{child}</Div>)
  expect(layoutValue(viewAt(app, 0, 0), 'NLSetWidth')).toEqual([20, 0])
  app.render(<Div style={large}>{child}</Div>)
  expect(layoutValue(viewAt(app, 0, 0), 'NLSetWidth')).toEqual([60, 0])
})

test('a variable whose value is rem follows the font scale', () => {
  const app = mount()
  const width = rules.defineVar(41, VarKind.Length, 2, UnitTag.Rem)
  app.render(<Div style={rules.rule([{ slot: 'width', value: rules.ref(width) }])} />)
  expect(layoutValue(viewAt(app, 0), 'NLSetWidth')).toEqual([32, 0])
  rt.setFontScale(2)
  rt.flushNow()
  expect(layoutValue(viewAt(app, 0), 'NLSetWidth')).toEqual([64, 0])
  rt.setFontScale(1)
  rt.flushNow()
})

test('a variable whose value is currentcolor follows the inherited colour', () => {
  const app = mount()
  const accent = rules.colorVar(42, COLOR_CURRENT)
  const child = <Div style={rules.rule([{ slot: 'backgroundColor', value: rules.ref(accent) }])} />
  const red = rules.rule([{ slot: 'color', value: 0xff0000ff }])
  const blue = rules.rule([{ slot: 'color', value: 0x0000ffff }])
  app.render(<Div style={red}>{child}</Div>)
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0xff0000ff)
  app.render(<Div style={blue}>{child}</Div>)
  expect(viewAt(app, 0, 0).backgroundColor).toBe(0x0000ffff)
})

// A theme applies to its whole variable group, as on the web (format.ts, "Variables and themes").
const groupBg = rules.colorVar(60, 0xffffffff)
const groupAccent = rules.colorVar(61, 0x4169e1ff)
const otherGroup = rules.colorVar(62, 0x000000ff)
const group = [groupBg, groupAccent]
const brand = rules.theme(60, [{ variable: groupBg, value: 0xe6e6faff }, { variable: groupAccent, value: 0xdc143cff }], group)
const gold = rules.theme(61, [{ variable: groupAccent, value: 0xffd700ff }], group)
const other = rules.theme(62, [{ variable: otherGroup, value: 0x00ff00ff }])
const bgPaint = rules.rule([{ slot: 'backgroundColor', value: rules.ref(groupBg) }])
const accentPaint = rules.rule([{ slot: 'backgroundColor', value: rules.ref(groupAccent) }])
const otherPaint = rules.rule([{ slot: 'backgroundColor', value: rules.ref(otherGroup) }])
const swatches = (
  <>
    <Div style={bgPaint} />
    <Div style={accentPaint} />
    <Div style={otherPaint} />
  </>
)
function swatchColors(app: ReturnType<typeof mount>, ...path: number[]) {
  return [0, 1, 2].map((index) => viewAt(app, ...path, index).backgroundColor)
}

test('themes nested in one group reset the group; a theme of another group leaves it alone', () => {
  const app = mount()
  app.render(
    <Div style={brand}>
      <Div style={gold}>{swatches}</Div>
      <Div style={other}>{swatches}</Div>
    </Div>,
  )
  expect(swatchColors(app, 0, 0)).toEqual([0xffffffff, 0xffd700ff, 0x000000ff])
  expect(swatchColors(app, 0, 1)).toEqual([0xe6e6faff, 0xdc143cff, 0x00ff00ff])
})

test('of two themes of one group in a style array the later one replaces the earlier, and switching the order updates', () => {
  const app = mount()
  const children = <Div>{swatches}</Div>
  app.render(<Div style={[brand, gold]}>{children}</Div>)
  expect(swatchColors(app, 0, 0)).toEqual([0xffffffff, 0xffd700ff, 0x000000ff])
  app.render(<Div style={[gold, brand]}>{children}</Div>)
  expect(swatchColors(app, 0, 0)).toEqual([0xe6e6faff, 0xdc143cff, 0x000000ff])
  app.render(<Div style={[brand, other]}>{children}</Div>)
  expect(swatchColors(app, 0, 0)).toEqual([0xe6e6faff, 0xdc143cff, 0x00ff00ff])
})
