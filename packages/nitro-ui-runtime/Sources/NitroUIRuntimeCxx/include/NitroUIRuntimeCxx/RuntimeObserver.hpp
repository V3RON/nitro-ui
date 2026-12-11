//
//  RuntimeObserver.hpp
//  NitroUIRuntime
//

#pragma once

#include <NitroModules/Dispatcher.hpp>
#include <jsi/jsi.h>
#include <memory>

namespace margelo::nitro::runtime {

/**
 Learns when JavaScript runtimes start and end.

 Both methods run on the thread that creates or destroys the runtime, which is the main thread in NitroUI apps.
 They must not throw.

 A runtime reports to the observers that were added before it was created. Each of them gets `runtimeCreated`
 and later `runtimeWillDestroy` for that runtime, even if it is removed in between. An observer added while a
 runtime is alive hears nothing about that runtime, so add observers before the app creates its first runtime.
 If you add one from a static initializer, keep that file referenced by code that is always linked: static
 linkers drop an object file that nothing references, and its initializer with it.

 A reload can create the next runtime before it destroys the previous one. Use the `runtime` argument to tell
 them apart.
 */
class RuntimeObserver {
public:
  virtual ~RuntimeObserver() = default;

  /**
   The runtime has its native bindings installed and has not run any JavaScript yet. `runtime` can be used
   during this call. Keep `dispatcher` to reach the runtime later.
   */
  virtual void runtimeCreated(facebook::jsi::Runtime& runtime, const std::shared_ptr<Dispatcher>& dispatcher) noexcept = 0;

  /**
   The runtime is about to be destroyed. This is the last chance to use `runtime`, directly on this thread, and
   to release the JSI values you hold for it. This call runs outside any JS entry: don't call into JavaScript,
   and expect microtasks it queues to be dropped. The dispatcher is not invalidated yet, but don't count on it
   to run anything: tasks queued with `runAsync` are dropped, and `runSync` throws on Android if the app has
   already detached from the runtime. Hold the dispatcher as a `weak_ptr` so it can go away with the runtime.
   */
  virtual void runtimeWillDestroy(facebook::jsi::Runtime& runtime) noexcept = 0;
};

/**
 Adds an observer for the runtimes created from now on. Safe to call from any thread, including during static
 initialization. The observer stays alive until it is removed and the runtimes it observes are destroyed.
 */
void addRuntimeObserver(std::shared_ptr<RuntimeObserver> observer);

/**
 Stops reporting new runtimes to the observer. Safe to call from any thread. Runtimes that already reported
 to it still call `runtimeWillDestroy`.
 */
void removeRuntimeObserver(const std::shared_ptr<RuntimeObserver>& observer);

} // namespace margelo::nitro::runtime
