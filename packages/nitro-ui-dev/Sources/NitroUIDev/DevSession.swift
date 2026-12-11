#if DEBUG
import Foundation
@_spi(Debugger) import NitroUIDebug
import NitroUIDebugger.Startup
import NitroUIRuntime

/// Owns the Debug runtime and the selected server across reloads.
@MainActor
public final class DevSession {
  public static let shared: DevSession = {
    // The debugger hears only about runtimes created after it starts, and a session creates one right away.
    NitroUIDebuggerStartup.start()
    NitroDebug.install(DebuggerBackend())
    PlatformDebugDomain.start()
    return DevSession()
  }()

  private var runtime = JSRuntime()
  private var loadTask: Task<Void, Never>?
  private var loadGeneration = 0
  private var onAppLoaded: (() -> Void)?
  var pendingServer: (url: String, useSavedBundle: Bool)?
  var session: (serverURL: String, fromCache: Bool, appLoaded: Bool)?
  var isReloading = false {
    didSet { if isReloading == false { ErrorSheet.shared.present() } }
  }

  private init() {}

  public func handleMemoryPressure() {
    runtime.handleMemoryPressure()
  }

  public func showLauncher(onAppLoaded: @escaping () -> Void) {
    self.onAppLoaded = onAppLoaded
    loadTask?.cancel()
    loadGeneration += 1
    DevLauncher.show { [weak self] url, useSavedBundle in
      self?.load(from: url, useSavedBundle: useSavedBundle)
    }
  }

  private func load(from serverURL: String, useSavedBundle: Bool) {
    NitroUIDebuggerStartup.connect(toDevServer: serverURL)
    loadTask?.cancel()
    loadGeneration += 1
    let generation = loadGeneration
    DevLauncher.hide()
    DevLauncher.showLoading()
    loadTask = Task { [weak self] in
      guard let self else { return }
      do {
        let load = try await DevBundleLoader.load(from: serverURL, useSavedBundle: useSavedBundle)
        guard Task.isCancelled == false, generation == self.loadGeneration else {
          DevBundleLoader.discard(load)
          return
        }
        guard let base = URL(string: serverURL) else { throw URLError(.badURL) }
        let next = JSRuntime()
        let client: URL
        let fromCache: Bool
        switch load {
        case .ready(let file, _, let saved):
          client = file
          fromCache = saved
        case .buildError(let file, _, _):
          client = file
          fromCache = false
        }
        DevLauncher.prepareSession(serverURL: serverURL, fromCache: fromCache)
        do {
          _ = try next.runJavaScript(fromFileURL: client, sourceURL: base.appendingPathComponent("client.js"))
        } catch {
          DevBundleLoader.discard(load)
          ErrorSheet.shared.showLoadError(error.localizedDescription, title: "Dev Client Error")
          showLauncher(onAppLoaded: onAppLoaded ?? {})
          return
        }
        guard Task.isCancelled == false, generation == loadGeneration else {
          DevBundleLoader.discard(load)
          return
        }
        runtime = next
        switch load {
        case .ready(_, let app, _):
          do {
            _ = try next.runJavaScript(fromFileURL: app, sourceURL: base.appendingPathComponent("app.js"))
            DevLauncher.markAppLoaded()
            onAppLoaded?()
          } catch {
            DevBundleLoader.discard(load)
            ErrorSheet.shared.show(error.localizedDescription, title: "Bundle Error")
            return
          }
          // A test run's server is the harness's own, so its bundle stays out of the saved list.
          guard serverURL != Launcher.testServerURL else {
            DevBundleLoader.discard(load)
            return
          }
          do {
            try await DevBundleLoader.save(load, from: serverURL)
          } catch {
            print("Could not cache Debug bundle:", error)
          }
        case .buildError(_, let title, let message):
          DevBundleLoader.discard(load)
          DevLauncher.showBuildError(message, title: title)
        }
      } catch {
        guard Task.isCancelled == false, generation == self.loadGeneration else { return }
        ErrorSheet.shared.showLoadError(error.localizedDescription, title: "Dev Server Error")
        showLauncher(onAppLoaded: onAppLoaded ?? {})
      }
    }
  }
}
#endif
