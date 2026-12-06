// Counts calls into native on a device, so "no native calls" is an assertion.
//
// Layout functions are properties of the plain object `globalThis.nitroLayout`, read at call
// time by every caller, so they can be wrapped in place. View methods and accessors live on
// frozen prototypes, so each watched view gets own properties that shadow them.

export type NativeCounter = {
  /** Calls since the counter was installed or reset, by name. Property reads are not counted. */
  counts: Map<string, number>
  reset(): void
  /** Starts counting method calls and property writes on a view. */
  watch(view: object): void
  /** Removes every wrapper. */
  restore(): void
  total(): number
  /** The counts as a plain object with sorted keys, for assertions and logs. */
  snapshot(): Record<string, number>
}

export function countNativeCalls(): NativeCounter {
  const counts = new Map<string, number>()
  const count = (name: string) => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const undo: (() => void)[] = []

  for (const key of Reflect.ownKeys(nitroLayout)) {
    if (typeof key !== 'string') continue
    const original: unknown = Reflect.get(nitroLayout, key)
    if (typeof original !== 'function') continue
    const wrapper = (...values: unknown[]): unknown => {
      count(`layout.${key}`)
      return Reflect.apply(original, nitroLayout, values)
    }
    Reflect.set(nitroLayout, key, wrapper)
    undo.push(() => {
      Reflect.set(nitroLayout, key, original)
    })
  }

  function watch(view: object) {
    const seen = new Set<string>()
    let prototype: object | null = Reflect.getPrototypeOf(view)
    while (prototype !== null && prototype !== Object.prototype) {
      for (const key of Reflect.ownKeys(prototype)) {
        if (typeof key !== 'string' || key === 'constructor' || seen.has(key)) continue
        seen.add(key)
        const descriptor = Reflect.getOwnPropertyDescriptor(prototype, key)
        if (descriptor === undefined) continue
        const method: unknown = descriptor.value
        const getter = descriptor.get
        const setter = descriptor.set
        if (typeof method === 'function') {
          Object.defineProperty(view, key, {
            configurable: true,
            value: (...values: unknown[]): unknown => {
              count(`view.${key}`)
              return Reflect.apply(method, view, values)
            },
          })
        } else if (getter !== undefined || setter !== undefined) {
          Object.defineProperty(view, key, {
            configurable: true,
            get: (): unknown => (getter === undefined ? undefined : Reflect.apply(getter, view, [])),
            set: (value: unknown) => {
              count(`view.${key}=`)
              if (setter !== undefined) Reflect.apply(setter, view, [value])
            },
          })
        } else {
          continue
        }
        undo.push(() => {
          Reflect.deleteProperty(view, key)
        })
      }
      prototype = Reflect.getPrototypeOf(prototype)
    }
  }

  return {
    counts: counts,
    reset: () => counts.clear(),
    watch: watch,
    restore: () => {
      for (const step of undo.splice(0)) step()
    },
    total: () => {
      let total = 0
      for (const value of counts.values()) total += value
      return total
    },
    snapshot: () => Object.fromEntries([...counts.entries()].sort(([left], [right]) => left.localeCompare(right))),
  }
}
