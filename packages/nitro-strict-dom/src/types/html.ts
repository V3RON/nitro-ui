import type { ReactNode, Ref } from 'react'
import type { ElementTag } from '../shared/elements'
import type { AriaProps, AriaRole } from './aria'
import type { StrictElement, StrictImageElement, StrictInputElement, StrictTextAreaElement } from './element'
import type {
  BubblingEventProps,
  CaptureProps,
  FieldEventProps,
  FormEventProps,
  ImageEventProps,
  NonBubblingEventProps,
} from './events'
import type { Styles } from './style'

/**
 * Props for the NitroUI view behind an element, for things the web has no concept of
 * (`gestureRecognizers`, `hitSlop`). Empty here so that the web needs nothing from NitroUI;
 * `nitro-strict-dom/native` augments it with the NitroUI view props minus `layout` and `style`
 * (milestone 05). Ignored and stripped on the web.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NativeProps {}

/** The type of an imported image. A URL string on the web, NitroUI's bundled loader on native. */
export type ImageAsset = string | NativeImageAsset
declare const nativeImageAssetBrand: unique symbol
export interface NativeImageAsset {
  readonly [nativeImageAssetBrand]: true
}

export type EventPropsWithCapture<P> = P & CaptureProps<P>

/** Props of every element (spec 05, 10 and 13). */
export interface BaseProps
  extends AriaProps,
    EventPropsWithCapture<BubblingEventProps>,
    NonBubblingEventProps {
  style?: Styles
  children?: ReactNode
  id?: string
  hidden?: boolean
  dir?: 'ltr' | 'rtl' | 'auto'
  lang?: string
  tabIndex?: 0 | -1
  inert?: boolean
  role?: AriaRole
  'data-testid'?: string
  /** Native only. */
  nativeProps?: NativeProps
  /** Accepted and ignored on native. */
  suppressHydrationWarning?: boolean
  /** Accepted and ignored on native. */
  elementTiming?: string
}

export type ReferrerPolicy =
  | 'no-referrer'
  | 'no-referrer-when-downgrade'
  | 'origin'
  | 'origin-when-cross-origin'
  | 'same-origin'
  | 'strict-origin'
  | 'strict-origin-when-cross-origin'
  | 'unsafe-url'

export interface AnchorProps extends BaseProps {
  href?: string
  target?: '_self' | '_blank' | '_parent' | '_top'
  rel?: string
  download?: string
  referrerPolicy?: ReferrerPolicy
}

export interface ButtonProps extends BaseProps {
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
}

export interface LabelProps extends BaseProps {
  for?: string
}

export interface FormProps extends BaseProps, EventPropsWithCapture<FormEventProps> {}

export type AutoComplete =
  | 'additional-name' | 'address-line1' | 'address-line2' | 'birthdate-day' | 'birthdate-full' | 'birthdate-month'
  | 'birthdate-year' | 'cc-csc' | 'cc-exp' | 'cc-exp-day' | 'cc-exp-month' | 'cc-exp-year' | 'cc-number' | 'cc-name'
  | 'cc-given-name' | 'cc-middle-name' | 'cc-family-name' | 'cc-type' | 'country' | 'current-password' | 'email'
  | 'family-name' | 'gender' | 'given-name' | 'honorific-prefix' | 'honorific-suffix' | 'name' | 'name-family'
  | 'name-given' | 'name-middle' | 'name-middle-initial' | 'name-prefix' | 'name-suffix' | 'new-password' | 'nickname'
  | 'on' | 'one-time-code' | 'organization' | 'organization-title' | 'password' | 'password-new' | 'postal-address'
  | 'postal-address-country' | 'postal-address-extended' | 'postal-address-extended-postal-code'
  | 'postal-address-locality' | 'postal-address-region' | 'postal-code' | 'street-address' | 'sms-otp' | 'tel'
  | 'tel-country-code' | 'tel-national' | 'tel-device' | 'url' | 'username' | 'username-new' | 'off'

/** Props of `input` and `textarea` that are the same on both (spec 14). */
export interface FieldProps extends BaseProps, EventPropsWithCapture<FieldEventProps> {
  name?: string
  value?: string
  defaultValue?: string
  placeholder?: string
  disabled?: boolean
  readOnly?: boolean
  required?: boolean
  maxLength?: number
  minLength?: number
  autoFocus?: boolean
  autoComplete?: AutoComplete
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  autoCorrect?: 'on' | 'off'
  spellCheck?: boolean
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search'
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send'
}

export interface InputProps extends FieldProps {
  /** Other types (`checkbox`, `radio`, `range`, `date`, `file`, `color`) are tier 2. */
  type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url' | 'number'
}

export interface TextAreaProps extends FieldProps {
  rows?: number
}

export interface ImageProps extends BaseProps, ImageEventProps {
  src?: ImageAsset
  /** Density descriptors (`2x`, `3x`) only. */
  srcSet?: string
  alt?: string
  width?: number
  height?: number
  loading?: 'eager' | 'lazy'
  decoding?: 'async' | 'auto' | 'sync'
  fetchPriority?: 'high' | 'low' | 'auto'
  crossOrigin?: 'anonymous' | 'use-credentials'
  referrerPolicy?: ReferrerPolicy
}

/** The props of a tag. */
export type PropsOf<T extends ElementTag> = T extends 'a'
  ? AnchorProps
  : T extends 'button'
    ? ButtonProps
    : T extends 'label'
      ? LabelProps
      : T extends 'form'
        ? FormProps
        : T extends 'input'
          ? InputProps
          : T extends 'textarea'
            ? TextAreaProps
            : T extends 'img'
              ? ImageProps
              : BaseProps

/** The ref type of a tag. */
export type ElementOf<T extends ElementTag> = T extends 'input'
  ? StrictInputElement
  : T extends 'textarea'
    ? StrictTextAreaElement
    : T extends 'img'
      ? StrictImageElement
      : StrictElement

/** An `html.*` element, typed as a component. On native it is a host type string at run time. */
export type ElementComponent<T extends ElementTag> = (props: PropsOf<T> & { ref?: Ref<ElementOf<T>> }) => ReactNode

export type Html = { readonly [T in ElementTag]: ElementComponent<T> }
