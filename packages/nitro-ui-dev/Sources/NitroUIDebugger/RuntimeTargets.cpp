#ifdef NITRO_UI_DEV_TOOLS

#include "RuntimeTargets.hpp"

#include "JsSession.hpp"

namespace margelo::nitro::dev::debugger {

const std::shared_ptr<RuntimeTargets>& RuntimeTargets::shared() {
  static const auto targets = std::make_shared<RuntimeTargets>(Core::shared());
  return targets;
}

std::weak_ptr<JsSession> RuntimeTargets::sessionFor(facebook::jsi::Runtime& runtime) {
  std::lock_guard lock(_mutex);
  const auto found = _sessions.find(&runtime);
  if (found != _sessions.end())
    return found->second;
  return {};
}

void RuntimeTargets::runtimeCreated(facebook::jsi::Runtime& runtime, const std::shared_ptr<Dispatcher>& dispatcher) noexcept {
  const int generation = _core.runtimeCreated();
  std::lock_guard lock(_mutex);
  _sessions.emplace(&runtime, std::make_shared<JsSession>(_core, generation, dispatcher));
}

void RuntimeTargets::runtimeWillDestroy(facebook::jsi::Runtime& runtime) noexcept {
  int generation;
  {
    std::lock_guard lock(_mutex);
    const auto found = _sessions.find(&runtime);
    if (found == _sessions.end())
      return;
    generation = found->second->generation();
    _sessions.erase(found);
  }
  _core.runtimeDestroyed(generation);
}

} // namespace margelo::nitro::dev::debugger

#endif
