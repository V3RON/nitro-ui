package com.margelo.nitro.core

/**
 * A library's entry point into the debugger. Implement it on an `object` in the library's `android/src/debug/java`,
 * and name the object in `nitroUI.debugger.kotlin` in the library's `package.json`.
 */
interface NitroDebugIntegration {
  /** Registers the library's domains. Runs once, on a background thread, when the debugger starts. */
  fun register()
}
