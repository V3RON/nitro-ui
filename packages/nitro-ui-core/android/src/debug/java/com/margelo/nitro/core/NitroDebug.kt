package com.margelo.nitro.core

/**
 * Serves native domains to debugger tools. In Release builds its operations are no-ops.
 *
 * Calls are safe on any thread. Handlers and enabled listeners run serially on the debugger's
 * routing thread, which has no Looper. Dispatch slow work or UI work to the appropriate thread.
 * Domains and enabled listeners registered before the debugger starts take effect when it does.
 */
object NitroDebug {
  /**
   * True in Debug builds. The compiler leaves `if (NitroDebug.ENABLED) { ... }` out of Release builds, so use it
   * around debugger code on hot paths.
   */
  const val ENABLED: Boolean = true

  fun interface Handler {
    /** Handles a full method name and JSON params (`null` if omitted). Thrown errors fail the reply. */
    fun handle(method: String, params: String, reply: Reply)
  }

  /** Answers a request from any thread. Only the first answer counts. */
  class Reply internal constructor(private val backend: Backend, private val ticket: Long) {
    /** Answers with a result encoded as JSON. */
    fun success(json: String = "null") = backend.succeed(ticket, json)

    /**
     * Answers with an error. Start the message with `InvalidParams: `, `MethodNotFound: `,
     * `TargetUnavailable: ` or `Timeout: ` to select the corresponding error code.
     */
    fun failure(message: String) = backend.fail(ticket, message)

    /**
     * Copies data into the pending reply. Include `{ "channel": index }` in the result.
     * Returns -1 if the reply was sent, already has 64 blobs, or the debugger is unavailable.
     */
    fun sendBlob(data: ByteArray): Int = backend.addBlob(ticket, data)
  }

  /**
   * Registers a process-wide domain named `[A-Z][A-Za-z0-9]*`. Use a vendor prefix.
   * Returns false if the name is taken, reserved or invalid.
   */
  fun registerDomain(name: String, handler: Handler): Boolean =
    withBackend({ it.registerDomain(name, handler) }) {
      isAvailableName(name) && pendingDomains.putIfAbsent(name, handler) == null
    }

  /** Sends `<domain>.<event>` with optional JSON params to tools that enabled the domain. */
  fun emit(domain: String, event: String, json: String? = null) {
    backend?.emit(domain, event, json)
  }

  /** Whether any connected tool enabled the domain. */
  fun isEnabled(domain: String): Boolean = backend?.isEnabled(domain) ?: false

  /**
   * Sets the listener for transitions between zero and one or more enabled tools.
   * If the domain is already enabled, the listener receives true soon after. Pass null to remove it.
   */
  fun setEnabledListener(domain: String, listener: ((enabled: Boolean) -> Unit)?) {
    withBackend({ it.setEnabledListener(domain, listener) }) {
      pendingEnabledListeners.remove(domain)
      if (listener != null) pendingEnabledListeners[domain] = listener
    }
  }

  @Volatile private var backend: Backend? = null
  private val lock = Any()
  // Registrations made before there is a backend. Guarded by lock.
  private val pendingDomains = LinkedHashMap<String, Handler>()
  private val pendingEnabledListeners = LinkedHashMap<String, (Boolean) -> Unit>()

  internal fun install(implementation: Backend) {
    // Handing over under the lock keeps calls from other threads behind the earlier ones.
    synchronized(lock) {
      pendingDomains.forEach { (name, handler) -> implementation.registerDomain(name, handler) }
      pendingEnabledListeners.forEach { (domain, listener) -> implementation.setEnabledListener(domain, listener) }
      pendingDomains.clear()
      pendingEnabledListeners.clear()
      backend = implementation
    }
  }

  /** Calls [forward] on the backend. Until there is one, calls [keep] instead, holding the lock. */
  private inline fun <T> withBackend(forward: (Backend) -> T, keep: () -> T): T {
    val installed = backend ?: synchronized(lock) { backend ?: return keep() }
    return forward(installed)
  }

  /** The debugger's own rules, so that an early registration gets the same answer as a later one. */
  private fun isAvailableName(name: String): Boolean =
    name.matches(Regex("[A-Z][A-Za-z0-9]*")) &&
      name !in setOf("Device", "Target", "Hub", "Log", "Platform", "Network", "ViewTree", "Screenshot")

  internal interface Backend {
    fun registerDomain(domain: String, handler: Handler): Boolean
    fun emit(domain: String, event: String, json: String?)
    fun isEnabled(domain: String): Boolean
    fun setEnabledListener(domain: String, listener: ((Boolean) -> Unit)?)
    fun addBlob(ticket: Long, data: ByteArray): Int
    fun succeed(ticket: Long, json: String)
    fun fail(ticket: Long, message: String)
  }
}
