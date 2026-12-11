public import Foundation
#if NITRO_UI_DEV_TOOLS
internal import os
#endif

/// Serves native domains to debugger tools. In Release builds its operations are no-ops.
///
/// Calls are safe on any thread. Handlers and enabled listeners run serially on the debugger's
/// routing thread. Dispatch slow work or UI work to the appropriate queue. Domains and enabled
/// listeners registered before the debugger starts take effect when it does.
public enum NitroDebug {
  /// Handles a full method name and JSON params (`null` if omitted). Thrown errors fail the reply.
  public typealias Handler = @Sendable (_ method: String, _ params: String, _ reply: Reply) throws -> Void

  /// Answers a request from any thread. Only the first answer counts.
  public struct Reply: Sendable {
    #if NITRO_UI_DEV_TOOLS
    private let backend: any Backend
    private let ticket: UInt64

    @_spi(Debugger)
    public init(backend: any Backend, ticket: UInt64) {
      self.backend = backend
      self.ticket = ticket
    }
    #endif

    /// Answers with a result encoded as JSON.
    public func success(_ json: String = "null") {
      #if NITRO_UI_DEV_TOOLS
      backend.succeed(ticket, json)
      #endif
    }

    /// Answers with an error. Start the message with `InvalidParams: `, `MethodNotFound: `,
    /// `TargetUnavailable: ` or `Timeout: ` to select the corresponding error code.
    public func failure(_ message: String) {
      #if NITRO_UI_DEV_TOOLS
      backend.fail(ticket, message)
      #endif
    }

    /// Copies data into the pending reply. Include `{ "channel": index }` in the result.
    /// Returns -1 if the reply was sent, already has 64 blobs, or the debugger is unavailable.
    public func sendBlob(_ data: Data) -> Int {
      #if NITRO_UI_DEV_TOOLS
      backend.addBlob(ticket, data)
      #else
      -1
      #endif
    }
  }

  /// Registers a process-wide domain named `[A-Z][A-Za-z0-9]*`. Use a vendor prefix.
  /// Returns false if the name is taken, reserved or invalid, and always in Release builds.
  @discardableResult
  public static func registerDomain(_ name: String, handler: @escaping Handler) -> Bool {
    #if NITRO_UI_DEV_TOOLS
    let (backend, kept) = state.withLock { state -> ((any Backend)?, Bool) in
      guard state.backend == nil, isAvailableName(name), !state.domains.contains(where: { $0.name == name }) else {
        return (state.backend, false)
      }
      state.domains.append((name, handler))
      return (nil, true)
    }
    return backend?.registerDomain(name, handler) ?? kept
    #else
    false
    #endif
  }

  /// Sends `<domain>.<event>` with optional JSON params to tools that enabled the domain.
  public static func emit(_ domain: String, _ event: String, _ json: String? = nil) {
    #if NITRO_UI_DEV_TOOLS
    installedBackend?.emit(domain, event, json)
    #endif
  }

  /// Whether any connected tool enabled the domain.
  public static func isEnabled(_ domain: String) -> Bool {
    #if NITRO_UI_DEV_TOOLS
    installedBackend?.isEnabled(domain) ?? false
    #else
    false
    #endif
  }

  /// Sets the listener for transitions between zero and one or more enabled tools.
  /// If the domain is already enabled, the listener receives true soon after. Pass nil to remove it.
  public static func setEnabledListener(_ domain: String, _ listener: (@Sendable (_ enabled: Bool) -> Void)?) {
    #if NITRO_UI_DEV_TOOLS
    // The replaced listener is released outside the lock, because releasing its captures can call back in here.
    let (backend, _) = state.withLock { state -> ((any Backend)?, (@Sendable (Bool) -> Void)?) in
      guard state.backend == nil else { return (state.backend, nil) }
      let index = state.enabledListeners.firstIndex { $0.domain == domain }
      let replaced = index.map { state.enabledListeners.remove(at: $0).listener }
      if let listener {
        state.enabledListeners.append((domain, listener))
      }
      return (nil, replaced)
    }
    backend?.setEnabledListener(domain, listener)
    #endif
  }

  #if NITRO_UI_DEV_TOOLS
  @_spi(Debugger)
  public protocol Backend: Sendable {
    func registerDomain(_ domain: String, _ handler: @escaping Handler) -> Bool
    func emit(_ domain: String, _ event: String, _ json: String?)
    func isEnabled(_ domain: String) -> Bool
    func setEnabledListener(_ domain: String, _ listener: (@Sendable (Bool) -> Void)?)
    func addBlob(_ ticket: UInt64, _ data: Data) -> Int
    func succeed(_ ticket: UInt64, _ json: String)
    func fail(_ ticket: UInt64, _ message: String)
  }

  private struct State: Sendable {
    var backend: (any Backend)?
    // Registrations made before there is a backend.
    var domains: [(name: String, handler: Handler)] = []
    var enabledListeners: [(domain: String, listener: @Sendable (Bool) -> Void)] = []
  }

  private static let state = OSAllocatedUnfairLock(initialState: State())

  private static var installedBackend: (any Backend)? {
    state.withLock { $0.backend }
  }

  @_spi(Debugger)
  public static func install(_ implementation: any Backend) {
    // Handing over under the lock keeps calls from other threads behind the earlier ones.
    _ = state.withLock { state in
      let pending = state
      for (name, handler) in pending.domains {
        _ = implementation.registerDomain(name, handler)
      }
      for (domain, listener) in pending.enabledListeners {
        implementation.setEnabledListener(domain, listener)
      }
      state = State(backend: implementation)
      return pending
    }
  }

  /// The debugger's own rules, so that an early registration gets the same answer as a later one.
  private static func isAvailableName(_ name: String) -> Bool {
    let reserved = ["Device", "Target", "Hub", "Log", "Platform", "Network", "ViewTree", "Screenshot"]
    return name.wholeMatch(of: #/[A-Z][A-Za-z0-9]*/#) != nil && !reserved.contains(name)
  }
  #endif
}
