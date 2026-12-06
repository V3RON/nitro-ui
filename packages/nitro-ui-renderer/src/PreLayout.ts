// Hooks for code that writes native styles outside the prop setters (the DOM layer's runtime).

const preLayoutCallbacks: (() => void)[] = [];
const layoutRequesters = new Set<() => void>();

/**
 * Registers a callback that every renderer runs at the end of a commit, after the tree operations
 * and before it solves layout, in registration order. Returns a function that removes it.
 */
export function addPreLayoutCallback(callback: () => void): () => void {
  preLayoutCallbacks.push(callback);
  return () => {
    const index = preLayoutCallbacks.indexOf(callback);
    if (index >= 0) preLayoutCallbacks.splice(index, 1);
  };
}

export function runPreLayoutCallbacks(): void {
  // Indexed on purpose: the common case is zero or one callback and this runs in every commit.
  for (let index = 0; index < preLayoutCallbacks.length; index++) {
    const callback = preLayoutCallbacks[index];
    if (callback !== undefined) callback();
  }
}

export function addLayoutRequester(requester: () => void): void {
  layoutRequesters.add(requester);
}

/**
 * Asks every renderer, and every portal root it holds, to solve layout in a microtask. For layout
 * changes made outside a React commit by code that has no renderer at hand (a flush after a state
 * bit or a theme changed).
 */
export function requestLayoutOfAllRoots(): void {
  for (const requester of layoutRequesters) requester();
}

const rootSizeCallbacks: ((width: number, height: number) => void)[] = [];

/**
 * Registers a callback for the size of the root view. It is called with the size read at the end of
 * every commit, before the pre-layout callbacks, and before the layout pass that follows a size
 * change: a callback compares with what it knows. A renderer reads the frame only while some
 * callback is registered, and then reuses it for the layout pass, so an app without one pays
 * nothing. Returns a function that removes it.
 */
export function addRootSizeCallback(callback: (width: number, height: number) => void): () => void {
  rootSizeCallbacks.push(callback);
  return () => {
    const index = rootSizeCallbacks.indexOf(callback);
    if (index >= 0) rootSizeCallbacks.splice(index, 1);
  };
}

export function hasRootSizeCallbacks(): boolean {
  return rootSizeCallbacks.length > 0;
}

export function reportRootSize(width: number, height: number): void {
  for (let index = 0; index < rootSizeCallbacks.length; index++) {
    const callback = rootSizeCallbacks[index];
    if (callback !== undefined) callback(width, height);
  }
}
