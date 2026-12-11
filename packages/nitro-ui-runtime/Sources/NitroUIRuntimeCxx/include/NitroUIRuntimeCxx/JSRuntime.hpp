//
//  JSRuntime.hpp
//  NitroUIRuntime
//
//  Created by Marc Rousavy on 17.09.26.
//

#pragma once

// Each Nitro module declares parts of the margelo::nitro namespace, and Swift treats the namespace as owned
// by one of them. Re-export the renderer, so Swift files that import this module can name the namespace.
#include <NitroUIRendererAppleCxx/NitroUIRendererAppleCxx.h>
#include <NitroModules/Result.hpp>
#include <hermes/hermes.h>
#include <jsi/jsi.h>
#include <exception>
#include <memory>
#include <string>
#include <swift/bridging>
#include <vector>

namespace margelo::nitro::runtime {

using namespace margelo;
using namespace facebook;

class NitroUIDispatcher;
class RuntimeObserver;

/**
 Holds prepared JS
 */
struct PreparedJavaScript {
  std::shared_ptr<const jsi::PreparedJavaScript> preparedJS;
};

/**
 A JS Runtime exposed to Swift
 */
class JSRuntime {
public:
  JSRuntime();
  JSRuntime(JSRuntime&&) = default;
  JSRuntime& operator=(JSRuntime&&) = delete;
  ~JSRuntime();

  // Queues a full garbage collection, which blocks the runtime thread when run.
  void handleMemoryPressure();

  nitro::Result<PreparedJavaScript> prepareJavaScriptFromFile(const std::string& filePath);
  nitro::Result<std::string> runPreparedJavaScript(PreparedJavaScript preparedJS);
  nitro::Result<std::string> runJavaScriptFromFile(const std::string& filePath, const std::string& sourceURL);

private:
  void installStaticFramework();
  void notifyWillDestroy() noexcept;
  static std::shared_ptr<jsi::Buffer> loadFile(const std::string& filePath);

private:
  std::unique_ptr<facebook::hermes::HermesRuntime> _runtime;
  std::shared_ptr<NitroUIDispatcher> _dispatcher;
  SHUnitCreator _pendingStaticFramework;
  std::exception_ptr _staticFrameworkError;
  std::vector<std::shared_ptr<RuntimeObserver>> _observers;
} SWIFT_NONCOPYABLE;

} // namespace margelo::nitro::runtime
