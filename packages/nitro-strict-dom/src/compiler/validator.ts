/**
 * `nitro-strict-dom/validator`: the shared validator's entry point for the web build (milestone 06).
 *
 * The Vite plugin of milestone 06 puts `validationPlugin()` first in the array it returns, before
 * StyleX's plugin. It runs the same evaluator and the same normalizer as the native plugin on every
 * `css.*` call and fails the build with the same diagnostic (code, message, file, line, column and
 * code frame) for what native cannot express, then leaves the source untouched for StyleX.
 *
 * ```ts
 * import { validationPlugin } from 'nitro-strict-dom/validator'
 * export default function dom() {
 *   return [validationPlugin(), /* ssr settings, token load hook, layer statement *\/, stylex(...)]
 * }
 * ```
 *
 * The plugin must stay before StyleX's: StyleX removes the `css` import and the calls, so a
 * validator that runs after it finds nothing and an unsupported property builds without an
 * error. The plugin checks the order of the resolved plugins in `configResolved` and fails with
 * `NSD3001` when a plugin named like StyleX comes first.
 *
 * This file ships as built JavaScript (`dist/validator.js`) because Node does not strip types under
 * `node_modules`; Bun uses the source through the `bun` export condition.
 */
import { createStylePlugin, type StylePlugin } from './plugin-core'
import { compileStaticRules } from './create'
import { StyleDiagnostic, formatDiagnostic } from './diagnostics'

export { DiagnosticCode, StyleDiagnostic, codeFrame, formatDiagnostic, locationOf } from './diagnostics'
export type { DiagnosticCodeValue, SourceLocation } from './diagnostics'
export type { StylePlugin, PluginContext } from './plugin-core'

export interface ValidationPluginOptions {
  /** The project root. Default: Vite's `root`. */
  readonly root?: string
  /** Default `development`. Only decides whether debug names are produced, which validation does not use. */
  readonly mode?: 'development' | 'production'
}

/** A Rolldown or Vite 8 plugin that validates every `css.*` call and returns `null` (the source is for StyleX). */
export function validationPlugin(options: ValidationPluginOptions = {}): StylePlugin {
  return createStylePlugin({ ...(options.root === undefined ? {} : { root: options.root }), mode: options.mode ?? 'development', target: 'validate' })
}

/**
 * Validates authored rules that are already values (a test, a tool, a build that has no syntax
 * tree): throws an `Error` with the text of the build diagnostic, without a location, when a rule
 * is invalid. The rules are the argument of `css.create`.
 */
export function validateRules(rules: Readonly<Record<string, unknown>>): void {
  try {
    compileStaticRules(rules, { fileKey: 'validate' })
  } catch (error) {
    if (error instanceof StyleDiagnostic) throw new Error(formatDiagnostic(error))
    throw error
  }
}
