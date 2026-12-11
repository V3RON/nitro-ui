#if DEBUG
import Foundation
@_spi(Debugger) import NitroUIDebug
import NitroUIDebugger.Startup

struct DebuggerBackend: NitroDebug.Backend {
  func registerDomain(_ domain: String, _ handler: @escaping NitroDebug.Handler) -> Bool {
    NitroUIDebuggerAPI.registerDomain(domain, handler: requestHandler(handler))
  }

  /// Serves `Platform`, a name that `registerDomain` refuses so that no library can take it.
  func registerPlatformDomain(_ handler: @escaping NitroDebug.Handler) -> Bool {
    NitroUIDebuggerAPI.registerPlatformDomain(handler: requestHandler(handler))
  }

  private func requestHandler(_ handler: @escaping NitroDebug.Handler) -> (String, String, UInt64) -> Void {
    { method, params, ticket in
      let reply = NitroDebug.Reply(backend: self, ticket: ticket)
      do {
        try handler(method, params, reply)
      } catch {
        reply.failure(String(describing: error))
      }
    }
  }

  func emit(_ domain: String, _ event: String, _ json: String?) {
    NitroUIDebuggerAPI.emit(domain, event: event, json: json)
  }

  func isEnabled(_ domain: String) -> Bool {
    NitroUIDebuggerAPI.isEnabled(domain)
  }

  func setEnabledListener(_ domain: String, _ listener: (@Sendable (Bool) -> Void)?) {
    NitroUIDebuggerAPI.setEnabledListener(domain, listener: listener)
  }

  func addBlob(_ ticket: UInt64, _ data: Data) -> Int {
    Int(NitroUIDebuggerAPI.addBlob(ticket, data: data))
  }

  func succeed(_ ticket: UInt64, _ json: String) {
    NitroUIDebuggerAPI.succeed(ticket, json: json)
  }

  func fail(_ ticket: UInt64, _ message: String) {
    NitroUIDebuggerAPI.fail(ticket, message: message)
  }
}
#endif
