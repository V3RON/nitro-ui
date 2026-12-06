/// <reference path="./assets.d.ts" />

// Initialize runtime globals before renderer modules evaluate.
export { registerApp } from './registerApp'
export * from './types/NitroUIReconcilerHostConfig'
export { Application, ViewController, Window, WindowScene } from './hybrids'
export * from './components/View'
export type { LayoutLength } from './types/LayoutStyleProps'
export { processColor, type ColorValue } from './ColorValue'
export * from './components/MaskedView'
export type { Point3D, CornerCurve } from './specs/View.nitro'
export type { Corner } from './specs/Corner'
export * from './components/Text'
export type { FontAsset } from './types/FontAsset'
export type { FontWeight, EllipsizeMode, IOSTextRenderer } from './specs/Label.nitro'
export { TextInput } from './components/TextInput/TextInput'
export type { TextInputProps } from './components/TextInput/TextInputProps'
export type { TextInput as TextInputRef } from './specs/TextInput/TextInput.nitro'
export type { TextInputChange } from './specs/TextInput/TextInputChange'
export type { TextInputEdit } from './specs/TextInput/TextInputEdit'
export type { ScrollEvent } from './specs/ScrollEvent'
export * from './components/ScrollView'
export * from './components/ScrollViewContent'
export type { RefreshControl } from './components/RefreshControl'
export { List, type ListProps, type ListRenderers } from './components/List/List'
export {
  createListDataSource,
  ListDataSource,
  type ListDataSourceConfig,
  type ListItem,
} from './components/List/ListDataSource'
export * from './getViewLayoutNode'
export * from './renderRoot'
export { Keyboard, type KeyboardDismissOptions } from './specs/Keyboard.nitro'
export { useKeyboardInset } from './hooks/useKeyboardInset'
export { useSafeAreaInsets } from './hooks/useSafeAreaInsets'
export { useColorScheme } from './hooks/useColorScheme'
export { Appearance, type ColorSchemeName, type ColorSchemeOverride } from './Appearance'
export { useRootContext } from './hooks/useRootContext'
export { RootContext as ViewControllerContext } from './contexts/RootContext'
export { registerView, type HostLifecycle, type HostChildren, type ReactRootMarks } from './ViewRegistry'
export { addPreLayoutCallback, addRootSizeCallback, requestLayoutOfAllRoots } from './PreLayout'
export { emptyHostContext, boxHostContext, textHostContext, registerTextInstanceFactory } from './HostContexts'
export { setViewHidden } from './NitroRendererHostConfig'
export { viewPropsSetters, type ViewPropsExtension } from './ViewPropSetters'
export type { ViewDefinitionMap } from './types/ViewPropsUpdater'
export type { ListenerSubscription } from './specs/ListenerSubscription'
export type { EdgeInsets } from './specs/EdgeInsets'
export type { TextRange } from './specs/TextRange'

// Gestures
export { GestureRecognizerState, type GestureShouldBegin } from './specs/Gestures/GestureRecognizer.nitro'
export * from './specs/Gestures/TapGestureRecognizer.nitro'
export * from './specs/Gestures/PanGestureRecognizer.nitro'
export * from './specs/Gestures/LongPressGestureRecognizer.nitro'

// Animations
export { type Animator } from './specs/Animations/Animator.nitro'
export { AnimationCurve } from './specs/Animations/AnimationCurve'

export * from './components/Image/Image'
