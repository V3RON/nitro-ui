import { ARIA_TABLE, ATTRIBUTE_TABLE, ELEMENT_TABLE, EVENT_TABLE, MEMBER_TABLE } from './elements'
import { ALIAS_TABLE, SHORTHAND_TABLE, SLOT_TABLE, type SlotEntry } from './properties'

/**
 * `support.json`: every property, value group, element, attribute, event and instance member of
 * the v1 surface, with a status per platform. Milestone 02's harness derives the statuses from
 * fixtures and writes the same file. The schema is `support.schema.json`.
 *
 * This module builds the *keys*, from the tables, and the starting statuses. `bun run generate`
 * merges them into the committed file: it adds entries for new keys as `planned`, drops entries
 * whose key is gone, and keeps the statuses and notes of the keys that remain.
 */

export type SupportKind = 'property' | 'value' | 'element' | 'attribute' | 'event' | 'member'
export type SupportStatus = 'supported' | 'partial' | 'unsupported' | 'planned'
export type SupportPlatform = 'web' | 'ios' | 'android'

export interface SupportEntry {
  web: SupportStatus
  ios: SupportStatus
  android: SupportStatus
  /** The spec that defines the feature: `07`. */
  spec: string
  notes?: string
}

export interface SupportFile {
  version: 1
  entries: Record<string, SupportEntry>
}

export const SUPPORT_KINDS: readonly SupportKind[] = ['property', 'value', 'element', 'attribute', 'event', 'member']
export const SUPPORT_STATUSES: readonly SupportStatus[] = ['supported', 'partial', 'unsupported', 'planned']

export function supportKey(kind: SupportKind, name: string): string {
  return `${kind}:${name}`
}

//#region the keys

function propertySpec(entry: SlotEntry): string {
  switch (entry.name) {
    case 'zIndex':
      return '07'
    case 'objectFit':
      return '15'
    case 'caretColor':
      return '14'
    case 'cursor':
      return '08'
    case 'scrollbarWidth':
    case 'overscrollBehavior':
      return '16'
    default:
  }
  if (entry.name.startsWith('transition') || entry.name.startsWith('animation')) return '12'
  switch (entry.kind) {
    case 'layout':
      return '07'
    case 'paint':
      return '08'
    case 'text':
      return '09'
    case 'other':
      return '08'
  }
}

/**
 * Value groups: parts of the value grammar that a property list cannot show. Names use `/`
 * between a family and a member, because the key's own `:` separates the kind.
 */
export const VALUE_GROUPS: readonly { readonly name: string; readonly spec: string }[] = [
  ...['px', '%', 'rem', 'em', 'vw', 'vh', 'vmin', 'vmax'].map((unit) => ({ name: `unit/${unit}`, spec: '01' })),
  { name: 'keyword/auto', spec: '07' },
  { name: 'keyword/max-content', spec: '07' },
  { name: 'keyword/fit-content', spec: '07' },
  { name: 'calc', spec: '07' },
  { name: 'color/hex', spec: '01' },
  { name: 'color/rgb', spec: '01' },
  { name: 'color/hsl', spec: '01' },
  { name: 'color/named', spec: '01' },
  { name: 'color/transparent', spec: '01' },
  { name: 'color/currentcolor', spec: '01' },
  { name: 'gradient/linear', spec: '08' },
  { name: 'shadow/inset', spec: '08' },
  { name: 'transform/2d', spec: '08' },
  { name: 'position/fixed', spec: '07' },
  { name: 'position/sticky', spec: '16' },
  { name: 'variables', spec: '11' },
  { name: 'themes', spec: '11' },
  { name: 'consts', spec: '03' },
  { name: 'dynamic-rules', spec: '03' },
  { name: 'first-that-works', spec: '03' },
  { name: 'keyframes', spec: '12' },
  { name: 'condition/:hover', spec: '11' },
  { name: 'condition/:active', spec: '11' },
  { name: 'condition/:focus', spec: '11' },
  { name: 'condition/:focus-visible', spec: '11' },
  { name: 'condition/:focus-within', spec: '11' },
  { name: 'condition/:disabled', spec: '11' },
  { name: 'condition/::placeholder', spec: '11' },
  { name: 'condition/nesting', spec: '11' },
  { name: 'media/width', spec: '11' },
  { name: 'media/height', spec: '11' },
  { name: 'media/orientation', spec: '11' },
  { name: 'media/aspect-ratio', spec: '11' },
  { name: 'media/prefers-color-scheme', spec: '11' },
  { name: 'media/prefers-reduced-motion', spec: '11' },
  { name: 'media/hover', spec: '11' },
  { name: 'media/pointer', spec: '11' },
]

interface Planned {
  readonly spec: string
}

function plannedKeys(): Map<string, Planned> {
  const keys = new Map<string, Planned>()
  for (const entry of SLOT_TABLE) keys.set(supportKey('property', entry.name), { spec: propertySpec(entry) })
  for (const entry of SHORTHAND_TABLE) {
    const first = SLOT_TABLE.find((slot) => slot.name === entry.slots[0])
    keys.set(supportKey('property', entry.name), { spec: first === undefined ? '07' : propertySpec(first) })
  }
  for (const [alias, target] of Object.entries(ALIAS_TABLE)) {
    const slot = SLOT_TABLE.find((entry) => entry.name === target)
    keys.set(supportKey('property', alias), { spec: slot === undefined ? '07' : propertySpec(slot) })
  }
  for (const entry of VALUE_GROUPS) keys.set(supportKey('value', entry.name), { spec: entry.spec })
  for (const entry of ELEMENT_TABLE) keys.set(supportKey('element', entry.tag), { spec: '05' })
  for (const entry of ATTRIBUTE_TABLE) keys.set(supportKey('attribute', entry.name), { spec: entry.spec })
  for (const entry of ARIA_TABLE) keys.set(supportKey('attribute', entry.name), { spec: '13' })
  for (const entry of EVENT_TABLE) {
    keys.set(supportKey('event', entry.prop), { spec: entry.spec })
    if (entry.bubbles) keys.set(supportKey('event', `${entry.prop}Capture`), { spec: entry.spec })
  }
  for (const entry of MEMBER_TABLE) keys.set(supportKey('member', entry.name), { spec: entry.spec })
  keys.set(supportKey('member', 'nativeView'), { spec: '17' })
  return keys
}

//#endregion

//#region known differences

interface KnownDifference {
  readonly ios?: SupportStatus
  readonly android?: SupportStatus
  readonly web?: SupportStatus
  readonly notes: string
}

const BOTH: { ios: SupportStatus; android: SupportStatus } = { ios: 'partial', android: 'partial' }

/**
 * Differences the specs already record. They start as `partial` on the platforms they affect, with
 * a note that names the finding. The web is the reference and starts as `planned` like the rest.
 */
function knownDifferences(): Map<string, KnownDifference> {
  const known = new Map<string, KnownDifference>()
  const add = (names: readonly string[], difference: KnownDifference, kind: SupportKind = 'property'): void => {
    for (const name of names) {
      const key = supportKey(kind, name)
      const previous = known.get(key)
      known.set(key, previous === undefined ? difference : { ...difference, notes: `${previous.notes} ${difference.notes}` })
    }
  }
  add(['justifyContent', 'placeContent'], {
    ...BOTH,
    notes: 'Spec 07 finding 3: with negative free space, space-between, space-around and space-evenly do not fall back as CSS does. Fork patch not written.',
  })
  add(['flexShrink', 'flex'], {
    ...BOTH,
    notes: 'Spec 07 finding 4: shrink is weighted by the border-box base size, not the inner base size. Fork patch decided 2026-12-06, not written.',
  })
  add(['width', 'height', 'inlineSize', 'blockSize'], {
    ...BOTH,
    notes:
      'Spec 07 finding 20: an auto size on a main axis is capped at the parent size (fix adopted 2026-12-06, not shipped). Finding 11: a percent size under a shrink-to-fit parent resolves to 0.',
  })
  add(['minWidth', 'minHeight'], {
    ...BOTH,
    notes: 'Spec 07 finding 17: when min is greater than max the engine applies max (patch tested in spike 01). Finding 11: percent min resolves late or not at all.',
  })
  add(['maxWidth', 'maxHeight'], {
    ...BOTH,
    notes: 'Spec 07 finding 17 (min greater than max) and finding 11 (a percent max is ignored on a child with its own width).',
  })
  add(['aspectRatio'], {
    ...BOTH,
    notes: 'Spec 07 finding 14: aspect-ratio takes precedence over stretch when it yields a definite cross size.',
  })
  add(
    [
      'margin',
      'marginTop',
      'marginRight',
      'marginBottom',
      'marginLeft',
      'marginInline',
      'marginBlock',
      'marginInlineStart',
      'marginInlineEnd',
      'marginBlockStart',
      'marginBlockEnd',
    ],
    {
      ...BOTH,
      notes: 'Spec 07 finding 18: auto margins on an absolutely positioned child are ignored (patch decided, not tried). Finding 11 for percent margins.',
    },
  )
  add(['position'], {
    ...BOTH,
    notes:
      'Spec 07 finding 19: the static position of an absolute child ignores the parent padding. Findings 7 and 8: fixed is implemented by re-parenting, sticky by the scroll view (stretch goal).',
  })
  add(['rowGap', 'gap'], {
    ...BOTH,
    notes: 'Spec 06: a percent row-gap in an auto-height wrapping container is browser-dependent (Chromium and WebKit disagree).',
  })
  add(['alignItems', 'alignSelf'], {
    ...BOTH,
    notes: 'Spec 07 finding 12: baseline alignment of text needs the baseline callback, not ready (spec 09, open question 7).',
  })
  add(['alignContent'], {
    notes: 'Spec 07 finding 5: space-evenly is not offered until the engine gains it. The layout prop did not expose align-content, so only the default was measured in spike 01.',
  })
  add(['zIndex'], {
    ...BOTH,
    notes: 'Spec 07, "z-index": ordering among siblings of one parent only, as if every element with a z-index were a stacking context. translateZ is not z order.',
  })
  add(['overflow', 'overflowX', 'overflowY'], {
    ...BOTH,
    notes: 'Spec 16: percent children of a scroll container, borders, bottom and right on absolute children and centred overflowing content differ from browsers.',
  })
  add(['lineClamp'], {
    ...BOTH,
    notes: 'Spec 09, open question 6: the ellipsis position differs from browsers in some paragraphs.',
  })
  add(['userSelect'], {
    ios: 'partial',
    notes: 'Spec 09: a static label cannot be partially selected on iOS; a selectable paragraph uses a non-editable text view.',
  })
  add(['boxShadow'], {
    android: 'partial',
    notes: 'Spec 08: Android below API 31 has no blurred shadows; the DOM layer degrades to no shadow there.',
  })
  add(['transform'], {
    android: 'partial',
    notes: 'Spec 08, open question 2: skew and matrices that cannot be decomposed need a strategy on Android.',
  })
  add(['position/sticky'], { notes: 'Spec 16: sticky is a stretch goal of the scrolling milestone.' }, 'value')
  add(['aria-controls', 'aria-owns', 'aria-flowto', 'aria-activedescendant'], {
    ...BOTH,
    notes: 'Spec 13: accepted and ignored on native, because the platforms have no equivalent.',
  }, 'attribute')
  add(['suppressHydrationWarning', 'elementTiming'], {
    ...BOTH,
    notes: 'Spec 05: props that exist only for React on the web are accepted and ignored on native.',
  }, 'attribute')
  add(['nativeProps'], {
    web: 'partial',
    notes: 'Spec 05: native only; ignored and stripped on the web.',
  }, 'attribute')
  add(['onContextMenu', 'onContextMenuCapture'], {
    android: 'partial',
    notes: 'Spec 10, open question 5: Android has no native signal for a long press, so the dispatcher needs its own timer.',
  }, 'event')
  add(['onPointerCancel', 'onPointerCancelCapture'], {
    ...BOTH,
    notes: 'Spec 10, open questions 5 and 6: which native takeovers cancel a pointer is not settled.',
  }, 'event')
  add(['onKeyDown', 'onKeyUp', 'onKeyDownCapture', 'onKeyUpCapture'], {
    ...BOTH,
    notes: 'Spec 14: software keyboards report few keys; only Enter, Backspace and hardware keys are reliable.',
  }, 'event')
  add(['onPointerEnter', 'onPointerLeave', 'onPointerOver', 'onPointerOut', 'onPointerOverCapture', 'onPointerOutCapture'], {
    ...BOTH,
    notes: 'Spec 10: hover events need a hover-capable pointer (mouse, pen); touch pointers enter on down and leave on up.',
  }, 'event')
  add(['nativeView'], { web: 'unsupported', notes: 'Spec 17: native only, absent from the web type.' }, 'member')
  return known
}

//#endregion

/** A fresh file: every key `planned` on every platform, except the known differences. */
export function createSupportFile(): SupportFile {
  const known = knownDifferences()
  const entries: Record<string, SupportEntry> = {}
  for (const [key, planned] of plannedKeys()) {
    const difference = known.get(key)
    const entry: SupportEntry = {
      web: difference?.web ?? 'planned',
      ios: difference?.ios ?? 'planned',
      android: difference?.android ?? 'planned',
      spec: planned.spec,
    }
    if (difference !== undefined) entry.notes = difference.notes
    entries[key] = entry
  }
  return { version: 1, entries: entries }
}

/**
 * Adds the keys that are new, removes the ones that are gone, and keeps everything else as it is,
 * so statuses the harness wrote survive.
 */
export function mergeSupportFile(existing: SupportFile | undefined): SupportFile {
  const fresh = createSupportFile()
  if (existing === undefined) return fresh
  const entries: Record<string, SupportEntry> = {}
  for (const [key, entry] of Object.entries(fresh.entries)) {
    entries[key] = existing.entries[key] ?? entry
  }
  return { version: 1, entries: entries }
}
