import type { Css } from '../types/css'

/**
 * `css` on the web is StyleX behind our types (spec 06, "Styles"). Every call is compiled away at
 * build time: `dom()` from `nitro-strict-dom/vite` configures StyleX to treat the named import
 * `css` from this package as its namespace, so none of these functions runs in a working setup.
 *
 * When one does run, the import was not compiled: the plugin is missing, or the call is in a file
 * the plugin does not process, or its arguments are not static. Failing here beats a silent
 * unstyled page.
 */
function uncompiled(name: string): () => never {
  return () => {
    throw new Error(
      `nitro-strict-dom: css.${name}() ran at run time, but it is compiled at build time. ` +
        `Add dom() from 'nitro-strict-dom/vite' to the plugins of vite.config.ts, and call css.${name} at the top level of a module with static arguments.`,
    )
  }
}

export const css: Css = {
  create: uncompiled('create'),
  defineVars: uncompiled('defineVars'),
  defineConsts: uncompiled('defineConsts'),
  createTheme: uncompiled('createTheme'),
  keyframes: uncompiled('keyframes'),
  firstThatWorks: uncompiled('firstThatWorks'),
} as unknown as Css
