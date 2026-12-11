#ifdef NITRO_UI_DEV_TOOLS

#include <NitroUIDebugger/Debugger.hpp>

#include "Core.hpp"
#include "DeviceLink.hpp"
#include "RuntimeTargets.hpp"

#include <NitroModules/HybridClassRegistry.hpp>
#include <NitroUIDebugger/HybridDebugSessionSpec.hpp>

#include <memory>
#include <mutex>

namespace margelo::nitro::dev::debugger {

void start() {
  static std::once_flag started;
  std::call_once(started, [] {
    Core& core = Core::shared();
    installDeviceLink(core);
    runtime::addRuntimeObserver(RuntimeTargets::shared());
    HybridClassRegistry::registerHybridClass("dev.debugger.DebugSession", HybridDebugSessionSpec::Class::get());
  });
}

} // namespace margelo::nitro::dev::debugger

#endif
