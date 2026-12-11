#pragma once

#include "Core.hpp"

#include <NitroUIRuntimeCxx/RuntimeObserver.hpp>

#include <map>
#include <mutex>

namespace margelo::nitro::dev::debugger {

class JsSession;

class RuntimeTargets final : public runtime::RuntimeObserver {
public:
  explicit RuntimeTargets(Core& core) : _core(core) {}

  static const std::shared_ptr<RuntimeTargets>& shared();
  std::weak_ptr<JsSession> sessionFor(facebook::jsi::Runtime& runtime);

  void runtimeCreated(facebook::jsi::Runtime& runtime, const std::shared_ptr<Dispatcher>& dispatcher) noexcept override;
  void runtimeWillDestroy(facebook::jsi::Runtime& runtime) noexcept override;

private:
  Core& _core;
  std::mutex _mutex;
  std::map<const facebook::jsi::Runtime*, std::shared_ptr<JsSession>> _sessions;
};

} // namespace margelo::nitro::dev::debugger
