import { URL, URLSearchParams } from './webURL'
import { AnimationFrameScheduler, Logger, Performance, Timers } from 'nitro-ui-core'
import { installNetworkingGlobals } from 'nitro-networking/installNetworkingGlobals'
import type {} from './globals'
import { formatConsoleArguments } from './formatConsoleArguments'

type ConsoleLevel = 'log' | 'debug' | 'info' | 'warn' | 'error'
type ConsoleListener = (level: ConsoleLevel, message: string, stack: string) => void
type ConsoleListenerOptions = {
  levels?: readonly ConsoleLevel[]
  includeStack?: boolean
}
const consoleListeners = new Set<{ listener: ConsoleListener; options: ConsoleListenerOptions }>()

export function addConsoleListener(listener: ConsoleListener, options: ConsoleListenerOptions = {}) {
  const subscription = { listener: listener, options: options }
  consoleListeners.add(subscription)
  return () => { consoleListeners.delete(subscription) }
}

function reportConsole(level: ConsoleLevel, data: unknown[]) {
  const message = formatConsoleArguments(data)
  Logger[level === 'log' ? 'info' : level](message)
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    let stack: string | undefined
    for (const { listener, options } of consoleListeners) {
      if (options.levels !== undefined && !options.levels.includes(level)) continue
      if (options.includeStack && stack === undefined) {
        stack = new Error().stack?.split('\n').slice(3).join('\n') ?? ''
      }
      listener(level, message, options.includeStack ? stack ?? '' : '')
    }
  }
}

globalThis.process = {
  env: "development"
}

const performance = new Performance()
globalThis.performance = performance

// Matching the DOM typings, the delay is optional and clearing an undefined ID does nothing.
const timers = new Timers()
globalThis.setTimeout = (callback, ms = 0) => {
  return timers.setTimeout(callback, ms)
}
globalThis.clearTimeout = (timeoutId) => {
  if (timeoutId !== undefined) timers.clearTimeout(timeoutId)
}
globalThis.setInterval = (callback, ms = 0) => {
  return timers.setInterval(callback, ms)
}
globalThis.clearInterval = (intervalId) => {
  if (intervalId !== undefined) timers.clearInterval(intervalId)
}

globalThis.URL = URL
globalThis.URLSearchParams = URLSearchParams

installNetworkingGlobals()

const animationFrameScheduler = new AnimationFrameScheduler()
globalThis.requestAnimationFrame = (callback) => {
  return animationFrameScheduler.requestAnimationFrame(callback)
}
globalThis.cancelAnimationFrame = (handle) => {
  if (handle !== undefined) animationFrameScheduler.cancelAnimationFrame(handle)
}

globalThis.console = {
  ...globalThis.console,
  assert: (condition, ...data) => {
    if (condition) return
    if (typeof data[0] === 'string') data[0] = `Assertion failed: ${data[0]}`
    else if (data.length > 0) data.unshift('Assertion failed:')
    else data.push('Assertion failed')
    reportConsole('error', data)
  },
  log: (...data) => reportConsole('log', data),
  debug: (...data) => reportConsole('debug', data),
  info: (...data) => reportConsole('info', data),
  warn: (...data) => reportConsole('warn', data),
  error: (...data) => reportConsole('error', data),
}

globalThis.queueMicrotask = HermesInternal.enqueueJob
