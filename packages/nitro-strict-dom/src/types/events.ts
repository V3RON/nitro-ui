import type { StrictBaseElement, StrictElement, StrictImageElement, StrictInputElement, StrictTextAreaElement } from './element'

/**
 * The event objects of spec 10: the subset both platforms deliver. A DOM event satisfies them
 * structurally on the web. Mouse and touch events are not provided: pointer events cover both.
 */
export interface StrictEvent<Type extends string = string, Target extends StrictBaseElement = StrictElement> {
  readonly type: Type
  readonly target: Target
  readonly currentTarget: Target
  readonly timeStamp: number
  readonly bubbles: boolean
  readonly cancelable: boolean
  readonly defaultPrevented: boolean
  /** 0 none, 1 capturing, 2 at target, 3 bubbling. */
  readonly eventPhase: number
  preventDefault(): void
  stopPropagation(): void
}

export interface StrictPointerEvent<Type extends string = string> extends StrictEvent<Type> {
  readonly pointerId: number
  readonly pointerType: 'touch' | 'mouse' | 'pen'
  readonly isPrimary: boolean
  readonly clientX: number
  readonly clientY: number
  readonly pageX: number
  readonly pageY: number
  readonly offsetX: number
  readonly offsetY: number
  readonly button: number
  readonly buttons: number
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly pressure: number
  readonly width: number
  readonly height: number
  getModifierState(key: string): boolean
}

/** `click` and `contextmenu`. `detail` is the click count, 0 for a click from the keyboard or an accessibility action. */
export interface StrictClickEvent<Type extends string = 'click'> extends StrictPointerEvent<Type> {
  readonly detail: number
}

export interface StrictFocusEvent<Type extends string = 'focus'> extends StrictEvent<Type> {
  readonly relatedTarget: StrictBaseElement | null
}

export interface StrictKeyboardEvent<Type extends string = 'keydown'> extends StrictEvent<Type> {
  readonly key: string
  readonly code: string
  readonly repeat: boolean
  readonly isComposing: boolean
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  getModifierState(key: string): boolean
}

/** RSD's name. */
export type StrictKeyEvent = StrictKeyboardEvent

type FieldElement = StrictInputElement | StrictTextAreaElement

export interface StrictInputEvent<Type extends string = 'input'> extends StrictEvent<Type, FieldElement> {
  readonly data: string | null
  readonly inputType: string
  readonly isComposing: boolean
}

export type StrictChangeEvent = StrictEvent<'change', FieldElement>
export type StrictSelectEvent = StrictEvent<'select', FieldElement>

export interface StrictCompositionEvent<Type extends string = 'compositionstart'> extends StrictEvent<Type, FieldElement> {
  readonly data: string
}

export type StrictSubmitEvent = StrictEvent<'submit'>
export type StrictResetEvent = StrictEvent<'reset'>
/** The event carries no payload, as on the web: read `e.target.scrollTop`. */
export type StrictScrollEvent<Type extends string = 'scroll'> = StrictEvent<Type>

export type StrictImageLoadEvent = StrictEvent<'load', StrictImageElement>
export type StrictImageErrorEvent = StrictEvent<'error', StrictImageElement>

export interface StrictTransitionEvent<Type extends string = 'transitionend'> extends StrictEvent<Type> {
  /** The CSS name of the property, `background-color`. */
  readonly propertyName: string
  readonly elapsedTime: number
}

export interface StrictAnimationEvent<Type extends string = 'animationstart'> extends StrictEvent<Type> {
  readonly animationName: string
  readonly elapsedTime: number
}

export type EventHandler<E> = (event: E) => void

/** Events that bubble, on every element. Each also exists as `on<Name>Capture`. */
export interface BubblingEventProps {
  onPointerDown?: EventHandler<StrictPointerEvent<'pointerdown'>>
  onPointerMove?: EventHandler<StrictPointerEvent<'pointermove'>>
  onPointerUp?: EventHandler<StrictPointerEvent<'pointerup'>>
  onPointerCancel?: EventHandler<StrictPointerEvent<'pointercancel'>>
  onPointerOver?: EventHandler<StrictPointerEvent<'pointerover'>>
  onPointerOut?: EventHandler<StrictPointerEvent<'pointerout'>>
  onGotPointerCapture?: EventHandler<StrictPointerEvent<'gotpointercapture'>>
  onLostPointerCapture?: EventHandler<StrictPointerEvent<'lostpointercapture'>>
  onClick?: EventHandler<StrictClickEvent<'click'>>
  onContextMenu?: EventHandler<StrictClickEvent<'contextmenu'>>
  onFocusIn?: EventHandler<StrictFocusEvent<'focusin'>>
  onFocusOut?: EventHandler<StrictFocusEvent<'focusout'>>
  onKeyDown?: EventHandler<StrictKeyboardEvent<'keydown'>>
  onKeyUp?: EventHandler<StrictKeyboardEvent<'keyup'>>
  onTransitionEnd?: EventHandler<StrictTransitionEvent<'transitionend'>>
  onTransitionCancel?: EventHandler<StrictTransitionEvent<'transitioncancel'>>
  onAnimationStart?: EventHandler<StrictAnimationEvent<'animationstart'>>
  onAnimationEnd?: EventHandler<StrictAnimationEvent<'animationend'>>
  onAnimationIteration?: EventHandler<StrictAnimationEvent<'animationiteration'>>
}

/** Events that do not bubble, on every element. */
export interface NonBubblingEventProps {
  onPointerEnter?: EventHandler<StrictPointerEvent<'pointerenter'>>
  onPointerLeave?: EventHandler<StrictPointerEvent<'pointerleave'>>
  onFocus?: EventHandler<StrictFocusEvent<'focus'>>
  onBlur?: EventHandler<StrictFocusEvent<'blur'>>
  onScroll?: EventHandler<StrictScrollEvent<'scroll'>>
  onScrollEnd?: EventHandler<StrictScrollEvent<'scrollend'>>
}

/** `input` and `textarea`. Each also exists as `on<Name>Capture`. */
export interface FieldEventProps {
  onInput?: EventHandler<StrictInputEvent<'input'>>
  onChange?: EventHandler<StrictChangeEvent>
  onBeforeInput?: EventHandler<StrictInputEvent<'beforeinput'>>
  onSelect?: EventHandler<StrictSelectEvent>
  onCompositionStart?: EventHandler<StrictCompositionEvent<'compositionstart'>>
  onCompositionEnd?: EventHandler<StrictCompositionEvent<'compositionend'>>
}

/** `form`. Each also exists as `on<Name>Capture`. */
export interface FormEventProps {
  onSubmit?: EventHandler<StrictSubmitEvent>
  onReset?: EventHandler<StrictResetEvent>
}

/** `img`. They do not bubble. */
export interface ImageEventProps {
  onLoad?: EventHandler<StrictImageLoadEvent>
  onError?: EventHandler<StrictImageErrorEvent>
}

export type CaptureProps<P> = {
  [K in keyof P as K extends string ? `${K}Capture` : never]: P[K]
}
