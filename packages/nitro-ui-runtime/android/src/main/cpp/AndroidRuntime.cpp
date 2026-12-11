#include "AndroidRuntime.hpp"
#include "AssetBuffer.hpp"
#include "MappedFileBuffer.hpp"
#include "RuntimeObserverRegistry.hpp"
#include <NitroModules/InstallNitro.hpp>
#include <NitroUILayout/InstallHermesBindings.hpp>
#include <jsi/instrumentation.h>

#ifdef NITRO_UI_STATIC_FRAMEWORK
extern "C" SHUnit* sh_export_nitro_framework(void);
#endif

namespace margelo::nitro::runtime {
using namespace facebook::jni;
AndroidRuntime::AndroidRuntime() {
  auto config = ::hermes::vm::RuntimeConfig::Builder()
                    .withES6BlockScoping(true)
                    .withES6Proxy(true)
                    .withEnableGenerator(true)
                    .withEnableAsyncGenerators(true)
                    .withIntl(true)
                    .withMicrotaskQueue(true)
                    .build();
  _runtime = facebook::hermes::makeHermesRuntime(config);
  _dispatcher = std::make_shared<AndroidDispatcher>(*_runtime);
  try {
    _dispatcher->withJSEntry(*_runtime, [&] {
      layout::installHermesBindings(*_runtime);
      install(*_runtime, _dispatcher);
      _observers = registeredRuntimeObservers();
      for (const auto& observer : _observers) {
        observer->runtimeCreated(*_runtime, _dispatcher);
      }
#ifdef NITRO_UI_STATIC_FRAMEWORK
      _runtime->evaluateSHUnit(sh_export_nitro_framework);
#endif
    });
  } catch (...) {
    notifyWillDestroy();
    _dispatcher->invalidate();
    throw;
  }
}
AndroidRuntime::~AndroidRuntime() {
  notifyWillDestroy();
  _dispatcher->invalidate();
}
void AndroidRuntime::notifyWillDestroy() noexcept {
  for (const auto& observer : _observers) {
    observer->runtimeWillDestroy(*_runtime);
  }
}
local_ref<AndroidRuntime::jhybriddata> AndroidRuntime::initHybrid(alias_ref<jhybridobject>) {
  return makeCxxInstance();
}
std::string AndroidRuntime::evaluateFileNative(const std::string& path, const std::string& sourceURL) {
  auto source = std::make_shared<MappedFileBuffer>(path);
  return _dispatcher->withJSEntry(*_runtime, [&] {
    auto result = _runtime->evaluateJavaScript(source, sourceURL);
    return result.toString(*_runtime).utf8(*_runtime);
  });
}
std::string AndroidRuntime::evaluateAssetNative(alias_ref<AssetManager> assets, const std::string& name) {
  auto source = std::make_shared<AssetBuffer>(assets, name);
  return _dispatcher->withJSEntry(*_runtime, [&] {
    auto result = _runtime->evaluateJavaScript(source, name);
    return result.toString(*_runtime).utf8(*_runtime);
  });
}
void AndroidRuntime::setActiveNative(bool active) {
  _dispatcher->setActive(active);
}
void AndroidRuntime::handleMemoryPressureNative() {
  _dispatcher->runAsync([runtime = _runtime.get()] { runtime->instrumentation().collectGarbage("memory-pressure"); });
}
void AndroidRuntime::registerNatives() {
  registerHybrid({makeNativeMethod("initHybrid", AndroidRuntime::initHybrid),
                  makeNativeMethod("evaluateFileNative", AndroidRuntime::evaluateFileNative),
                  makeNativeMethod("evaluateAssetNative", AndroidRuntime::evaluateAssetNative),
                  makeNativeMethod("setActiveNative", AndroidRuntime::setActiveNative),
                  makeNativeMethod("handleMemoryPressureNative", AndroidRuntime::handleMemoryPressureNative)});
}
} // namespace margelo::nitro::runtime
