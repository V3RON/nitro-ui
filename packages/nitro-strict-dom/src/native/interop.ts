/**
 * `nitro-strict-dom/native`: native-only interop. Importing it on the web fails to resolve, which
 * is a build error (spec 01, "Package shape").
 */
import type { StrictElement } from '../types/element'
import type { ElementTag } from '../shared/elements'
import { notImplemented } from '../stubs'

/** A `StrictElement` on native. `nativeView` is the NitroUI view, for imperative NitroUI APIs (spec 17). Typed per element kind by milestone 17. */
export interface NativeStrictElement extends StrictElement {
  readonly nativeView: unknown
}

/** What `defineElement` takes (spec 05, "Registration seam for new elements"). Refined by milestone 05. */
export interface ElementDefinition {
  readonly host: string
  readonly factory: unknown
  readonly propSetters: unknown
  readonly allowedProps: readonly string[]
  readonly defaultRole?: string
}

/** Registers a new element (`svg`, a tier 2 element, a third-party element). */
export function defineElement(tag: ElementTag | (string & {}), definition: ElementDefinition): never {
  return notImplemented(`defineElement('${tag}', ${definition.host})`, '05')
}
