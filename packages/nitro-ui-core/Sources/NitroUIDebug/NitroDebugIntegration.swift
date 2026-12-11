#if NITRO_UI_DEV_TOOLS
/// A library's entry point into the debugger. Conform a public type to it, inside `#if NITRO_UI_DEV_TOOLS`, and name
/// the type in `nitroUI.debugger.swift` in the library's `package.json`.
public protocol NitroDebugIntegration {
  /// Registers the library's domains. Runs once, on a background thread, when the debugger starts.
  static func register()
}
#endif
