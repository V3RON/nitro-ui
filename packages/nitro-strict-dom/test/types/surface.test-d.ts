/**
 * The hand-written types and the tables of `src/shared` name the same things. Adding an element,
 * an event or a style property to one and not the other fails here.
 */
import type {
  ALIAS_TABLE,
  ARIA_TABLE,
  ATTRIBUTE_TABLE,
  ELEMENT_TABLE,
  EVENT_TABLE,
  MEMBER_TABLE,
  SHORTHAND_TABLE,
  SLOT_TABLE,
} from 'nitro-strict-dom/shared'
import type {
  AriaProps,
  BubblingEventProps,
  CaptureProps,
  FieldEventProps,
  FormEventProps,
  Html,
  ImageEventProps,
  NonBubblingEventProps,
  StrictBaseElement,
  StrictElement,
  StrictImageElement,
  StrictInputElement,
  StyleObject,
} from 'nitro-strict-dom'
import type { AnchorProps, BaseProps, ButtonProps, FormProps, ImageProps, InputProps, LabelProps, TextAreaProps } from '../../src/types/html'
import type { Equal, Expect } from './helpers'

type SlotNames = (typeof SLOT_TABLE)[number]['name']
type ShorthandNames = (typeof SHORTHAND_TABLE)[number]['name']
type AliasNames = keyof typeof ALIAS_TABLE
type Tags = (typeof ELEMENT_TABLE)[number]['tag']

// Style properties: slots, shorthands and aliases, nothing else
type _StyleProperties = Expect<Equal<keyof StyleObject, SlotNames | ShorthandNames | AliasNames>>

// Elements
type _Elements = Expect<Equal<keyof Html, Tags>>

// Events
type EventProps = (typeof EVENT_TABLE)[number]
type BubblingProps = Extract<EventProps, { readonly bubbles: true }>['prop']
type _Bubbling = Expect<
  Equal<
    keyof BubblingEventProps | keyof FieldEventProps | keyof FormEventProps,
    Extract<BubblingProps, string>
  >
>
type _Capture = Expect<Equal<keyof CaptureProps<BubblingEventProps>, `${keyof BubblingEventProps}Capture`>>
type NonBubblingProps = Extract<EventProps, { readonly bubbles: false }>['prop']
type _NonBubbling = Expect<Equal<keyof NonBubblingEventProps | keyof ImageEventProps, NonBubblingProps>>

// Attributes: every table name is a prop of some element, and every aria name is in AriaProps
type _Aria = Expect<Equal<keyof AriaProps, (typeof ARIA_TABLE)[number]['name']>>
type AllProps = keyof (BaseProps & AnchorProps & ButtonProps & LabelProps & FormProps & InputProps & TextAreaProps & ImageProps)
type TableAttributes = Exclude<(typeof ATTRIBUTE_TABLE)[number]['name'], 'data-*'>
type _Attributes = Expect<Equal<Extract<TableAttributes, AllProps>, TableAttributes>>
type PropsNotInTables = Exclude<
  AllProps,
  TableAttributes | (typeof ARIA_TABLE)[number]['name'] | EventProps['prop'] | `${BubblingProps}Capture` | 'style' | 'children' | 'ref'
>
type _NoStrayProps = Expect<Equal<PropsNotInTables, never>>

// Instance members: every table member exists on the type it names, and `nativeView` does not
type MemberEntry = (typeof MEMBER_TABLE)[number]
type _ElementMembers = Expect<Equal<Extract<MemberEntry, { readonly on: 'element' }>['name'] extends keyof StrictElement ? true : false, true>>
type _InputMembers = Expect<Equal<Extract<MemberEntry, { readonly on: 'input' }>['name'] extends keyof StrictInputElement ? true : false, true>>
type _ImageMembers = Expect<Equal<Extract<MemberEntry, { readonly on: 'img' }>['name'] extends keyof StrictImageElement ? true : false, true>>
type _NoNativeView = Expect<Equal<'nativeView' extends keyof StrictElement ? true : false, false>>
type _BaseSubset = Expect<Equal<StrictElement extends StrictBaseElement ? true : false, true>>

export type {
  _StyleProperties,
  _Elements,
  _Bubbling,
  _Capture,
  _NonBubbling,
  _Aria,
  _Attributes,
  _NoStrayProps,
  _ElementMembers,
  _InputMembers,
  _ImageMembers,
  _NoNativeView,
  _BaseSubset,
}
