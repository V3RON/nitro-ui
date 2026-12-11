#ifdef NITRO_UI_DEV_TOOLS

#include <NitroUIDebugger/Debugger.hpp>

#include "Core.hpp"
#include "DeviceLink.hpp"
#include "RuntimeTargets.hpp"

#include <NitroModules/HybridClassRegistry.hpp>
#include <NitroUIDebugger/HybridDebugSessionSpec.hpp>

#include <dlfcn.h>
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

void registerIntegrations() {
  static std::once_flag registered;
  std::call_once(registered, [] {
    if (void* symbol = dlsym(RTLD_DEFAULT, "nitro_ui_register_debugger_integrations"))
      reinterpret_cast<void (*)()>(symbol)();
  });
}

} // namespace margelo::nitro::dev::debugger

#endif
