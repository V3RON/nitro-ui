#include "WebSocketState.hpp"
#include <NitroUINetworking/WebSocketRuntime.hpp>
#include <NitroUIRuntimeCxx/RuntimeObserver.hpp>
#include <algorithm>
#include <cassert>
#include <stdexcept>

namespace margelo::nitro::networking {
namespace {
std::weak_ptr<Dispatcher> currentDispatcher;
std::vector<std::weak_ptr<WebSocketState>> sockets;

class WebSocketRuntimeObserver final : public runtime::RuntimeObserver {
public:
  void runtimeCreated(
      facebook::jsi::Runtime &,
      const std::shared_ptr<Dispatcher> &dispatcher) noexcept override {
    currentDispatcher = dispatcher;
  }

  void runtimeWillDestroy(facebook::jsi::Runtime &) noexcept override {
    for (const auto &weak : sockets) {
      if (auto socket = weak.lock())
        socket->shutdown(false);
    }
    sockets.clear();
    currentDispatcher.reset();
  }
};

// Registers as the library loads, before the host can create a runtime. The
// linker keeps this file because WebSocket uses it.
[[maybe_unused]] const bool observingRuntimes = [] {
  runtime::addRuntimeObserver(std::make_shared<WebSocketRuntimeObserver>());
  return true;
}();
} // namespace

std::shared_ptr<Dispatcher> WebSocketRuntime::dispatcher() {
  auto dispatcher = currentDispatcher.lock();
  if (dispatcher == nullptr)
    throw std::runtime_error("The WebSocket runtime is closed.");
#ifdef NITRO_DEBUG
  assert(dispatcher->isOnDispatcher());
#endif
  return dispatcher;
}

void WebSocketRuntime::track(const std::shared_ptr<WebSocketState> &socket) {
  std::erase_if(sockets, [](const auto &weak) { return weak.expired(); });
  sockets.emplace_back(socket);
}
} // namespace margelo::nitro::networking
