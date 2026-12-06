internal import NitroModules
internal import UIKit

final class HybridApplication: HybridApplicationSpec {
  static let supportsShadows = true
  static var displayScale: Double { UIScreen.main.scale }

  static func createView() throws -> any HybridContainerViewSpec {
    return try HybridContainerView()
  }

  static func createTextInput(multiline: Bool) throws -> any HybridTextInputSpec {
    if multiline {
      let view = MultilineTextInputView()
      return try HybridTextInput(view: view, multiline: true)
    }
    let view = SingleLineTextInputView()
    return try HybridTextInput(view: view, multiline: false)
  }

  static func registerRoot(onSceneCreated: any Callback<any HybridWindowSceneSpec, any HybridWindowSpec>) throws {
    try RegisterRootCallback.registerRoot(onSceneCreated: onSceneCreated)
  }
  
  static func reloadRuntime() throws {
    guard let reloadableRuntime = UIApplication.shared.delegate as? any RuntimeReloadableAppDelegate else {
      throw RuntimeError("Failed to reload Runtime - The main `AppDelegate` does not implement `RuntimeReloadableAppDelegate`!")
    }
    reloadableRuntime.reloadRuntime()
  }
}
