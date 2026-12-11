#pragma once

#include "Core.hpp"

#include <NitroUIRuntimeCxx/RuntimeObserver.hpp>

#include <map>
#include <mutex>

namespace margelo::nitro::dev::debugger {

class RuntimeTargets final : public runtime::RuntimeObserver {
public:
  explicit RuntimeTargets(Core& core) : _core(core) {}

  void runtimeCreated(facebook::jsi::Runtime& runtime, const std::shared_ptr<Dispatcher>& dispatcher) noexcept override;
  void runtimeWillDestroy(facebook::jsi::Runtime& runtime) noexcept override;

private:
  Core& _core;
  std::mutex _mutex;
  std::map<const facebook::jsi::Runtime*, int> _generations;
};

} // namespace margelo::nitro::dev::debugger
