#pragma once
#include "AndroidDispatcher.hpp"
#include <fbjni/fbjni.h>
#include <hermes/hermes.h>
#include <memory>
#include <vector>

namespace margelo::nitro::runtime {
class RuntimeObserver;

class AndroidRuntime final : public facebook::jni::HybridClass<AndroidRuntime> {
public:
  static constexpr auto kJavaDescriptor = "Lcom/margelo/nitroui/runtime/JSRuntime;";
  static void registerNatives();
  ~AndroidRuntime();

private:
  friend HybridBase;
  struct AssetManager : facebook::jni::JavaClass<AssetManager> {
    static constexpr auto kJavaDescriptor = "Landroid/content/res/AssetManager;";
  };
  AndroidRuntime();
  void notifyWillDestroy() noexcept;
  static facebook::jni::local_ref<jhybriddata> initHybrid(facebook::jni::alias_ref<jhybridobject>);
  void setActiveNative(bool active);
  void handleMemoryPressureNative();
  std::string evaluateFileNative(const std::string& path, const std::string& sourceURL);
  std::string evaluateAssetNative(facebook::jni::alias_ref<AssetManager> assets, const std::string& name);
  std::unique_ptr<facebook::hermes::HermesRuntime> _runtime;
  std::shared_ptr<AndroidDispatcher> _dispatcher;
  std::vector<std::shared_ptr<RuntimeObserver>> _observers;
};
} // namespace margelo::nitro::runtime
