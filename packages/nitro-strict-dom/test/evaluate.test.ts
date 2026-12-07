/**
 * The static evaluator and the plugin's diagnostics: what compiles, what is rejected, and where the
 * message points (spec 03, "Pipeline" and "Diagnostics"; open question 3).
 */
import { describe, expect, test } from 'bun:test'
import { compileFile, errorOfFile } from './host-helper'

const HEAD = "import { css } from 'nitro-strict-dom'\n"

/** Evaluates a file and returns the compiled code of the rule of `entry.ts`. */
async function compiles(source: string, extra: Record<string, string> = {}): Promise<string> {
  const result = await compileFile({ 'entry.ts': HEAD + source, ...extra }, 'entry.ts')
  if (result.code === null) throw new Error('nothing was compiled')
  return result.code
}

async function fails(source: string, extra: Record<string, string> = {}): Promise<string> {
  return errorOfFile({ 'entry.ts': HEAD + source, ...extra }, 'entry.ts')
}

describe('forms the evaluator accepts', () => {
  test('template strings, constants, arithmetic, spreads, computed keys, as const, satisfies', async () => {
    const code = await compiles(`
const base = 4
const gap = base * 2 + 1
const text = \`\${gap}px\`
const shared = { opacity: 0.5, color: 'red' }
const key = 'backgroundColor'
const side = { left: 'marginLeft' } as const
export const styles = css.create({
  a: { width: text, ...shared, [key]: 'blue', [side.left]: -base, height: (gap + 1) * 2 } satisfies object,
  b: { ...shared },
})
`)
    expect(code).toContain('values:Object.freeze([')
    expect(code).not.toContain('css.create')
  })

  test('a rule can be a constant object', async () => {
    const code = await compiles(`
const rule = { width: 10 }
export const styles = css.create({ a: rule })
`)
    expect(code).not.toContain('css.create')
  })

  test('the css local name can be an alias', async () => {
    const code = await compileFile({ 'entry.ts': "import { css as c } from 'nitro-strict-dom'\nexport const s = c.create({ a: { width: 1 } })\n" }, 'entry.ts')
    expect(code.code).not.toContain('c.create')
  })
})

describe('forms the evaluator rejects, with the position', () => {
  test('let (open question 3): one rule for both platforms', async () => {
    expect(await fails("let width = 10\nexport const s = css.create({ a: { width } })\n")).toBe(
      [
        '[NSD2001] `width` is declared with `let`. The style compiler evaluates constants only: declare it with `const`.',
        '  at entry.ts:2:5',
        '  1 | import { css } from \'nitro-strict-dom\'',
        '  2 | let width = 10',
        '    |     ^',
        '  3 | export const s = css.create({ a: { width } })',
      ].join('\n'),
    )
  })

  test('a function call', async () => {
    const message = await fails("function size() { return 4 }\nexport const s = css.create({ a: { width: size() } })\n")
    expect(message).toStartWith('[NSD2001] A function call is not static: function calls other than css.* are not evaluated.\n  at entry.ts:3:43')
  })

  test('an identifier that is not a top-level constant', async () => {
    expect(await fails("export const s = css.create({ a: { width: size } })\n")).toContain(
      '[NSD2001] `size` is not a static value. css.* arguments can use only literals, constants declared at the top level of the file, and imports from *.css.ts files.',
    )
  })

  test('a conditional expression, a logical expression, a call in a template', async () => {
    expect(await fails("const x = true\nexport const s = css.create({ a: { width: x ? 1 : 2 } })\n")).toContain('A conditional expression is not a static expression')
    expect(await fails("const x = 1\nexport const s = css.create({ a: { width: x || 2 } })\n")).toContain('A logical expression is not a static expression')
    expect(await fails("export const s = css.create({ a: { width: `${Math.max(1, 2)}px` } })\n")).toContain('A function call is not static')
  })

  test('an import from a file that is not a *.css.ts file', async () => {
    const message = await fails("import { size } from './sizes'\nexport const s = css.create({ a: { width: size } })\n", { 'sizes.ts': 'export const size = 4\n' })
    expect(message).toStartWith("[NSD2003] `size` is imported from './sizes', which is not a *.css.ts file. css.* arguments can use imports only from *.css.ts files.\n  at entry.ts:3:43")
  })

  test('css.create needs an object literal and rules need to be objects', async () => {
    expect(await fails("const rules = { a: { width: 1 } }\nexport const s = css.create(rules)\n")).toContain('[NSD2002] css.create takes one argument, an object literal')
    expect(await fails("export const s = css.create({ a: 4 })\n")).toContain('[NSD2002] The rule `a` must be an object of style properties')
    expect(await fails("export const s = css.create({ a: [1] })\n")).toContain('[NSD2002] The rule `a` must be an object')
  })

  test('a rule is reported at the property, not at the call', async () => {
    const message = await fails("export const s = css.create({\n  a: {\n    display: 'grid',\n  },\n})\n")
    expect(message).toBe(
      [
        "[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.",
        '  at entry.ts:4:14',
        "  2 | export const s = css.create({",
        '  3 |   a: {',
        "  4 |     display: 'grid',",
        '    |              ^',
        '  5 |   },',
      ].join('\n'),
    )
  })

  test('an unknown property is reported at its key', async () => {
    expect(await fails("export const s = css.create({ a: { widht: 1 } })\n")).toContain('[NSD1001] `widht` is not a supported style property. Did you mean `width`?\n  at entry.ts:2:36')
  })

  test('an error in a condition value, a media key, a nested object', async () => {
    expect(await fails("export const s = css.create({ a: { color: { default: 'red', ':hover': 'nope' } } })\n")).toContain('at entry.ts:2:71')
    expect(await fails("export const s = css.create({ a: { color: { default: 'red', '@media (nope': 'blue' } } })\n")).toContain('[NSD1005]')
  })

  test('a call of css.* inside a function', async () => {
    expect(await fails("export function make() { return css.defineVars({ a: 1 }) }\n")).toContain('[NSD2002] css.defineVars must be called at the top level of a module')
    expect(await fails("export function make() { return css.create({ a: { width: 1 } }) }\n")).toContain('[NSD2002] css.create must be called at the top level of a module, not inside a function or a class')
  })
})

describe('dynamic rules', () => {
  test('forms that are rejected', async () => {
    expect(await fails('export const s = css.create({ a: (w: number) => { return { width: w } } })\n')).toContain('[NSD1008] A dynamic rule is an arrow function whose body is an object literal')
    expect(await fails('export const s = css.create({ a: ({ w }: { w: number }) => ({ width: w }) })\n')).toContain('A dynamic rule takes identifier parameters')
    expect(await fails('export const s = css.create({ a: (w = 1) => ({ width: w }) })\n')).toContain('A dynamic rule takes identifier parameters')
    expect(await fails('export const s = css.create({ a: (w?: number) => ({ width: w }) })\n')).toContain('is optional')
    expect(await fails('export const s = css.create({ a: (w) => ({ width: w }) })\n')).toContain('needs a type the compiler can read')
    expect(await fails('export const s = css.create({ a: (w: boolean) => ({ width: w }) })\n')).toContain('needs a type the compiler can read')
    expect(await fails('export const s = css.create({ a: function (w: number) { return { width: w } } })\n')).toContain('A dynamic rule is an arrow function')
    expect(await fails('export const s = css.create({ a: (w: number) => ({ width: w > 1 }) })\n')).toContain('The operator > cannot be used on a parameter')
  })

  test('a parameter in a place the format does not allow', async () => {
    expect(await fails("export const s = css.create({ a: (w: number) => ({ boxShadow: `${w}px 0 0 red` }) })\n")).toContain('[NSD1008] `boxShadow` cannot use a parameter this way')
    expect(await fails("export const s = css.create({ a: (c: string) => ({ backgroundColor: c }) })\n")).toContain('A colour parameter must have the type `Color`')
    expect(await fails("export const s = css.create({ a: (w: number) => ({ flexDirection: w }) })\n")).toContain('typed as a union of string literals')
    expect(await fails("export const s = css.create({ a: (d: 'row' | 'diagonal') => ({ flexDirection: d }) })\n")).toContain("`flexDirection: 'diagonal'` is not supported")
    expect(await fails("export const s = css.create({ a: (w: number) => ({ width: `calc(${w}px + 10%)` }) })\n")).toContain('a template is a parameter followed by a unit')
    expect(await fails("export const s = css.create({ a: (w: number) => ({ flex: `${w}` }) })\n")).toContain('`flex` cannot use a parameter')
    expect(await fails("export const s = css.create({ a: (w: number) => ({ width: w, height: `${w}pt` }) })\n")).toContain("`height: '${...}'`".replace("'${...}'", "'${...}'") ? 'is not supported' : '')
  })

  test("a colour parameter can be typed with an import type", async () => {
    const code = await compiles("export const s = css.create({ a: (c: import('nitro-strict-dom').Color) => ({ color: c }) })\n")
    expect(code).toContain('__nsd_compileColorArgument')
  })

  test('type aliases and union members are read from the file', async () => {
    const code = await compiles("type Direction = 'row' | 'column'\nexport const s = css.create({ a: (d: Direction) => ({ flexDirection: d }) })\n")
    expect(code).toContain('===')
  })
})

describe('token files', () => {
  const TOKENS = `import { css } from 'nitro-strict-dom'
export const colors = css.defineVars({ accent: 'royalblue', bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' } })
export const bp = css.defineConsts({ wide: '@media (min-width: 768px)' })
export const sizes = css.defineConsts({ base: 4 })
`
  const USE = "import { colors, bp, sizes } from './tokens.css'\nexport const s = css.create({ a: { backgroundColor: colors.accent, width: sizes.base, flexDirection: { default: 'column', [bp.wide]: 'row' } } })\n"

  test('imports are resolved, evaluated and watched', async () => {
    const result = await compileFile({ 'entry.ts': HEAD + USE, 'tokens.css.ts': TOKENS }, 'entry.ts')
    expect(result.watched).toEqual(['tokens.css.ts'])
    expect(result.code).toContain('def:colors.accent')
    expect(result.code).toContain('import { colors, bp, sizes }')
  })

  test('an alias of the import and a namespace import', async () => {
    const aliased = await compileFile(
      { 'entry.ts': HEAD + "import { colors as c } from './tokens.css'\nexport const s = css.create({ a: { color: c.accent } })\n", 'tokens.css.ts': TOKENS },
      'entry.ts',
    )
    expect(aliased.code).toContain('def:c.accent')
    const namespace = await compileFile(
      { 'entry.ts': HEAD + "import * as t from './tokens.css'\nexport const s = css.create({ a: { color: t.colors.accent, width: t.sizes.base } })\n", 'tokens.css.ts': TOKENS },
      'entry.ts',
    )
    expect(namespace.code).toContain('def:t.colors.accent')
  })

  test('a chain of token files is watched through to its far end', async () => {
    const result = await compileFile(
      {
        'entry.ts': HEAD + "import { gaps } from './b.css'\nexport const s = css.create({ a: { marginInline: gaps.space } })\n",
        'b.css.ts': "import { css } from 'nitro-strict-dom'\nimport { units } from './a.css'\nexport const gaps = css.defineConsts({ space: units.unit * 2 })\n",
        'a.css.ts': "import { css } from 'nitro-strict-dom'\nexport const units = css.defineConsts({ unit: 4 })\n",
      },
      'entry.ts',
    )
    expect(result.watched.sort()).toEqual(['a.css.ts', 'b.css.ts'])
    expect(result.code).toContain('values:Object.freeze([8,8])')
  })

  test('a token file is re-read: an edit shows in the next compile and nothing stale is used', async () => {
    const { memoryHost } = await import('./host-helper')
    const { transformModule } = await import('../src/compiler/transform-module')
    const files = { 'entry.ts': HEAD + USE, 'tokens.css.ts': TOKENS }
    const host = memoryHost(files)
    const run = () => transformModule(host, host.state, host.files.get('/project/entry.ts') as string, '/project/entry.ts', { root: '/project', mode: 'production', target: 'native' })
    const before = await run()
    host.files.set('/project/tokens.css.ts', TOKENS.replace('base: 4', 'base: 5'))
    const after = await run()
    expect(before?.code).toContain('values:Object.freeze([')
    expect(before?.code).not.toBe(after?.code)
    expect(after?.code).toContain('5')
  })

  test('errors: a token that does not exist, a file that is not a token file, a token file with no css import', async () => {
    expect(await fails("import { nope } from './tokens.css'\nexport const s = css.create({ a: { width: nope } })\n", { 'tokens.css.ts': TOKENS })).toContain(
      "[NSD2003] `nope` is not exported by './tokens.css'",
    )
    expect(await fails("import { colors } from './tokens.css'\nexport const s = css.create({ a: { color: colors.nope } })\n", { 'tokens.css.ts': TOKENS })).toContain('`nope` is not defined there')
    expect(await fails("import { x } from './plain.css'\nexport const s = css.create({ a: { width: x } })\n", { 'plain.css.ts': 'export const x = 1\n' })).toContain(
      "plain.css.ts is imported from entry.ts as a token file, but it does not import `css` from 'nitro-strict-dom'",
    )
  })

  test('errors in a token file point into that file', async () => {
    const message = await fails(USE, { 'tokens.css.ts': TOKENS.replace("accent: 'royalblue'", 'accent: true as never') })
    expect(message).toContain('[NSD1007] The variable `accent` must be a number or a string, not true.')
    expect(message).toContain('at tokens.css.ts:2:')
  })

  test('definitions belong in a token file, as a named export', async () => {
    expect(await fails("export const v = css.defineVars({ a: 1 })\n")).toContain('[NSD2004] css.defineVars must be called in a *.css.ts file')
    expect(await fails("const v = css.defineVars({ a: 1 })\nexport const w = v\n", {})).toContain('NSD2004')
    const message = await errorOfFile({ 'tokens.css.ts': HEAD + 'const v = css.defineVars({ a: 1 })\n' }, 'tokens.css.ts')
    expect(message).toContain('[NSD2004] css.defineVars must be the value of a named export')
  })

  test('a cycle between token files', async () => {
    const message = await fails("import { a } from './a.css'\nexport const s = css.create({ x: { width: a } })\n", {
      'a.css.ts': "import { css } from 'nitro-strict-dom'\nimport { b } from './b.css'\nexport const a = b + 1\nexport const k = css.defineConsts({ y: 1 })\n",
      'b.css.ts': "import { css } from 'nitro-strict-dom'\nimport { a } from './a.css'\nexport const b = a + 1\nexport const k = css.defineConsts({ y: 1 })\n",
    })
    expect(message).toContain('Token files import each other in a cycle: a.css.ts -> b.css.ts -> a.css.ts.')
  })
})

describe('theme and keyframes in the same file', () => {
  test('a theme and keyframes can be used where they are defined', async () => {
    const code = await compiles(`
const fade = css.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
export const s = css.create({ a: { animationName: fade, animationDuration: '1s' } })
`)
    expect(code).toContain('__nsd_d0')
    expect(code).not.toContain('css.keyframes')
  })
})

describe('validate mode (the web build): the same checks, no rewrite', () => {
  test('returns null for valid input and the same diagnostics for invalid input', async () => {
    const valid = await compileFile({ 'entry.ts': HEAD + 'export const s = css.create({ a: { width: 1 } })\n' }, 'entry.ts', { target: 'validate' })
    expect(valid.code).toBeNull()
    const native = await errorOfFile({ 'entry.ts': HEAD + "export const s = css.create({ a: { display: 'grid' } })\n" }, 'entry.ts', { target: 'native' })
    const web = await errorOfFile({ 'entry.ts': HEAD + "export const s = css.create({ a: { display: 'grid' } })\n" }, 'entry.ts', { target: 'validate' })
    expect(web).toBe(native)
  })
})

describe('what a token file may export (review of M03, items 1 and 2)', () => {
  const TOKENS = `import { css } from 'nitro-strict-dom'
export const colors = css.defineVars({ accent: 'royalblue' })
export const sizes = css.defineConsts({ base: 4 })
export const brand = css.createTheme(colors, { accent: 'crimson' })
export const fade = css.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
export const base = { color: 'red', opacity: 0.5 }
export const SIZE = 4
export const alias = colors
`
  const files = (entry: string, extra: Record<string, string> = {}): Record<string, string> => ({ 'entry.ts': HEAD + entry, 'tokens.css.ts': TOKENS, ...extra })
  const NOT_A_DEFINITION = 'is not a css.defineVars, css.defineConsts, css.createTheme or css.keyframes result; StyleX cannot read it.'

  test('the results of defineVars, defineConsts, createTheme and keyframes are accepted', async () => {
    const code = await compileFile(
      files("import { colors, sizes, brand, fade } from './tokens.css'\nvoid brand\nexport const s = css.create({ a: { color: colors.accent, width: sizes.base, animationName: fade, animationDuration: '1s' } })\n"),
      'entry.ts',
    )
    expect(code.code).toContain('def:colors.accent')
  })

  test('a spread of an imported plain object is NSD2003: StyleX drops it on the web, native would render it', async () => {
    const entry = "import { base } from './tokens.css'\nexport const s = css.create({ a: { ...base, width: 1 } })\n"
    const message = await errorOfFile(files(entry), 'entry.ts')
    expect(message).toStartWith(`[NSD2003] \`base\` imported from './tokens.css' ${NOT_A_DEFINITION} Anything else exported from a *.css.ts file is dropped on the web but would still apply natively.\n  at entry.ts:3:39\n`)
    expect(message).toContain('  3 | export const s = css.create({ a: { ...base, width: 1 } })\n    |                                       ^')
    // the web build sees the same error before StyleX can drop the spread
    expect(await errorOfFile(files(entry), 'entry.ts', { target: 'validate' })).toBe(message)
  })

  test('a plain imported constant is NSD2003', async () => {
    const message = await errorOfFile(files("import { SIZE } from './tokens.css'\nexport const s = css.create({ a: { width: SIZE } })\n"), 'entry.ts')
    expect(message).toStartWith(`[NSD2003] \`SIZE\` imported from './tokens.css' ${NOT_A_DEFINITION}`)
    expect(message).toContain('at entry.ts:3:')
  })

  test('an alias of a definition is not a definition either', async () => {
    const message = await errorOfFile(files("import { alias } from './tokens.css'\nexport const s = css.create({ a: { color: alias.accent } })\n"), 'entry.ts')
    expect(message).toStartWith(`[NSD2003] \`alias\` imported from './tokens.css' ${NOT_A_DEFINITION}`)
  })

  test('the same rule holds for a namespace import, and for one token file importing another', async () => {
    const used = await errorOfFile(files("import * as t from './tokens.css'\nexport const s = css.create({ a: { width: t.SIZE } })\n"), 'entry.ts')
    expect(used).toStartWith(`[NSD2003] \`SIZE\` imported from './tokens.css' ${NOT_A_DEFINITION}`)
    const ok = await compileFile(files("import * as t from './tokens.css'\nexport const s = css.create({ a: { color: t.colors.accent, width: t.sizes.base } })\n"), 'entry.ts')
    expect(ok.code).toContain('def:t.colors.accent')
    const chained = await errorOfFile(
      files("import { gaps } from './b.css'\nexport const s = css.create({ a: { marginInline: gaps.space } })\n", {
        'b.css.ts': "import { css } from 'nitro-strict-dom'\nimport { SIZE } from './tokens.css'\nexport const gaps = css.defineConsts({ space: SIZE })\n",
      }),
      'entry.ts',
    )
    expect(chained).toStartWith(`[NSD2003] \`SIZE\` imported from './tokens.css' ${NOT_A_DEFINITION}`)
    expect(chained).toContain('at b.css.ts:3:')
  })

  test('a plain export nobody imports does not matter', async () => {
    const code = await compileFile(files("import { sizes } from './tokens.css'\nexport const s = css.create({ a: { width: sizes.base } })\n"), 'entry.ts')
    expect(code.code).not.toBeNull()
  })

  test('a re-export is not followed: NSD2003 names the original file', async () => {
    const reexports: Record<string, string> = {
      'named.css.ts': "export { colors } from './tokens.css'\n",
      'listed.css.ts': "import { css } from 'nitro-strict-dom'\nimport { colors } from './tokens.css'\nexport { colors }\nexport const own = css.defineConsts({ x: 1 })\n",
      'renamed.css.ts': "export { colors as palette } from './tokens.css'\n",
    }
    const use = (file: string, name = 'colors') => files(`import { ${name} } from './${file}'\nexport const s = css.create({ a: { color: ${name}.accent } })\n`, reexports)
    expect(await errorOfFile(use('named.css'), 'entry.ts')).toStartWith(
      "[NSD2003] `colors` is re-exported by named.css.ts from tokens.css.ts. Re-exports are not followed: import `colors` from tokens.css.ts directly.\n  at entry.ts:3:",
    )
    expect(await errorOfFile(use('listed.css'), 'entry.ts')).toStartWith(
      '[NSD2003] `colors` is re-exported by listed.css.ts from tokens.css.ts. Re-exports are not followed: import `colors` from tokens.css.ts directly.',
    )
    // the name in the original file, not the alias
    expect(await errorOfFile(use('renamed.css', 'palette'), 'entry.ts')).toStartWith(
      '[NSD2003] `palette` is re-exported by renamed.css.ts from tokens.css.ts. Re-exports are not followed: import `colors` from tokens.css.ts directly.',
    )
  })

  test('export * is not followed either', async () => {
    const message = await errorOfFile(
      files("import { colors } from './all.css'\nexport const s = css.create({ a: { color: colors.accent } })\n", { 'all.css.ts': "export * from './tokens.css'\n" }),
      'entry.ts',
    )
    expect(message).toStartWith(
      "[NSD2003] `colors` is not exported by all.css.ts, which has `export * from './tokens.css'`. Re-exports are not followed: if `colors` comes from there, import it from tokens.css.ts directly.",
    )
  })

  test('a name the file really exports is still found when it also has export *', async () => {
    const code = await compileFile(
      files("import { own } from './all.css'\nexport const s = css.create({ a: { width: own.x } })\n", {
        'all.css.ts': "import { css } from 'nitro-strict-dom'\nexport * from './tokens.css'\nexport const own = css.defineConsts({ x: 3 })\n",
      }),
      'entry.ts',
    )
    expect(code.code).not.toBeNull()
  })
})

describe('a namespace import of the package (review of M03, item 4)', () => {
  const NS = "import * as nsd from 'nitro-strict-dom'\n"

  test('nsd.css.create is compiled, to the same rules as css.create', async () => {
    const body = "export const s = NAME.create({ a: { width: 10, color: { default: 'red', ':hover': 'blue' } }, b: (w: number) => ({ height: w }) })\n"
    const named = await compileFile({ 'entry.ts': HEAD + body.replace('NAME', 'css') }, 'entry.ts')
    const namespaced = await compileFile({ 'entry.ts': NS + body.replace('NAME', 'nsd.css') }, 'entry.ts')
    expect(namespaced.code).not.toContain('nsd.css')
    expect(namespaced.code?.split('\n').slice(1).join('\n')).toBe(named.code?.split('\n').slice(1).join('\n'))
  })

  test('validate mode checks it: an unsupported property is an error, a valid file passes', async () => {
    const bad = NS + "export const s = nsd.css.create({ a: { display: 'grid' } })\n"
    const message = await errorOfFile({ 'entry.ts': bad }, 'entry.ts', { target: 'validate' })
    expect(message).toStartWith("[NSD1002] `display: 'grid'` is not supported.")
    expect(message).toContain('at entry.ts:2:')
    expect((await compileFile({ 'entry.ts': NS + 'export const s = nsd.css.create({ a: { width: 1 } })\n' }, 'entry.ts', { target: 'validate' })).code).toBeNull()
  })

  test('definitions, a dynamic rule typed nsd.Color, and a token file that uses the namespace', async () => {
    const result = await compileFile(
      {
        'entry.ts': NS + "import { colors } from './tokens.css'\nexport const s = nsd.css.create({ a: { color: colors.accent }, b: (c: nsd.Color) => ({ color: c }) })\n",
        'tokens.css.ts': NS + "export const colors = nsd.css.defineVars({ accent: 'royalblue' })\n",
      },
      'entry.ts',
    )
    expect(result.code).toContain('def:colors.accent')
    expect(result.code).toContain('compileColorArgument')
    expect(result.watched).toEqual(['tokens.css.ts'])
  })

  test('other uses of nsd.css are NSD2002: they would pass without a check', async () => {
    const aliased = await errorOfFile({ 'entry.ts': NS + "const c = nsd.css\nexport const s = c.create({ a: { display: 'grid' } })\n" }, 'entry.ts', { target: 'validate' })
    expect(aliased).toStartWith('[NSD2002] `nsd.css` is used in a way the style compiler cannot see: with `import * as nsd`, write `nsd.css.create(...)` (or another css method) directly, or import `{ css }` by name.\n  at entry.ts:2:11')
    expect(await errorOfFile({ 'entry.ts': NS + "const { css } = nsd\nexport const s = css.create({ a: { display: 'grid' } })\n" }, 'entry.ts', { target: 'validate' })).toContain('[NSD2002]')
    expect(await errorOfFile({ 'entry.ts': NS + "export const s = nsd['css'].create({ a: { display: 'grid' } })\n" }, 'entry.ts', { target: 'native' })).toContain('[NSD2002]')
  })

  test('the rest of the namespace is not touched', async () => {
    const code = await compileFile({ 'entry.ts': NS + "export const Box = nsd.html.div\nexport const s = nsd.css.create({ a: { width: 1 } })\n" }, 'entry.ts')
    expect(code.code).toContain('nsd.html.div')
  })
})
