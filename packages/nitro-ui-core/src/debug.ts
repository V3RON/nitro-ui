import type {} from 'nitro-core'

declare const __DEV__: boolean

/** Handles a debugger request synchronously. Params and the result are JSON text. */
export type DomainHandler = (method: string, params: string) => string

interface DebugSession {
  registerDomain(name: string, handler: DomainHandler): void
  emit(domain: string, event: string, json: string): void
  sendBlob(data: ArrayBuffer): number
  setEnabledListener(domain: string, listener: (enabled: boolean) => void): void
}

const disabledSession: DebugSession = {
  registerDomain() {},
  emit() {},
  sendBlob() { return -1 },
  setEnabledListener() {},
}

let runtimeSession: DebugSession | undefined
const handlers = new Map<string, DomainHandler>()

function getSession(): DebugSession {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    if (runtimeSession !== undefined) return runtimeSession
    const proxy = globalThis.NitroModulesProxy
    if (proxy?.hasHybridClass('dev.debugger.DebugSession')) {
      const Session = proxy.getHybridClass<new (runtime: object) => DebugSession>('dev.debugger.DebugSession')
      runtimeSession = new Session(globalThis)
      return runtimeSession
    }
  }
  return disabledSession
}

/**
 * Serves requests for a domain. Registering the name again replaces the handler, as Fast Refresh does.
 * Throw with a prefix such as `InvalidParams: ` to choose the error code.
 */
export function registerDomain(name: string, handler: DomainHandler): void {
  if (!handlers.has(name)) {
    getSession().registerDomain(name, (method, params) => (handlers.get(name) ?? handler)(method, params))
  }
  handlers.set(name, handler)
}

/** Sends an event to tools that enabled the domain. Params are JSON text. */
export function emit(domain: string, event: string, json: string): void {
  getSession().emit(domain, event, json)
}

/**
 * Copies bytes into the current handler's reply and returns their index.
 * Returns -1 outside a handler, if the reply already has 64 blobs, or when the debugger is unavailable.
 */
export function sendBlob(data: ArrayBuffer): number {
  return getSession().sendBlob(data)
}

/** Sets the domain's enablement listener. It also receives `true` if the domain is already enabled. */
export function setEnabledListener(domain: string, listener: (enabled: boolean) => void): void {
  getSession().setEnabledListener(domain, listener)
}
