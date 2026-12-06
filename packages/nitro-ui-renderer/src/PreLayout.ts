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
