//
//  RuntimeObserver.cpp
//  NitroUIRuntime
//

#include "RuntimeObserverRegistry.hpp"
#include <NitroModules/NitroDefines.hpp>
#include <algorithm>
#include <cassert>
#include <mutex>

namespace margelo::nitro::runtime {

namespace {

  struct Registry {
    std::mutex mutex;
    std::vector<std::shared_ptr<RuntimeObserver>> observers;
  };

  // Created on first use, because observers can be added by other files' static initializers.
  Registry& registry() {
    static Registry registry;
    return registry;
  }

} // namespace

void addRuntimeObserver(std::shared_ptr<RuntimeObserver> observer) {
  auto& [mutex, observers] = registry();
  std::lock_guard lock(mutex);
#ifdef NITRO_DEBUG
  assert(observer != nullptr && "Cannot add a null runtime observer!");
  assert(std::ranges::find(observers, observer) == observers.end() && "This runtime observer was already added!");
#endif
  observers.push_back(std::move(observer));
}

void removeRuntimeObserver(const std::shared_ptr<RuntimeObserver>& observer) {
  auto& [mutex, observers] = registry();
  std::lock_guard lock(mutex);
  std::erase(observers, observer);
}

std::vector<std::shared_ptr<RuntimeObserver>> registeredRuntimeObservers() {
  auto& [mutex, observers] = registry();
  std::lock_guard lock(mutex);
  return observers;
}

} // namespace margelo::nitro::runtime
