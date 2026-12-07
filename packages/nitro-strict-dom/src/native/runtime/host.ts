import type { ReactNode } from 'react'
import * as renderer from 'nitro-ui-renderer'
import { Application, addPreLayoutCallback, addRootSizeCallback, registerView, type HostLifecycle, type ViewRef } from 'nitro-ui-renderer'
import { ELEMENT_TABLE } from '../../shared/elements'
import { HIDDEN_BY_REACT, setHiddenReason } from './apply'
import { lookups, linkChild, unlinkChild } from './ancestors'
import { DomElement, type DomView } from './element'
import { ENVIRONMENT_FLAGS, flushDirty, markDirty, registerEnvironmentUser, reviveExpired, setColorScheme, setViewportSize, unregisterEnvironmentUser } from './flush'
import { declaredFlags, sameStyle, stats, type StyleInput } from './style'
import { tagRuleOf } from './tags'

/**
 * The host types of the box elements. One host type per tag, the host string being the element:
 * `html.div` is the string `dom.box:div`, so `<html.div>` is a host fiber with no component above it
 * (spec 04, acceptance 1). A hidden `tag` prop was the alternative, and it cannot work without a
 * wrapper component that adds the prop, which is what the design avoids; the cost of a string per
 * tag is a registry entry each, 15 for the box elements, all sharing one set of callbacks.
 */

export interface DomBoxProps {
  style?: StyleInput
  children?: ReactNode
}

//#region element creation and the style setter

type AnyView = DomView & { domElement?: DomElement }

let environmentConnected = false

/**
 * Feeds the environment that media queries read from the OS: the colour scheme now and when it changes. The size of the root
 * comes from the renderer at the end of each commit and before the layout pass of a size change (`addRootSizeCallback`).
 * Done once, with the first element, because the OS cannot be asked before an app has a window (iOS throws).
 */
function connectEnvironment(): void {
  if (environmentConnected) return
  environmentConnected = true
  try {
    // A namespace read, so that an environment that does not have it (the host-side tests) gets `undefined`.
    const appearance: typeof renderer.Appearance | undefined = renderer.Appearance
    if (appearance === undefined) return
    setColorScheme(appearance.getColorScheme() === 'dark' ? 1 : 0)
    appearance.addOnColorSchemeChangedListener((scheme) => {
      setColorScheme(scheme === 'dark' ? 1 : 0)
    })
  } catch {
    // No window yet, or no appearance in this environment: the scheme stays light.
  }
}

/** Pixels per point of the screen, read once. 0 until it could be read. */
let displayScale = 0

function readDisplayScale(): number {
  try {
    displayScale = Application.displayScale || 0
  } catch {
    // Not available yet: the next element asks again.
  }
  return displayScale
}

function createElementView(tag: number): DomView {
  connectEnvironment()
  const view: DomView = Application.createView()
  const node = nitroLayout.NLNodeFromHandle(view.layoutNodePtr)
  // What makes a DOM node lay out as in a browser (spec 07, findings 20 and 21), both per node: an
  // auto size on the parent's main axis is the content's, and layout rounds to the screen's pixels.
  nitroLayout.NLSetWebSizing(node, true)
  const scale = displayScale !== 0 ? displayScale : readDisplayScale()
  if (scale !== 0) nitroLayout.NLSetScale(node, scale)
  const element = new DomElement(view, node, tag)
  view.domElement = element
  element.flags = tagRuleOf(tag)?.flags ?? 0
  // A tag with a default rule needs a flush even without a `style` prop.
  if (tagRuleOf(tag) !== null) markDirty(element)
  if (liveElements !== null) liveElements.set(element.id, element)
  return view
}

/**
 * Elements created and not yet deleted, by id. Only kept in development, for the lifecycle tests.
 * It stands for a global structure filled at creation, which is what leaks: see `registered`.
 */
export const liveElements: Map<number, DomElement> | null = __DEV__ ? new Map() : null

/** Keeps the environment registry in step with an element that is live: it is registered exactly while its style reads the environment. */
function updateRegistration(element: DomElement): void {
  if ((element.flags & ENVIRONMENT_FLAGS) !== 0) registerEnvironmentUser(element)
  else unregisterEnvironmentUser(element)
}

const propSetters = {
  style: (view: DomView, next: StyleInput) => {
    const element = view.domElement
    if (element === undefined) return
    stats.styleSets += 1
    // A dynamic rule is a new object per call. It is the same style as the last call when its
    // function and arguments are, and then nothing at all happens: no merge, no resolve, no write.
    if (sameStyle(element.declared, next)) {
      stats.styleSame += 1
      return
    }
    element.declared = next
    element.flags = declaredFlags(next) | (tagRuleOf(element.tag)?.flags ?? 0)
    // Without `rendering` this runs in a commit (`commitUpdate`): the element is live, so its registration follows its style.
    if (!element.rendering) updateRegistration(element)
    markDirty(element)
  },
}

//#endregion

//#region lifecycle

const lifecycle: HostLifecycle<DomView> = {
  attached(parent, child) {
    const element = child.domElement
    if (element === undefined) return
    const parentElement = (parent as AnyView).domElement
    if (parentElement === undefined) {
      // A foreign parent, such as a `View` or a container root. The ancestor is looked up when it is first needed.
      if (element.parent !== null) unlinkChild(element)
      element.parentPending = true
      element.foreignParent = parent
    } else if (element.parent !== parentElement) {
      if (element.parent !== null) unlinkChild(element)
      element.parentPending = false
      element.foreignParent = null
      linkChild(parentElement, element)
    }
    if (element.expired) reviveExpired(element)
  },
  detached(child) {
    const element = child.domElement
    if (element === undefined) return
    unlinkChild(element)
    element.parentPending = false
    element.foreignParent = null
    element.final = false
  },
  needsMounted(instance) {
    const element = instance.domElement
    if (element === undefined) return false
    // From here on, a style set comes from a commit.
    element.rendering = false
    // Elements that read nothing of the environment register nothing, so they skip the commit-time call.
    // One that gets such a style later registers from the style setter.
    return (element.flags & ENVIRONMENT_FLAGS) !== 0
  },
  mounted(instance) {
    const element = instance.domElement
    if (element !== undefined) updateRegistration(element)
  },
  deleted(instance) {
    const element = instance.domElement
    if (element === undefined) return
    element.deleted = true
    unlinkChild(element)
    unregisterEnvironmentUser(element)
    if (liveElements !== null) liveElements.delete(element.id)
  },
  publicInstance(instance) {
    return instance.domElement ?? instance
  },
  hidden(instance, hidden) {
    const element = instance.domElement
    if (element !== undefined) setHiddenReason(element, HIDDEN_BY_REACT, hidden)
  },
  afterUpdateInFlush: true,
}

//#endregion

//#region registration

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    'dom.box:div': { view: ViewRef; props: DomBoxProps }
    'dom.box:section': { view: ViewRef; props: DomBoxProps }
    'dom.box:article': { view: ViewRef; props: DomBoxProps }
    'dom.box:main': { view: ViewRef; props: DomBoxProps }
    'dom.box:nav': { view: ViewRef; props: DomBoxProps }
    'dom.box:header': { view: ViewRef; props: DomBoxProps }
    'dom.box:footer': { view: ViewRef; props: DomBoxProps }
    'dom.box:aside': { view: ViewRef; props: DomBoxProps }
    'dom.box:ul': { view: ViewRef; props: DomBoxProps }
    'dom.box:ol': { view: ViewRef; props: DomBoxProps }
    'dom.box:li': { view: ViewRef; props: DomBoxProps }
    'dom.box:form': { view: ViewRef; props: DomBoxProps }
    'dom.box:fieldset': { view: ViewRef; props: DomBoxProps }
    'dom.box:button': { view: ViewRef; props: DomBoxProps }
    'dom.box:hr': { view: ViewRef; props: DomBoxProps }
  }
}

/** The host string of every box element, by tag. `html.div` is `boxHostTypes.div`. */
export const boxHostTypes: Record<string, string> = {}

function register<const Type extends keyof BoxTypes>(type: Type, tag: number): void {
  registerView(type, () => createElementView(tag), propSetters, lifecycle)
  boxHostTypes[type.slice('dom.box:'.length)] = type
}
const BOX_TYPE_SET: Record<string, true> = {
  'dom.box:div': true,
  'dom.box:section': true,
  'dom.box:article': true,
  'dom.box:main': true,
  'dom.box:nav': true,
  'dom.box:header': true,
  'dom.box:footer': true,
  'dom.box:aside': true,
  'dom.box:ul': true,
  'dom.box:ol': true,
  'dom.box:li': true,
  'dom.box:form': true,
  'dom.box:fieldset': true,
  'dom.box:button': true,
  'dom.box:hr': true,
}
type BoxTypes = {
  'dom.box:div': true
  'dom.box:section': true
  'dom.box:article': true
  'dom.box:main': true
  'dom.box:nav': true
  'dom.box:header': true
  'dom.box:footer': true
  'dom.box:aside': true
  'dom.box:ul': true
  'dom.box:ol': true
  'dom.box:li': true
  'dom.box:form': true
  'dom.box:fieldset': true
  'dom.box:button': true
  'dom.box:hr': true
}

ELEMENT_TABLE.forEach((entry, index) => {
  if (entry.kind !== 'box') return
  const type = `dom.box:${entry.tag}`
  if (type in BOX_TYPE_SET) register(type as keyof BoxTypes, index)
})

// Every renderer runs this at the end of a commit, before it solves layout, and tells us the size of its root before that.
addPreLayoutCallback(flushDirty)
addRootSizeCallback(setViewportSize)

//#endregion

export { lookups }
