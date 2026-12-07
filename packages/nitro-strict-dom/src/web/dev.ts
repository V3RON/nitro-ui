import { ARIA_TABLE, ATTRIBUTE_TABLE, EVENT_TABLE, type ElementTag } from '../shared/elements'

/**
 * Development-only check of the props of an `html.*` element (spec 05, "Development-only
 * validation", and spec 01, "Error policy"). Only the elements module calls it, behind
 * `process.env.NODE_ENV !== 'production'`, so a production bundle drops this file and the tables
 * it reads.
 *
 * It reports; it does not remove the prop. A prop outside the tag's list is a type error, and
 * native ignores it, so the web must not make it work silently in development and differ in
 * production.
 */

const ALWAYS = new Set(['style', 'children', 'ref', 'key'])

/** The props `tag` accepts, from the same tables the types are checked against. */
export function allowedProps(tag: ElementTag): ReadonlySet<string> {
  const names = new Set<string>(ALWAYS)
  for (const entry of ATTRIBUTE_TABLE) {
    const on: 'all' | readonly string[] = entry.on
    if (on === 'all' || on.includes(tag)) names.add(entry.name)
  }
  for (const entry of ARIA_TABLE) names.add(entry.name)
  for (const entry of EVENT_TABLE) {
    const on: 'all' | readonly string[] = entry.on
    if (on === 'all' || on.includes(tag)) {
      names.add(entry.prop)
      names.add(`${entry.prop}Capture`)
    }
  }
  return names
}

const reported = new Set<string>()

/** Returns a function that reports each unknown prop of `tag` once per tag and name. */
export function createPropValidator(tag: ElementTag): (props: Readonly<Record<string, unknown>>) => void {
  const allowed = allowedProps(tag)
  return (props) => {
    for (const name of Object.keys(props)) {
      if (allowed.has(name) || name.startsWith('data-')) continue
      const key = `${tag}:${name}`
      if (reported.has(key)) continue
      reported.add(key)
      console.error(
        `nitro-strict-dom: html.${tag} does not accept the prop \`${name}\`. It is ignored on iOS and Android and reaches the DOM on the web. ` +
          (name === 'className' || name === 'class'
            ? 'Style with css.create and the style prop; for web-only markup use a plain element in a web-only file.'
            : 'See the props of the element in the nitro-strict-dom types.'),
      )
    }
  }
}

/** For tests: forget what was reported. */
export function resetReported(): void {
  reported.clear()
}
