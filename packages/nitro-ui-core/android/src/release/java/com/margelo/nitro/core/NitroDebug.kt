@file:Suppress("UNUSED_PARAMETER")

package com.margelo.nitro.core

/**
 * Serves native domains to debugger tools. In Release builds its operations are no-ops.
 *
 * Calls are safe on any thread. Handlers and enabled listeners run serially on the debugger's
 * routing thread, which has no Looper. Dispatch slow work or UI work to the appropriate thread.
 */
object NitroDebug {
  /**
   * True in Debug builds. The compiler leaves `if (NitroDebug.ENABLED) { ... }` out of Release builds, so use it
   * around debugger code on hot paths.
   */
  const val ENABLED: Boolean = false

  fun interface Handler {
    /** Handles a full method name and JSON params (`null` if omitted). Thrown errors fail the reply. */
    fun handle(method: String, params: String, reply: Reply)
  }

  /** Answers a request from any thread. Only the first answer counts. */
  class Reply private constructor() {
    /** Answers with a result encoded as JSON. */
    fun success(json: String = "null") = Unit

    /**
     * Answers with an error. Start the message with `InvalidParams: `, `MethodNotFound: `,
     * `TargetUnavailable: ` or `Timeout: ` to select the corresponding error code.
     */
    fun failure(message: String) = Unit

    /**
     * Copies data into the pending reply. Include `{ "channel": index }` in the result.
     * Returns -1 if the reply was sent, already has 64 blobs, or the debugger is unavailable.
     */
    fun sendBlob(data: ByteArray): Int = -1
  }

  /**
   * Registers a process-wide domain named `[A-Z][A-Za-z0-9]*`. Use a vendor prefix.
   * Returns false if the name is taken, reserved or invalid, or the debugger is unavailable.
   */
  fun registerDomain(name: String, handler: Handler): Boolean = false

  /** Sends `<domain>.<event>` with optional JSON params to tools that enabled the domain. */
  fun emit(domain: String, event: String, json: String? = null) = Unit

  /** Whether any connected tool enabled the domain. */
  fun isEnabled(domain: String): Boolean = false

  /**
   * Sets the listener for transitions between zero and one or more enabled tools.
   * If the domain is already enabled, the listener receives true soon after. Pass null to remove it.
   */
  fun setEnabledListener(domain: String, listener: ((enabled: Boolean) -> Unit)?) = Unit
}
