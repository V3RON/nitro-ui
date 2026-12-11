#if DEBUG
import Foundation
@_spi(Debugger) import NitroUIDebug

enum PlatformDebugDomain {
  private static let domain = "Platform"

  static func start() {
    guard DebuggerBackend().registerPlatformDomain({ method, _, reply in
      guard method == "Platform.getLocale" else {
        reply.failure("MethodNotFound: \(method)")
        return
      }
      reply.success(try localeJSON())
    }) else { return }

    for name in [NSLocale.currentLocaleDidChangeNotification, .NSSystemTimeZoneDidChange] {
      _ = NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { _ in
        if NitroDebug.isEnabled(domain), let json = try? localeJSON() {
          NitroDebug.emit(domain, "localeChanged", json)
        }
      }
    }
  }

  private static func localeJSON() throws -> String {
    let json: [String: Any] = [
      "locale": Locale.current.identifier(.bcp47),
      "preferredLanguages": Locale.preferredLanguages,
      "timeZone": TimeZone.current.identifier,
    ]
    return String(decoding: try JSONSerialization.data(withJSONObject: json), as: UTF8.self)
  }
}
#endif
