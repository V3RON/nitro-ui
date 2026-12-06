import type { ComponentType, RefAttributes } from "react";
import type { ReconcilerElementType, ReconcilerHostContext } from "./types/NitroUIReconcilerHostConfig";
import type { ViewDefinitionMap, ViewPropsMap } from "./types/ViewPropsUpdater";
import type { View } from "./specs/View.nitro";

/**
 * Tree operations of an instance that has no native view of its own, or that keeps its children
 * somewhere other than in native views (a text run, a paragraph). When the lifecycle of a parent
 * has them, the renderer calls them for the parent's children instead of touching native views.
 * `attached`, `mounted` and the other callbacks of the child still run.
 */
export interface HostChildren<Parent = never, Child = never> {
  append(parent: Parent, child: Child): void;
  insertBefore(parent: Parent, child: Child, beforeChild: Child): void;
  remove(parent: Parent, child: Child): void;
}

/**
 * Optional callbacks of one host type, passed as the fourth argument of {@linkcode registerView}.
 * A host type without them behaves as it always did. The renderer finds them on the instance
 * (`hostLifecycle`), because the callbacks of the reconciler do not receive the type.
 */
export interface HostLifecycle<Instance = View> {
  /**
   * Called after `child` was added to `parent` (natively and in the layout tree for views). Also
   * called when React moves `child` within the same parent, and during the render phase for trees
   * React may never commit, and then before `parent` itself is attached anywhere. Use it for
   * pointers only. Nothing global may be registered from here: see {@linkcode mounted}.
   */
  attached?(parent: View | object, child: Instance): void;
  /** Called after React removed `child` from its parent. Reaches only the top of a removed subtree. */
  detached?(child: Instance): void;
  /**
   * Asked once per new instance, at the end of its render phase (`finalizeInitialChildren`), after
   * its props were set and its children attached. Return true to get {@linkcode mounted} for it.
   * Each true costs one array entry and one call at insertion, so answer false for instances that
   * have nothing to register. After this call React changes the instance's props only in a commit
   * (`commitUpdate`), and only once the instance has been committed.
   */
  needsMounted?(instance: Instance): boolean;
  /**
   * Called once, in the commit that inserts the subtree holding a new instance, during the
   * mutation phase, before the pre-layout callbacks. Also called when that subtree is inserted
   * hidden (Activity, a Suspense boundary showing its fallback), which `commitMount` never is.
   * It is the first point at which an instance is known to be live: React can create instances,
   * and attach them to each other, for a render it then throws away, and gives those no further
   * callback. Hiding and revealing a live subtree does not call it again.
   */
  mounted?(instance: Instance): void;
  /**
   * Called once for every instance of a deleted subtree. It arrives in React's passive phase, so a
   * deleted instance stays registered until passive effects flush.
   */
  deleted?(instance: Instance): void;
  /** The value a ref receives. Defaults to the instance. */
  publicInstance?(instance: Instance): object;
  /**
   * True when the type calls `view.afterUpdate()` itself after it writes native values, as a type
   * does whose prop setters only store values for a later flush. The renderer then does not call
   * it after the prop setters.
   */
  afterUpdateInFlush?: boolean;
  /**
   * Called when React hides (`hideInstance`) or reveals (`unhideInstance`) the instance. React
   * reports only the top of a hidden subtree and may report a hidden instance as hidden again.
   * When present it replaces the default, which hides the view and its layout node
   * ({@linkcode setViewHidden} does that): the type decides what hiding means, for example
   * because another reason to hide (`display: none`) exists, or because descendants live
   * elsewhere in the native tree (fixed positioning).
   */
  hidden?(instance: Instance, hidden: boolean): void;
  /**
   * The view that receives this instance's children, when it is not the instance's own view: the
   * content view of a scroll container. Used for every tree operation on the instance.
   */
  childContainer?(instance: Instance): View;
  /**
   * The view that stands for this instance in its parent's native children, when it is not the
   * instance's own view: the anchor that a fixed element leaves in its React parent. Used for
   * every tree operation that adds or removes the instance, including containers.
   */
  treeView?(instance: Instance): View;
  /** Tree operations for the instance's children, replacing native view operations. */
  children?: HostChildren<Instance, never>;
  /**
   * True when the instance is not a native view (a text run). The renderer then never calls a
   * view method or reads a layout node of it: no `afterUpdate`, no gesture reset, no hiding.
   */
  nonView?: boolean;
  /**
   * The host context given to the children of this type, a stable object so that React sees an
   * unchanged context and does not push a new one. Without it the children get the empty context.
   */
  childContext?: ReconcilerHostContext;
}

/**
 * What the renderer notes on views, for code that walks `View.parent` to find an ancestor
 * (the DOM layer's ancestor lookup): `isReactRoot` on the root view of every React container, so a
 * walk can tell the top of the tree from the top of a subtree that is not inserted yet, and
 * `portalOwner` on the root view of a container that names an owner (`ReactRoot.owner`).
 */
export type ReactRootMarks = { portalOwner?: View; isReactRoot?: boolean };

/** An instance whose host type registered a lifecycle carries it here. */
export type HostLifecycleCarrier = { hostLifecycle?: HostLifecycle<never> | undefined };

type HostLifecycleMap = {
  [Type in ReconcilerElementType]: HostLifecycle<ViewDefinitionMap[Type]["view"]>;
};

type ViewFactoryMap = {
  [Type in ReconcilerElementType]: (
    props: ViewPropsMap[Type],
    hostContext: ReconcilerHostContext,
  ) => ViewDefinitionMap[Type]["view"];
};

type ViewPropSetterMap = {
  [Type in ReconcilerElementType]: {
    [PropName in keyof ViewPropsMap[Type]]: (
      view: ViewDefinitionMap[Type]["view"],
      propValue: ViewPropsMap[Type][PropName],
      previousPropValue?: ViewPropsMap[Type][PropName],
    ) => void;
  };
};

export const viewRegistry: {
  factories: Partial<ViewFactoryMap>;
  propSetters: {
    [Type in ReconcilerElementType]?: Partial<ViewPropSetterMap[Type]>;
  };
  lifecycles: Partial<HostLifecycleMap>;
} = {
  factories: {},
  propSetters: {},
  lifecycles: {},
};

type HostComponent<Type extends ReconcilerElementType> = ComponentType<
  ViewPropsMap[Type] & RefAttributes<ViewDefinitionMap[Type]["view"]>
>;

export function registerView<Type extends ReconcilerElementType>(
  type: Type,
  factory: ViewFactoryMap[NoInfer<Type>],
  propSetters?: Partial<ViewPropSetterMap[NoInfer<Type>]>,
  lifecycle?: HostLifecycleMap[NoInfer<Type>],
): HostComponent<Type> {
  viewRegistry.factories[type] = factory;
  if (propSetters != null) {
    viewRegistry.propSetters[type] = propSetters;
  }
  if (lifecycle != null) {
    viewRegistry.lifecycles[type] = lifecycle;
  } else if (viewRegistry.lifecycles[type] !== undefined) {
    // A type registered again without one (a hot update) must not keep the old callbacks.
    delete viewRegistry.lifecycles[type];
  }

  // the react-reconciler actually takes a plain string for host components, so this type quirk is expected
  return type as unknown as HostComponent<Type>;
}
