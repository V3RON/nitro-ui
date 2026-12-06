import type { Css } from '../types/css'
import { StyleDiagnostic, formatDiagnostic } from './diagnostics'
import { compileConsts, compileKeyframes, compileTheme, compileVars } from './definitions'
import { FirstThatWorks } from './dynamic-values'
import { compileStaticRules, createDynamicFallback, ruleDebugName, ruleId } from './create'
import { freezeRule } from './freeze'

/**
 * The runtime fallback of spec 03: a `css.create` that reaches the runtime uncompiled (the plugin
 * is not configured, a test runner, a library that was not processed) is compiled here with the
 * same normalizer, and a development warning is logged once. The result is the same rules the
 * plugin would have emitted, except for `id` and `debugName`, which the plugin derives from the
 * file path and the fallback derives from the order of calls.
 */

declare const __DEV__: boolean | undefined

const isDevelopment = typeof __DEV__ === 'undefined' ? true : __DEV__

let warned = false
let createCalls = 0
let definitionCalls = 0

/** Test hook: the warning is logged once per process. */
export function resetFallbackState(): void {
  warned = false
  createCalls = 0
  definitionCalls = 0
}

function warnOnce(): void {
  if (warned) return
  warned = true
  if (isDevelopment && typeof console !== 'undefined') {
    console.warn(
      'nitro-strict-dom: css.create was compiled at run time because the style compiler did not process this file. ' +
        'Add "nitro-strict-dom/bundler-plugin" to bundler.plugins in app.json to compile styles at build time. ' +
        'Styles still render correctly, but they cost start-up time and are checked only when the app runs.',
    )
  }
}

function rethrow(error: unknown, where: string): never {
  if (error instanceof StyleDiagnostic) {
    throw new Error(`${formatDiagnostic(error)}\n  in ${where}`)
  }
  throw error
}

function createFallback(rules: Record<string, unknown>): Record<string, unknown> {
  warnOnce()
  const fileKey = `runtime#${createCalls++}`
  const out: Record<string, unknown> = {}
  try {
    const compiled = compileStaticRules(rules, { fileKey: fileKey, dev: isDevelopment })
    for (const [key, rule] of Object.entries(rules)) {
      if (typeof rule === 'function') {
        out[key] = createDynamicFallback(rule as (...args: never[]) => object, ruleId(fileKey, key), isDevelopment ? ruleDebugName(fileKey, key) : undefined)
      } else {
        const compiledRule = compiled[key]
        if (compiledRule !== undefined) out[key] = freezeRule(compiledRule)
      }
    }
  } catch (error) {
    rethrow(error, 'css.create')
  }
  return Object.freeze(out)
}

function nextDefinition(kind: string): { fileKey: string; exportName: string } {
  return { fileKey: 'runtime', exportName: `${kind}#${definitionCalls++}` }
}

/**
 * The `css` object of the native entry when no compiler ran. `create` compiles at run time;
 * the definition functions compile with ids from the order of calls.
 */
export const fallbackCss = {
  create: (rules: Record<string, unknown>) => createFallback(rules),
  defineVars: (vars: unknown) => {
    warnOnce()
    try {
      return compileVars(vars, { ...nextDefinition('vars'), dev: isDevelopment })
    } catch (error) {
      return rethrow(error, 'css.defineVars')
    }
  },
  defineConsts: (consts: unknown) => {
    try {
      return compileConsts(consts, { ...nextDefinition('consts'), dev: isDevelopment })
    } catch (error) {
      return rethrow(error, 'css.defineConsts')
    }
  },
  createTheme: (vars: unknown, overrides: unknown) => {
    warnOnce()
    try {
      return compileTheme(vars, overrides, { ...nextDefinition('theme'), dev: isDevelopment })
    } catch (error) {
      return rethrow(error, 'css.createTheme')
    }
  },
  keyframes: (frames: unknown) => {
    warnOnce()
    try {
      return compileKeyframes(frames, { ...nextDefinition('keyframes'), dev: isDevelopment })
    } catch (error) {
      return rethrow(error, 'css.keyframes')
    }
  },
  firstThatWorks: (...values: unknown[]) => new FirstThatWorks(values),
} as unknown as Css

