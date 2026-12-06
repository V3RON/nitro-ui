import type { ElementTag } from './shared/elements'
import type { Css } from './types/css'
import type { ElementComponent, Html } from './types/html'

/** Thrown by the stubs, until the milestone that implements the call lands. */
export function notImplemented(what: string, milestone: string): never {
  throw new Error(`${what} is not implemented yet in nitro-strict-dom (milestone ${milestone}).`)
}

export interface StubMilestones {
  /** The milestone that implements `html.*` for this target. */
  readonly html: string
  /** The milestone that implements `css.*` for this target. */
  readonly css: string
}

/**
 * The entry points of milestone 01: the public API with the right types, throwing at call time.
 * Importing never throws. Every element is listed so that the compiler checks the list against
 * `Html`, which is derived from the element table.
 */
export function createStubs(milestones: StubMilestones): { html: Html; css: Css } {
  function element<T extends ElementTag>(tag: T): ElementComponent<T> {
    return () => notImplemented(`html.${tag}`, milestones.html)
  }
  const html: Html = {
    div: element('div'),
    section: element('section'),
    article: element('article'),
    main: element('main'),
    nav: element('nav'),
    header: element('header'),
    footer: element('footer'),
    aside: element('aside'),
    ul: element('ul'),
    ol: element('ol'),
    li: element('li'),
    form: element('form'),
    fieldset: element('fieldset'),
    button: element('button'),
    hr: element('hr'),
    p: element('p'),
    blockquote: element('blockquote'),
    pre: element('pre'),
    h1: element('h1'),
    h2: element('h2'),
    h3: element('h3'),
    h4: element('h4'),
    h5: element('h5'),
    h6: element('h6'),
    span: element('span'),
    strong: element('strong'),
    b: element('b'),
    em: element('em'),
    i: element('i'),
    u: element('u'),
    s: element('s'),
    code: element('code'),
    kbd: element('kbd'),
    mark: element('mark'),
    sub: element('sub'),
    sup: element('sup'),
    del: element('del'),
    ins: element('ins'),
    bdi: element('bdi'),
    bdo: element('bdo'),
    a: element('a'),
    label: element('label'),
    br: element('br'),
    img: element('img'),
    input: element('input'),
    textarea: element('textarea'),
  }
  const css: Css = {
    create: () => notImplemented('css.create', milestones.css),
    defineVars: () => notImplemented('css.defineVars', milestones.css),
    defineConsts: () => notImplemented('css.defineConsts', milestones.css),
    createTheme: () => notImplemented('css.createTheme', milestones.css),
    keyframes: () => notImplemented('css.keyframes', milestones.css),
    firstThatWorks: () => notImplemented('css.firstThatWorks', milestones.css),
  }
  return { html: html, css: css }
}
