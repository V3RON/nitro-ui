import { describe, expect, it, render } from 'nitro-ui-harness'
import { Appearance } from 'nitro-ui-renderer'
import { ELEMENT_TABLE } from 'nitro-strict-dom/shared'
import { liveElements, type DomElement } from 'nitro-strict-dom/runtime'
import { near } from '../dom-runtime/elements'
import { Phase1Example } from '../src/dom/Phase1Example'

// The Phase 1 exit (spec 00) on the native side: the example that `apps/dom-web` renders with react-dom, rendered here through
// NitroUI. The expected boxes are the ones Chromium gives the same file with a `main` of the same width (light scheme, width
// below the 640px breakpoint): everything is fixed but the three widths that follow the window.

type Box = { tag: string; x: number; y: number; width: number; height: number; background?: number; opacity: number; radius: number; children: Box[] }

function box(tag: string, x: number, y: number, width: number, height: number, background: number | undefined, extra: Partial<Box> = {}): Box {
  return { tag: tag, x: x, y: y, width: width, height: height, background: background, opacity: 1, radius: 0, children: [], ...extra }
}

function expected(width: number, level: number, dark: boolean): Box {
  const page = dark ? 0x0b1220ff : 0xffffffff
  const surface = dark ? 0x1e293bff : 0xf4f4f5ff
  const ink = dark ? 0xf4f4f5ff : 0x18181bff
  const accent = 0x2563ebff
  const inner = width - 64
  const card = (y: number, meter: number): Box =>
    box('section', 16, y, width - 32, 175, surface, {
      radius: 12,
      children: [
        box('header', 16, 16, 120, 14, ink, { radius: 4 }),
        box('div', 16, 42, inner, 8, ink, { radius: 4, opacity: 0.3 }),
        box('hr', 16, 62, inner, 1, ink, { opacity: 0.2 }),
        box('ul', 16, 75, inner, 20, undefined, { children: [0, 56, 112].map((x) => box('li', x, 0, 48, 20, accent, { radius: 999 })) }),
        box('div', 16, 107, 40 + meter * 24, 8, accent, { radius: 4 }),
        box('button', 16, 127, 96, 32, accent, { radius: 8 }),
      ],
    })
  return box('main', 0, 0, width, 398, page, { children: [card(16, level), card(207, level + 3)] })
}

function measured(element: DomElement): Box {
  const view = element.view
  const frame = view.getFrame()
  const children: Box[] = []
  for (let child = element.firstChild; child !== null; child = child.next) children.push(measured(child))
  return {
    tag: ELEMENT_TABLE[element.tag]?.tag ?? '?',
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    background: view.backgroundColor === 0 ? undefined : view.backgroundColor,
    opacity: view.opacity ?? 1,
    radius: view.cornerRadius ?? 0,
    children: children,
  }
}

/** The same tree with the lengths compared to within half a point (Android snaps to pixels) and opacity to float precision. */
function approximately(tree: Box): unknown {
  return {
    ...tree,
    x: near(tree.x),
    y: near(tree.y),
    width: near(tree.width),
    height: near(tree.height),
    opacity: expect.closeTo(tree.opacity, 3),
    children: tree.children.map(approximately),
  }
}

function mainElement(): DomElement {
  const mains = [...(liveElements?.values() ?? [])].filter((element) => ELEMENT_TABLE[element.tag]?.tag === 'main')
  const main = mains[mains.length - 1]
  if (main === undefined) throw new Error('No main element')
  return main
}

describe('nitro-strict-dom - the Phase 1 example on a device', () => {
  it('lays out and paints as the browser does, and follows its dynamic rule', async () => {
    const root = await render(<Phase1Example />)
    const main = mainElement()
    const width = main.view.getFrame().width
    // Below the breakpoint: the cards are in a column.
    expect(width).toBeLessThan(640)
    const dark = Appearance.getColorScheme() === 'dark'
    console.log(`PHASE1 width ${width} dark ${dark} ${JSON.stringify(measured(main))}`)
    expect(measured(main)).toEqual(approximately(expected(width, 2, dark)))
    // The host takes a screenshot while the example is on screen.
    await new Promise<void>((resolve) => setTimeout(resolve, 6000))
    await root.rerender(<Phase1Example level={4} />)
    expect(measured(mainElement())).toEqual(approximately(expected(width, 4, dark)))
  })
})
