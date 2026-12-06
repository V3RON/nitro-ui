import type * as FallbackModule from '../../../../packages/nitro-strict-dom/src/compiler/fallback'
import type { JsPerformanceArea } from '../case'

type Module = typeof FallbackModule

/** One rule per row of the normalization table of spec 03: what an app that ships without the compiler normalizes at start-up. */
function createRules(): Record<string, object> {
  return {
    colors: { color: '#f00', backgroundColor: 'rgb(255 136 0 / 50%)', borderTopColor: 'hsl(200 50% 50% / 0.25)', borderBottomColor: 'rebeccapurple' },
    lengths: { width: 12, height: '40px', marginTop: -4, top: '-1px' },
    units: { fontSize: '1.25rem', lineHeight: '1.2em', paddingTop: '2rem', marginTop: '10vw', marginBottom: '5vh' },
    percent: { width: '50%', height: '100%', borderRadius: '50%' },
    calc: { width: 'calc(100% - 16px)', height: 'calc(20px + 50%)' },
    margin: { margin: '1px 2% auto 4rem' },
    padding: { padding: '4px 8px' },
    inset: { inset: 0, gap: '4px 12px' },
    border: { borderWidth: '1px 2px', borderColor: 'red blue', borderStyle: 'solid', borderRadius: '1px 2px 3px 4px' },
    flex: { flex: '2 3 10px', placeContent: 'center space-between', overflow: 'hidden scroll' },
    logical: { marginInline: 4, paddingInlineStart: 3, insetInlineEnd: '10%', borderInlineStartWidth: 2 },
    transform: { transform: 'rotate(45deg) scale(1.2)', transformOrigin: 'left top' },
    transformOps: { transform: 'translate(50%, 10px) rotate(10deg)' },
    shadow: { boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2), inset 1px 2px 3px 4px #fff', textShadow: '1px 2px 3px red' },
    gradient: { backgroundImage: 'linear-gradient(90deg, red, blue 50%)' },
    transitions: { transitionProperty: 'background-color, opacity', transitionDuration: '150ms, 0.2s', transitionTimingFunction: 'ease-in-out, cubic-bezier(0.1, 0.7, 1, 0.1)' },
    keywords: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-evenly', alignItems: 'baseline', position: 'fixed', display: 'none' },
    text: { textAlign: 'justify', fontStyle: 'italic', textTransform: 'capitalize', whiteSpace: 'pre-wrap', textDecorationLine: 'underline line-through', fontWeight: 'bold', fontFamily: 'Inter, sans-serif' },
    conditions: { backgroundColor: { default: 'white', ':active': 'red', ':hover': '#f4f4f5', ':focus': 'blue' }, color: { default: 'black', ':disabled': 'gray' } },
    media: { flexDirection: { default: 'column', '@media (min-width: 768px)': 'row' }, width: { default: 100, '@media (prefers-color-scheme: dark)': '50%' } },
    nested: { color: { default: 'black', '@media (min-width: 400px)': { default: 'red', ':hover': 'green' }, ':hover': { default: 'blue', '@media (min-width: 400px)': 'white' } } },
    numbers: { opacity: 0.5, flexGrow: 2, order: -1, zIndex: 'auto', aspectRatio: '16 / 9' },
    card: { padding: 16, borderRadius: 12, backgroundColor: { default: 'white', ':hover': '#f4f4f5' }, flexDirection: 'row', alignItems: 'center' },
    title: { fontSize: '1.25rem', fontWeight: 600, color: '#111' },
  }
}

const area: JsPerformanceArea<Module> = {
  module: 'packages/nitro-strict-dom/src/compiler/fallback.ts',
  cases: [
    {
      // A whole module of styles compiled at start-up by an app without the plugin.
      name: 'css.create of 24 rules of the normalization table',
      calls: 4000,
      prepare: (module) => {
        const rules = createRules()
        return () => {
          module.fallbackCss.create(rules as never)
        }
      },
    },
    {
      // The same call per rule: the cost of one `css.create({ root: {...} })` with a typical card style.
      name: 'css.create of one rule with a hover variant',
      calls: 100000,
      prepare: (module) => {
        const rules = { card: createRules().card as object }
        return () => {
          module.fallbackCss.create(rules as never)
        }
      },
    },
    {
      // A dynamic rule through the fallback: the user's function runs, then the result is normalized.
      name: 'dynamic rule call, width and colour, through the fallback',
      calls: 100000,
      prepare: (module) => {
        const created = module.fallbackCss.create({ tile: (size: number, color: string) => ({ width: size, height: size, backgroundColor: color }) } as never) as unknown as {
          tile: (size: number, color: string) => unknown
        }
        let turn = 0
        return () => {
          turn += 1
          created.tile(turn % 64, turn % 2 === 0 ? '#336699' : 'rgba(0, 0, 0, 0.5)')
        }
      },
    },
  ],
}

export default area
