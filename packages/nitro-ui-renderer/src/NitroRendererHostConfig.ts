import createReconciler from "react-reconciler";
import type {
  NLNodeRef,
} from "nitro-ui-layout";

import type {
  NitroUIReconcilerHostConfig,
  ReconcilerElementType,
  ReconcilerHostContext,
  ReconcilerProps,
} from "./types/NitroUIReconcilerHostConfig";
import { DefaultEventPriority } from "react-reconciler/constants";
import type { View } from "./specs/View.nitro";
import type { Frame } from "./specs/Frame";
import { viewRegistry, type HostLifecycle, type HostLifecycleCarrier } from "./ViewRegistry";
import { addLayoutRequester, hasRootSizeCallbacks, reportRootSize, runPreLayoutCallbacks } from "./PreLayout";
import { createHostText, emptyHostContext } from "./HostContexts";
import { getViewLayoutNode } from "./getViewLayoutNode";
import { arePropArraysEqual } from "./utils/arePropArraysEqual";
import { createTextRendererHint } from "./createTextRendererHint";
import type { ReactNode } from "react";
import type { ReactRoot } from "./types/ReactRoot";
import type { ReactRootMarks } from "./ViewRegistry";

// React's host callbacks don't preserve the relationship between type, props,
// and instance. Erase it only here; React pairs each instance with its host type.
const reconcilerViewRegistry = viewRegistry as {
  factories: Partial<
    Record<ReconcilerElementType, (props: ReconcilerProps, hostContext: ReconcilerHostContext) => View>
  >;
  propSetters: Partial<
    Record<
      ReconcilerElementType,
      Record<string, (view: View, propValue: unknown, previousPropValue?: unknown) => void>
    >
  >;
  lifecycles: Partial<Record<ReconcilerElementType, HostLifecycle<View>>>;
};

// A host type that registered a lifecycle has it carried on each instance, because the callbacks of
// the reconciler do not receive the type. Other instances are untouched: the cost for them is one
// read of a missing property per tree operation.
type HostInstance = View & HostLifecycleCarrier & PendingMountCarrier;

/**
 * `mounted` is delivered when React inserts a subtree in a commit, not from `commitMount`:
 * `commitMount` is skipped for a tree that is first committed hidden (Activity, Suspense) and
 * never called when it is revealed later. Insertion happens for every committed subtree, hidden or
 * not, but only for its top: the instances below were attached to each other in the render phase.
 * So in the render phase each new instance that waits for `mounted`, or has such instances below
 * it, is listed on its parent, and the insertion walks that list. Instances of a render React
 * throws away are only listed on each other and are collected with them.
 */
type PendingMountCarrier = { pendingMount?: HostInstance[] | undefined; hostDeleted?: boolean };

function lifecycleOf(instance: HostInstance): HostLifecycle<View> | undefined {
  return instance.hostLifecycle as HostLifecycle<View> | undefined;
}

export function createNitroRenderer(rootView: View) {
  let currentUpdatePriority = DefaultEventPriority;

  const mountedViews = new Map<NLNodeRef, View>();
  (rootView as View & ReactRootMarks).isReactRoot = true;
  const layoutRootNode = getViewLayoutNode(rootView);
  mountedViews.set(layoutRootNode, rootView);
  const portalRoots = new Set<ReactRoot>();
  const textRendererHint = createTextRendererHint();

  const HostConfig: NitroUIReconcilerHostConfig = {
    // As react is running on the UI thread, we can use mutation mode directly!
    supportsMutation: true,
    // If mutation is true, this has to be false
    supportsPersistence: false,
    // For now we just try to roll with react's own queueMicrotask implementation instead of building our own scheduler
    supportsMicrotasks: true,
    // This is a standalone renderer, not build on top of any other react renderer:
    isPrimaryRenderer: true,
    // TODO: false for now, but check if we can use this as a performance optimization, e.g. for first frame rendering after an app restart
    supportsHydration: false,

    // TODO: is there an optimization chance in passing props directly in the view constructor? this could avoid optional prop's boxing
    createInstance(type, props, _rootContainer, hostContext, internalHandle) {
      const viewFactory = reconcilerViewRegistry.factories[type];
      if (viewFactory == null) {
        throw new Error(`No view registered for type: ${type}`);
      }
      const viewInstance: HostInstance = viewFactory(props, hostContext);
      // Before the prop setters: whether `afterUpdate` is left to the type is decided from it.
      const lifecycle = reconcilerViewRegistry.lifecycles[type];
      if (lifecycle !== undefined) viewInstance.hostLifecycle = lifecycle;
      // A factory may hand out a view that exists already (a navigator's screen). What an earlier
      // instance of it left behind is not this instance's: the list of a render that was thrown
      // away, and the note that a type heard about a deletion.
      if (viewInstance.pendingMount !== undefined) viewInstance.pendingMount = undefined;
      if (lifecycle !== undefined && viewInstance.hostDeleted === true) viewInstance.hostDeleted = false;

      updatePropsOnView(viewInstance, type, props);
      if (textRendererHint !== undefined && type === "Text") {
        textRendererHint.track(viewInstance, props, internalHandle);
      }
      return viewInstance;
    },

    createTextInstance(text, _rootContainer, hostContext) {
      const textInstance = createHostText(text, hostContext);
      if (textInstance !== undefined) return textInstance;
      throw new Error(
        `This should never be reached as we use the performance optimized shouldSetTextContent. Have you passed string as a children to a non-text component?`,
      );
    },

    shouldSetTextContent(type) {
      if (type === "Text") {
        return true;
      }
      return false;
    },
    resetTextContent(_instance) {
      throw new Error(
        "This should never be reached, as text components stay as text in NitroUI.",
      );
    },
    commitTextUpdate(textInstance, _oldText, newText) {
      textInstance.text = newText;
    },

    // Render phase, for the children of a new instance. Apart from carrying the list of instances
    // that wait for `mounted` up the new subtree, the same as the commit-phase `appendChild`.
    appendInitialChild(parent: HostInstance, child: HostInstance) {
      addChild(parent, child);
      if (child.pendingMount === undefined) return;
      const list = parent.pendingMount;
      if (list === undefined) parent.pendingMount = [child];
      else list.push(child);
    },

    appendChild(parent: HostInstance, child: HostInstance) {
      addChild(parent, child);
      notifyPlaced(child);
    },

    appendChildToContainer(container, anyChild: HostInstance) {
      notePortalOwner(container);
      const child = treeViewOf(anyChild);
      appendChild(container.rootView, child);
      mountedViews.set(getViewLayoutNode(child), child);
      if (container.rootView !== rootView) {
        portalRoots.add(container);
      }
      notifyAttached(container.rootView, anyChild);
      notifyPlaced(anyChild);
    },

    insertBefore(parent: HostInstance, child: HostInstance, beforeChild: HostInstance) {
      insertChild(parent, child, beforeChild);
      notifyPlaced(child);
    },

    insertInContainerBefore(container, anyChild: HostInstance, anyBeforeChild: HostInstance) {
      notePortalOwner(container);
      const child = treeViewOf(anyChild);
      insertBefore(container.rootView, child, treeViewOf(anyBeforeChild));
      mountedViews.set(getViewLayoutNode(child), child);
      if (container.rootView !== rootView) {
        portalRoots.add(container);
      }
      notifyAttached(container.rootView, anyChild);
      notifyPlaced(anyChild);
    },

    removeChild(parentInstance: HostInstance, child: HostInstance) {
      removeChildOf(parentInstance, child);
      notifyDetached(child);
    },

    removeChildFromContainer(container, anyChild: HostInstance) {
      const child = treeViewOf(anyChild);
      container.rootView.removeChild(child);
      const parentLayoutNode = getViewLayoutNode(container.rootView);
      const childLayoutNode = getViewLayoutNode(child);
      nitroLayout.NLRemoveChild(parentLayoutNode, childLayoutNode);
      mountedViews.delete(childLayoutNode);
      notifyDetached(anyChild);
      const childCount = nitroLayout.NLChildCount(parentLayoutNode);
      if (childCount === 0) {
        if (container.rootView !== rootView) {
          performPortalLayout(container);
        }
        portalRoots.delete(container);
      }
    },

    detachDeletedInstance(instance: HostInstance) {
      const lifecycle = lifecycleOf(instance);
      if (lifecycle !== undefined) {
        // React detaches both fibers of an instance that was updated, so this can be called twice
        // for one instance. A type hears about its deletion once.
        if (instance.hostDeleted === true) return;
        instance.hostDeleted = true;
      }
      if (lifecycle !== undefined && lifecycle.nonView === true) {
        if (lifecycle.deleted !== undefined) lifecycle.deleted(instance);
        return;
      }
      // Break native gesture callback cycles, including callbacks that capture this view.
      instance.setGestureRecognizers(undefined);
      const layoutNode = getViewLayoutNode(instance);
      mountedViews.delete(layoutNode);
      if (lifecycle !== undefined) {
        // An anchor, when the type has one, was registered in place of the instance.
        if (lifecycle.treeView !== undefined) mountedViews.delete(getViewLayoutNode(lifecycle.treeView(instance)));
        if (lifecycle.deleted !== undefined) lifecycle.deleted(instance);
      }
      // TODO: eagerly "gc", figure out if this is a good idea performance wise
      // TODO: disabled for now, measure memory impact of this!
      // instance.dispose();
    },

    clearContainer(container) {
      portalRoots.delete(container);
      const rootLayoutNode = getViewLayoutNode(container.rootView);
      const nullNode = nitroLayout.NLNullNode();
      let childNode = nitroLayout.NLFirstChild(rootLayoutNode);
      while (childNode !== nullNode) {
        const child = mountedViews.get(childNode);
        if (child == null) throw new Error("View not found for layout node");
        container.rootView.removeChild(child);
        nitroLayout.NLRemoveChild(rootLayoutNode, childNode);
        mountedViews.delete(childNode);
        notifyDetached(child);
        childNode = nitroLayout.NLFirstChild(rootLayoutNode);
      }
      if (container.rootView !== rootView) {
        performPortalLayout(container);
      }
    },

    finalizeInitialChildren(instance: HostInstance) {
      // Called when the render phase is finishing (next is committing it). An instance that wants
      // `mounted` lists itself; its children were attached before this call, so the list may exist.
      const lifecycle = lifecycleOf(instance);
      if (lifecycle === undefined || lifecycle.needsMounted === undefined) return false;
      if (lifecycle.needsMounted(instance)) {
        const list = instance.pendingMount;
        if (list === undefined) instance.pendingMount = [instance];
        else list.push(instance);
      }
      return false;
    },

    getRootHostContext() {
      // The reconciler uses null to represent a missing host context.
      return emptyHostContext;
    },
    getChildHostContext(parentHostContext, type) {
      // A type that opens a context hands out its stable object; any other type, which cannot hold
      // strings or runs, goes back to the empty one. In the empty context, the one every existing
      // type is in, returning the parent means opting out.
      const context = reconcilerViewRegistry.lifecycles[type]?.childContext;
      if (context !== undefined) return context;
      return parentHostContext === emptyHostContext ? parentHostContext : emptyHostContext;
    },

    getPublicInstance(instance: HostInstance) {
      const lifecycle = lifecycleOf(instance);
      if (lifecycle !== undefined && lifecycle.publicInstance !== undefined) return lifecycle.publicInstance(instance);
      return instance;
    },

    prepareForCommit() {
      return null;
    },
    resetAfterCommit() {
      const frame = reportSize();
      runPreLayoutCallbacks();
      performLayout(frame);
      for (const container of portalRoots) {
        performPortalLayout(container);
      }
      textRendererHint?.report();
    },
    commitUpdate(instance, type, prevProps, nextProps, internalHandle) {
      updatePropsOnView(instance, type, nextProps, prevProps);
      if (textRendererHint !== undefined && type === "Text") {
        textRendererHint.track(instance, nextProps, internalHandle);
      }
    },
    hideInstance(instance: HostInstance) {
      hideOrReveal(instance, true);
    },
    unhideInstance(instance: HostInstance) {
      hideOrReveal(instance, false);
    },

    preparePortalMount() {},

    scheduleTimeout(fn, delay) {
      return setTimeout(fn, delay ?? 0);
    },
    cancelTimeout(id) {
      clearTimeout(id);
    },
    noTimeout: -1,

    //#region scheduling
    setCurrentUpdatePriority(priority) {
      currentUpdatePriority = priority;
    },
    getCurrentUpdatePriority() {
      return currentUpdatePriority;
    },
    resolveUpdatePriority() {
      return currentUpdatePriority;
    },
    scheduleMicrotask(fn) {
      return globalThis.queueMicrotask(fn);
    },
    shouldAttemptEagerTransition() {
      // whether React should try rendering the current event’s transition synchronously.
      // returning true would force always sync rendering, maybe interesting to consider (basically disabling interrupted rendering phase)
      return false;
    },
    // react's scheduler performance tracking
    trackSchedulerEvent() {},
    resolveEventTimeStamp() {
      return performance.now();
    },
    resolveEventType() {
      return null;
    },
    requestPostPaintCallback() {
      // used for scheduling tracing
    },
    //#endregion

    //#region suspension
    maySuspendCommit() {
      return false;
    },
    preloadInstance() {
      return false;
    },
    startSuspendingCommit() {},
    suspendInstance() {},
    suspendOnActiveViewTransition() {
      // Nitro doesn't track active view transitions yet, so the commit can proceed immediately.
    },
    waitForCommitToBeReady() {
      return null;
    },
    //#endregion

    //#region not sure what those methods are yet
    getInstanceFromNode() {
      throw new Error("TODO: called getInstanceFromNode");
    },
    beforeActiveInstanceBlur() {},
    afterActiveInstanceBlur() {},
    prepareScopeUpdate() {
      throw new Error("TODO: called prepareScopeUpdate");
    },
    getInstanceFromScope() {
      throw new Error("TODO: called getInstanceFromScope");
    },
    //#endregion

    //#region irrelevant for mobile
    resetFormInstance() {},
    NotPendingTransition: null,
    HostTransitionContext: {
      $$typeof: Symbol.for("react.context"),
      // @ts-expect-error Wrongly typed, null is fine here
      Provider: null,
      // @ts-expect-error Wrongly typed, null is fine here
      Consumer: null,
      _currentValue: null,
      _currentValue2: null,
      _threadCount: 0,
    },
    //#endregion
  };

  let isLayoutPending = false;

  function requestLayout() {
    if (isLayoutPending) {
      return;
    }
    isLayoutPending = true;
    queueMicrotask(() => {
      if (isLayoutPending) {
        // A size change reaches the runtime's viewport units here, and what it resolves again is
        // written before the one layout pass.
        const frame = reportSize();
        runPreLayoutCallbacks();
        performLayout(frame);
        for (const container of portalRoots) {
          performPortalLayout(container);
        }
      }
    });
  }

  /** Tells the registered size callbacks the size of the root. Returns the frame it read, for the layout pass, or undefined when nobody asked. */
  function reportSize(): Frame | undefined {
    if (!hasRootSizeCallbacks()) return undefined;
    const frame = rootView.getFrame();
    reportRootSize(frame.width, frame.height);
    return frame;
  }

  function performPortalLayout(container: ReactRoot) {
    const node = getViewLayoutNode(container.rootView);
    nitroLayout.NLSolve(node, Number.NaN, Number.NaN);
    nitroLayout.NLApplyLayout(node);
  }

  function performLayout(frame?: Frame) {
    isLayoutPending = false;
    const node = getViewLayoutNode(rootView);
    const { width, height } = frame ?? rootView.getFrame();
    nitroLayout.NLSolve(node, width, height);
    nitroLayout.NLApplyLayout(node);
  }

  // `requestLayout` solves the portal roots too.
  addLayoutRequester(requestLayout);

  const reconciler = createReconciler(HostConfig);
  if (__DEV__ === true) {
    reconciler.injectIntoDevTools();
  }

  function createPortal(children: ReactNode, container: ReactRoot, key: string) {
    return reconciler.createPortal(children, container, null, key);
  }

  function flushSync(update: () => void) {
    if (reconciler.isAlreadyRendering()) {
      throw new Error("Cannot flush React updates during a render or commit.");
    }
    reconciler.flushSyncFromReconciler(update);
  }

  function requestPortalLayout(container: ReactRoot) {
    queueMicrotask(() => {
      if (portalRoots.has(container)) {
        performPortalLayout(container);
      }
    });
  }

  return {
    reconciler: reconciler,
    requestLayout: requestLayout,
    createPortal: createPortal,
    flushSync: flushSync,
    requestPortalLayout: requestPortalLayout,
  };
}

/**
 * Hides or reveals a view and its layout node. What React's `hideInstance` does to a view by
 * default, and what a type's `hidden` callback calls for the instance's own view.
 */
export function setViewHidden(view: View, hidden: boolean): void {
  const node = getViewLayoutNode(view);
  nitroLayout.NLSetHidden(node, hidden);
  view.setHidden(hidden);
}

function hideOrReveal(instance: HostInstance, hidden: boolean): void {
  const lifecycle = lifecycleOf(instance);
  if (lifecycle === undefined) {
    setViewHidden(instance, hidden);
  } else if (lifecycle.hidden !== undefined) {
    lifecycle.hidden(instance, hidden);
  } else if (lifecycle.nonView !== true) {
    setViewHidden(instance, hidden);
  }
}

function appendChild(parent: View, child: View): void {
  const parentLayoutNode = getViewLayoutNode(parent);
  const childLayoutNode = getViewLayoutNode(child);
  parent.appendChild(child);
  nitroLayout.NLAppendChild(parentLayoutNode, childLayoutNode);
}

/** The view that stands for an instance in its parent's native children: the instance, or its anchor. */
function treeViewOf(instance: HostInstance): View {
  const lifecycle = lifecycleOf(instance);
  if (lifecycle === undefined) return instance;
  if (lifecycle.treeView !== undefined) return lifecycle.treeView(instance);
  if (lifecycle.nonView === true) throw new Error("A text run or other non-view instance cannot be placed in a native container.");
  return instance;
}

/** The view that receives an instance's children: the instance, or its child container. */
function childContainerOf(instance: HostInstance): View {
  const lifecycle = lifecycleOf(instance);
  return lifecycle !== undefined && lifecycle.childContainer !== undefined ? lifecycle.childContainer(instance) : instance;
}

function notifyAttached(parent: View, child: HostInstance): void {
  const lifecycle = lifecycleOf(child);
  if (lifecycle !== undefined && lifecycle.attached !== undefined) lifecycle.attached(parent, child);
}

function notifyDetached(child: HostInstance): void {
  const lifecycle = lifecycleOf(child);
  if (lifecycle !== undefined && lifecycle.detached !== undefined) lifecycle.detached(child);
}

/** Called for the top of a subtree that a commit inserts. Moves find no list. */
function notifyPlaced(instance: HostInstance): void {
  const list = instance.pendingMount;
  if (list === undefined) return;
  instance.pendingMount = undefined;
  for (let index = 0; index < list.length; index++) {
    const entry = list[index];
    if (entry === undefined) continue;
    if (entry === instance) {
      const lifecycle = lifecycleOf(instance);
      if (lifecycle !== undefined && lifecycle.mounted !== undefined) lifecycle.mounted(instance);
    } else {
      notifyPlaced(entry);
    }
  }
}

/**
 * The root view of every React container is marked, so that a walk up `View.parent` can tell the
 * top of the tree from the top of a subtree that React has not inserted yet. A container that
 * names its owner gets it noted on its root view. One or two checks per child added to a container.
 */
function notePortalOwner(container: ReactRoot): void {
  const view: View & ReactRootMarks = container.rootView;
  if (view.isReactRoot !== true) view.isReactRoot = true;
  const owner = container.owner;
  if (owner !== undefined && view.portalOwner !== owner) view.portalOwner = owner;
}

function addChild(parent: HostInstance, child: HostInstance): void {
  const parentLifecycle = lifecycleOf(parent);
  const childLifecycle = lifecycleOf(child);
  if (parentLifecycle === undefined && childLifecycle === undefined) {
    appendChild(parent, child);
    return;
  }
  if (parentLifecycle !== undefined && parentLifecycle.children !== undefined) {
    parentLifecycle.children.append(parent as never, child as never);
  } else {
    if (childLifecycle !== undefined && childLifecycle.nonView === true) {
      throw new Error("A text run or other non-view instance can only be the child of a type with `children` operations.");
    }
    appendChild(childContainerOf(parent), treeViewOf(child));
  }
  if (childLifecycle !== undefined && childLifecycle.attached !== undefined) childLifecycle.attached(parent, child);
}

function insertChild(parent: HostInstance, child: HostInstance, beforeChild: HostInstance): void {
  const parentLifecycle = lifecycleOf(parent);
  const childLifecycle = lifecycleOf(child);
  if (parentLifecycle === undefined && childLifecycle === undefined) {
    insertBefore(parent, child, beforeChild);
    return;
  }
  if (parentLifecycle !== undefined && parentLifecycle.children !== undefined) {
    parentLifecycle.children.insertBefore(parent as never, child as never, beforeChild as never);
  } else {
    if (childLifecycle !== undefined && childLifecycle.nonView === true) {
      throw new Error("A text run or other non-view instance can only be the child of a type with `children` operations.");
    }
    insertBefore(childContainerOf(parent), treeViewOf(child), treeViewOf(beforeChild));
  }
  if (childLifecycle !== undefined && childLifecycle.attached !== undefined) childLifecycle.attached(parent, child);
}

function removeChildOf(parent: HostInstance, child: HostInstance): void {
  const parentLifecycle = lifecycleOf(parent);
  if (parentLifecycle === undefined && lifecycleOf(child) === undefined) {
    parent.removeChild(child);
    nitroLayout.NLRemoveChild(getViewLayoutNode(parent), getViewLayoutNode(child));
    return;
  }
  if (parentLifecycle !== undefined && parentLifecycle.children !== undefined) {
    parentLifecycle.children.remove(parent as never, child as never);
    return;
  }
  const parentView = childContainerOf(parent);
  const childView = treeViewOf(child);
  parentView.removeChild(childView);
  nitroLayout.NLRemoveChild(getViewLayoutNode(parentView), getViewLayoutNode(childView));
}

function insertBefore(parent: View, child: View, beforeChild: View): void {
  if (child === beforeChild) return;
  const parentNode = getViewLayoutNode(parent);
  const childNode = getViewLayoutNode(child);
  const beforeNode = getViewLayoutNode(beforeChild);
  parent.insertBefore(child, beforeChild);
  nitroLayout.NLInsertBefore(parentNode, childNode, beforeNode);
}

const updatePropsOnView = ((
  view: View,
  type: ReconcilerElementType,
  props: ReconcilerProps,
  prevProps?: ReconcilerProps,
) => {
  const propSetters = reconcilerViewRegistry.propSetters[type]
  let needsAfterUpdate = prevProps === undefined

  // Check if a prop has been removed
  if (prevProps != null) {
    for (const key in prevProps) {
      if (key in props) {
        continue
      }
      if (prevProps[key] === undefined) {
        continue
      }
      // Prop was reset / removed:
      const propSetter = propSetters?.[key]
      if (propSetter != null) {
        propSetter(view, undefined, prevProps[key])
        needsAfterUpdate = true
      }
    }
  }

  // A performance benchmark showed that Hermes favored scanning present keys
  // over Object.keys() allocations or checking every supported prop.
  for (const key in props) {
    const propSetter = propSetters?.[key]
    if (propSetter == null) {
      continue
    }
    const propValue = props[key]
    const previousPropValue = prevProps?.[key]
    if (propValue === previousPropValue) {
      continue
    }
    const isArray = Array.isArray(propValue)
    const wasArray = Array.isArray(previousPropValue)
    if (isArray && wasArray) {
      const sameArray = arePropArraysEqual(propValue, previousPropValue)
      if (sameArray) {
        continue
      }
    }
    propSetter(view, propValue, previousPropValue)
    needsAfterUpdate = true
  }
  if (needsAfterUpdate) {
    // A type that writes in a flush calls `afterUpdate` after those writes, and a type that is not
    // a view has none.
    const lifecycle = lifecycleOf(view as HostInstance);
    if (lifecycle === undefined || (lifecycle.afterUpdateInFlush !== true && lifecycle.nonView !== true)) view.afterUpdate();
  }
});
