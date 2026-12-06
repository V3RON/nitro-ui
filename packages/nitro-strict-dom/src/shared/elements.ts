/**
 * The v1 element, attribute, event and instance member lists, as data.
 *
 * The prop and member *types* are hand-written in `src/types`; `test/types/surface.test-d.ts`
 * proves that they and these lists name the same things. `support.ts` turns these lists into
 * `support.json` entries.
 */

export type ElementKind = 'box' | 'text' | 'replaced'
export type HostType = 'dom.box' | 'dom.text' | 'dom.img' | 'dom.input' | 'dom.textarea'

export interface ElementDef<T extends string = string> {
  readonly tag: T
  /** Box elements are flex containers, text elements hold inline content, replaced elements have an intrinsic size. */
  readonly kind: ElementKind
  /** The native backing. A text element nested in another text element is a `dom.run` instead (spec 09). */
  readonly host: HostType
  /** The implicit ARIA role, or null (spec 05, spec 13). */
  readonly role: string | null
}

function box<const T extends string>(tag: T, role: string | null = null): ElementDef<T> {
  return { tag: tag, kind: 'box', host: 'dom.box', role: role }
}
function text<const T extends string>(tag: T, role: string | null = null): ElementDef<T> {
  return { tag: tag, kind: 'text', host: 'dom.text', role: role }
}

/** Tier 1 of spec 05. A tag outside this list is a type error and a build error. */
export const ELEMENT_TABLE = [
  box('div'),
  box('section', 'region'),
  box('article', 'article'),
  box('main', 'main'),
  box('nav', 'navigation'),
  box('header', 'banner'),
  box('footer', 'contentinfo'),
  box('aside', 'complementary'),
  box('ul', 'list'),
  box('ol', 'list'),
  box('li', 'listitem'),
  box('form', 'form'),
  box('fieldset', 'group'),
  box('button', 'button'),
  box('hr', 'separator'),
  text('p', 'paragraph'),
  text('blockquote', 'paragraph'),
  text('pre', 'paragraph'),
  text('h1', 'heading'),
  text('h2', 'heading'),
  text('h3', 'heading'),
  text('h4', 'heading'),
  text('h5', 'heading'),
  text('h6', 'heading'),
  text('span'),
  text('strong'),
  text('b'),
  text('em'),
  text('i'),
  text('u'),
  text('s'),
  text('code'),
  text('kbd'),
  text('mark'),
  text('sub'),
  text('sup'),
  text('del'),
  text('ins'),
  text('bdi'),
  text('bdo'),
  text('a', 'link'),
  text('label'),
  text('br'),
  { tag: 'img', kind: 'replaced', host: 'dom.img', role: 'img' },
  { tag: 'input', kind: 'replaced', host: 'dom.input', role: 'textbox' },
  { tag: 'textarea', kind: 'replaced', host: 'dom.textarea', role: 'textbox' },
] as const satisfies readonly ElementDef[]

export type ElementTag = (typeof ELEMENT_TABLE)[number]['tag']

/** After v1: a type error and a build error today (spec 05). */
export const TIER_2_TAGS = [
  'select',
  'option',
  'optgroup',
  'dialog',
  'progress',
  'details',
  'summary',
  'table',
  'video',
  'audio',
  'svg',
  'canvas',
  'iframe',
] as const

//#region events

export interface EventDef<N extends string = string, B extends boolean = boolean> {
  /** The prop name, `onClick`. */
  readonly prop: N
  /** The event type, `click`. */
  readonly type: string
  readonly bubbles: B
  /** The tags that take the prop: `all`, or a list. */
  readonly on: 'all' | readonly string[]
  readonly spec: string
}

function event<const N extends string, const B extends boolean>(
  prop: N,
  type: string,
  bubbles: B,
  spec: string,
  on: 'all' | readonly string[] = 'all',
): EventDef<N, B> {
  return { prop: prop, type: type, bubbles: bubbles, on: on, spec: spec }
}

const FIELDS = ['input', 'textarea'] as const

export const EVENT_TABLE = [
  event('onPointerDown', 'pointerdown', true, '10'),
  event('onPointerMove', 'pointermove', true, '10'),
  event('onPointerUp', 'pointerup', true, '10'),
  event('onPointerCancel', 'pointercancel', true, '10'),
  event('onPointerEnter', 'pointerenter', false, '10'),
  event('onPointerLeave', 'pointerleave', false, '10'),
  event('onPointerOver', 'pointerover', true, '10'),
  event('onPointerOut', 'pointerout', true, '10'),
  event('onGotPointerCapture', 'gotpointercapture', true, '10'),
  event('onLostPointerCapture', 'lostpointercapture', true, '10'),
  event('onClick', 'click', true, '10'),
  event('onContextMenu', 'contextmenu', true, '10'),
  event('onFocus', 'focus', false, '14'),
  event('onBlur', 'blur', false, '14'),
  event('onFocusIn', 'focusin', true, '14'),
  event('onFocusOut', 'focusout', true, '14'),
  event('onKeyDown', 'keydown', true, '14'),
  event('onKeyUp', 'keyup', true, '14'),
  event('onInput', 'input', true, '14', FIELDS),
  event('onChange', 'change', true, '14', FIELDS),
  event('onBeforeInput', 'beforeinput', true, '14', FIELDS),
  event('onSelect', 'select', true, '14', FIELDS),
  event('onCompositionStart', 'compositionstart', true, '14', FIELDS),
  event('onCompositionEnd', 'compositionend', true, '14', FIELDS),
  event('onSubmit', 'submit', true, '14', ['form']),
  event('onReset', 'reset', true, '14', ['form']),
  event('onScroll', 'scroll', false, '16'),
  event('onScrollEnd', 'scrollend', false, '16'),
  event('onLoad', 'load', false, '15', ['img']),
  event('onError', 'error', false, '15', ['img']),
  event('onTransitionEnd', 'transitionend', true, '12'),
  event('onTransitionCancel', 'transitioncancel', true, '12'),
  event('onAnimationStart', 'animationstart', true, '12'),
  event('onAnimationEnd', 'animationend', true, '12'),
  event('onAnimationIteration', 'animationiteration', true, '12'),
] as const satisfies readonly EventDef[]

export type EventProp = (typeof EVENT_TABLE)[number]['prop']

//#endregion

//#region attributes

export interface AttributeDef<N extends string = string> {
  readonly name: N
  /** `all`, or the tags that take it. */
  readonly on: 'all' | readonly string[]
  readonly spec: string
}

function attribute<const N extends string>(name: N, spec: string, on: 'all' | readonly string[] = 'all'): AttributeDef<N> {
  return { name: name, on: on, spec: spec }
}

/** Props that are not events, `style`, `children` or `ref`. `aria-*` are in `ARIA_TABLE`. */
export const ATTRIBUTE_TABLE = [
  attribute('id', '05'),
  attribute('hidden', '05'),
  attribute('dir', '05'),
  attribute('lang', '05'),
  attribute('tabIndex', '05'),
  attribute('inert', '05'),
  attribute('role', '13'),
  attribute('data-testid', '05'),
  attribute('data-*', '05'),
  attribute('nativeProps', '05'),
  attribute('suppressHydrationWarning', '05'),
  attribute('elementTiming', '05'),
  attribute('href', '05', ['a']),
  attribute('target', '05', ['a']),
  attribute('rel', '05', ['a']),
  attribute('download', '05', ['a']),
  attribute('referrerPolicy', '15', ['a', 'img']),
  attribute('for', '14', ['label']),
  attribute('type', '14', ['button', 'input']),
  attribute('disabled', '14', ['button', 'input', 'textarea']),
  attribute('name', '14', FIELDS),
  attribute('value', '14', FIELDS),
  attribute('defaultValue', '14', FIELDS),
  attribute('placeholder', '14', FIELDS),
  attribute('readOnly', '14', FIELDS),
  attribute('required', '14', FIELDS),
  attribute('maxLength', '14', FIELDS),
  attribute('minLength', '14', FIELDS),
  attribute('autoFocus', '14', FIELDS),
  attribute('autoComplete', '14', FIELDS),
  attribute('autoCapitalize', '14', FIELDS),
  attribute('autoCorrect', '14', FIELDS),
  attribute('spellCheck', '14', FIELDS),
  attribute('inputMode', '14', FIELDS),
  attribute('enterKeyHint', '14', FIELDS),
  attribute('rows', '14', ['textarea']),
  attribute('src', '15', ['img']),
  attribute('srcSet', '15', ['img']),
  attribute('alt', '15', ['img']),
  attribute('width', '15', ['img']),
  attribute('height', '15', ['img']),
  attribute('loading', '15', ['img']),
  attribute('decoding', '15', ['img']),
  attribute('fetchPriority', '15', ['img']),
  attribute('crossOrigin', '15', ['img']),
] as const satisfies readonly AttributeDef[]

export type AttributeName = (typeof ATTRIBUTE_TABLE)[number]['name']

/** Spec 13. `ignored` ones are accepted and have no effect on native. */
export interface AriaDef<N extends string = string> {
  readonly name: N
  readonly ignoredOnNative: boolean
}

function aria<const N extends string>(name: N, ignoredOnNative = false): AriaDef<N> {
  return { name: name, ignoredOnNative: ignoredOnNative }
}

export const ARIA_TABLE = [
  aria('aria-label'),
  aria('aria-labelledby'),
  aria('aria-describedby'),
  aria('aria-description'),
  aria('aria-disabled'),
  aria('aria-checked'),
  aria('aria-selected'),
  aria('aria-expanded'),
  aria('aria-pressed'),
  aria('aria-busy'),
  aria('aria-current'),
  aria('aria-invalid'),
  aria('aria-required'),
  aria('aria-readonly'),
  aria('aria-valuemin'),
  aria('aria-valuemax'),
  aria('aria-valuenow'),
  aria('aria-valuetext'),
  aria('aria-level'),
  aria('aria-posinset'),
  aria('aria-setsize'),
  aria('aria-modal'),
  aria('aria-hidden'),
  aria('aria-live'),
  aria('aria-atomic'),
  aria('aria-controls', true),
  aria('aria-owns', true),
  aria('aria-flowto', true),
  aria('aria-activedescendant', true),
] as const satisfies readonly AriaDef[]

export type AriaName = (typeof ARIA_TABLE)[number]['name']

//#endregion

//#region instance members

export type MemberOwner = 'element' | 'input' | 'img'

export interface MemberDef<N extends string = string, O extends MemberOwner = MemberOwner> {
  readonly name: N
  /** `element` members are on every `StrictElement`; the others only on the element type named. */
  readonly on: O
  readonly spec: string
}

function member<const N extends string>(name: N, spec: string): MemberDef<N, 'element'>
function member<const N extends string, const O extends MemberOwner>(name: N, spec: string, on: O): MemberDef<N, O>
function member(name: string, spec: string, on: MemberOwner = 'element'): MemberDef {
  return { name: name, on: on, spec: spec }
}

/** Spec 17, with the members 14, 15 and 16 add. `nativeView` is native only and is not on `StrictElement`. */
export const MEMBER_TABLE = [
  member('id', '17'),
  member('tagName', '17'),
  member('nodeName', '17'),
  member('nodeType', '17'),
  member('dataset', '17'),
  member('parentElement', '17'),
  member('parentNode', '17'),
  member('children', '17'),
  member('childElementCount', '17'),
  member('firstElementChild', '17'),
  member('lastElementChild', '17'),
  member('nextElementSibling', '17'),
  member('previousElementSibling', '17'),
  member('contains', '17'),
  member('isConnected', '17'),
  member('getRootNode', '17'),
  member('compareDocumentPosition', '17'),
  member('textContent', '17'),
  member('getBoundingClientRect', '17'),
  member('getClientRects', '17'),
  member('offsetWidth', '17'),
  member('offsetHeight', '17'),
  member('offsetTop', '17'),
  member('offsetLeft', '17'),
  member('offsetParent', '17'),
  member('clientWidth', '17'),
  member('clientHeight', '17'),
  member('clientTop', '17'),
  member('clientLeft', '17'),
  member('scrollTop', '16'),
  member('scrollLeft', '16'),
  member('scrollWidth', '16'),
  member('scrollHeight', '16'),
  member('scrollTo', '16'),
  member('scrollBy', '16'),
  member('scrollIntoView', '16'),
  member('focus', '14'),
  member('blur', '14'),
  member('addEventListener', '17'),
  member('removeEventListener', '17'),
  member('dispatchEvent', '17'),
  member('setPointerCapture', '17'),
  member('releasePointerCapture', '17'),
  member('hasPointerCapture', '17'),
  member('value', '14', 'input'),
  member('select', '14', 'input'),
  member('selectionStart', '14', 'input'),
  member('selectionEnd', '14', 'input'),
  member('setSelectionRange', '14', 'input'),
  member('disabled', '14', 'input'),
  member('complete', '15', 'img'),
  member('naturalWidth', '15', 'img'),
  member('naturalHeight', '15', 'img'),
  member('currentSrc', '15', 'img'),
  member('decode', '15', 'img'),
] as const satisfies readonly MemberDef[]

export type MemberName = (typeof MEMBER_TABLE)[number]['name']

/** Members of the root object `getRootNode()` returns, and the globals of spec 17. */
export const ROOT_MEMBERS = ['activeElement', 'getElementById', 'defaultView'] as const
export const WINDOW_MEMBERS = ['matchMedia', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'requestAnimationFrame'] as const

//#endregion
