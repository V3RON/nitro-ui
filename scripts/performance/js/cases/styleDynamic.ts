import type * as ColorModule from '../../../../packages/nitro-strict-dom/src/shared/color'
import type { JsPerformanceArea } from '../case'

type Module = typeof ColorModule

const COLORS = Array.from({ length: 64 }, (_, index) => `rgb(${index * 3}, ${255 - index}, ${index}, 0.5)`)

/**
 * What the plugin emits for `tile: (size: number, color: Color) => ({ width: size, height: size, backgroundColor: color })`
 * (see `emitDynamic` in `transform-module.ts`), with the colour parser of the module under test.
 */
function compileTile(module: Module): (size: number, color: string) => unknown {
  const slots = Object.freeze([13, 14, 69])
  return (size, color) => ({
    id: 123456,
    flags: 515,
    slots: slots,
    values: [size, size, module.compileColorArgument(color)],
    args: [size, color],
  })
}

const area: JsPerformanceArea<Module> = {
  module: 'packages/nitro-strict-dom/src/shared/color.ts',
  cases: [
    {
      // The usual case: a few colours repeat from render to render, so the parse is a memo hit.
      name: 'dynamic rule call with a repeated colour',
      calls: 3_000_000,
      prepare: (module) => {
        const tile = compileTile(module)
        let turn = 0
        return () => {
          turn += 1
          tile(turn & 63, COLORS[turn & 7] as string)
        }
      },
    },
    {
      // Every call brings a colour the memo has not seen: the parse itself.
      name: 'dynamic rule call with a new colour each time',
      calls: 300_000,
      prepare: (module) => {
        const tile = compileTile(module)
        let turn = 0
        return () => {
          turn += 1
          tile(turn & 63, `rgb(${turn & 255}, ${(turn >> 8) & 255}, ${(turn >> 16) & 255})`)
        }
      },
    },
    {
      // The colour parser alone, on the forms the compiler accepts.
      name: 'colour parse, hex and function forms',
      calls: 300_000,
      prepare: (module) => {
        let turn = 0
        const inputs = ['#336699', '#f008', 'rgb(1 2 3 / 50%)', 'hsl(200 50% 50% / 0.25)', 'rebeccapurple', 'transparent']
        return () => {
          turn += 1
          module.parseColor(`${inputs[turn % inputs.length]}${turn % 3 === 0 ? ' ' : ''}`)
        }
      },
    },
  ],
}

export default area
