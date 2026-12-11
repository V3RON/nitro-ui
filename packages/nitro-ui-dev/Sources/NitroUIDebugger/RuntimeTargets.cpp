#ifdef NITRO_UI_DEV_TOOLS

#include "RuntimeTargets.hpp"

namespace margelo::nitro::dev::debugger {

void RuntimeTargets::runtimeCreated(facebook::jsi::Runtime& runtime, const std::shared_ptr<Dispatcher>&) noexcept {
  const int generation = _core.runtimeCreated();
  std::lock_guard lock(_mutex);
  _generations[&runtime] = generation;
}

void RuntimeTargets::runtimeWillDestroy(facebook::jsi::Runtime& runtime) noexcept {
  int generation = 0;
  {
    std::lock_guard lock(_mutex);
    const auto found = _generations.find(&runtime);
    if (found == _generations.end())
      return;
    generation = found->second;
    _generations.erase(found);
  }
  _core.runtimeDestroyed(generation);
}

} // namespace margelo::nitro::dev::debugger

#endif
