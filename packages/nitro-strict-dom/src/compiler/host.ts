/**
 * What the compiler needs from a bundler. Rolldown's plugin context (`this`) satisfies the first
 * three members, and the plugin supplies `readFile`. Nothing here imports a bundler, so the
 * same code runs in NitroUI's bundler (Bun) and in Vite (Node).
 */

/** An ESTree node of oxc's output, as far as the evaluator reads one. */
export interface Node {
  readonly type: string
  readonly start: number
  readonly end: number
  readonly [key: string]: unknown
}

export interface CompilerHost {
  /** `this.parse` of the plugin context. `id` decides the language: `.tsx`, `.ts`, `.jsx`, `.js`. */
  parse(code: string, id: string): Node
  /** `this.resolve`. */
  resolve(source: string, importer: string): Promise<{ readonly id: string; readonly external?: boolean | string } | null>
  /** `this.addWatchFile`: edits to this file invalidate the module being compiled. */
  addWatchFile(id: string): void
  /** The source of a token file, from disk. */
  readFile(id: string): string | Promise<string>
  /** Optional: `this.load`, which puts the token file into the module graph. */
  load?(id: string): Promise<unknown>
}

export interface TransformOptions {
  /** The project root: ids are hashed from paths relative to it. */
  readonly root: string
  /** `development` keeps `debugName`s. */
  readonly mode: 'development' | 'production'
  /** `native` compiles and rewrites, `validate` only checks (the web build hands the source on to StyleX). */
  readonly target: 'native' | 'validate'
}
