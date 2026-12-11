#pragma once

#include <NitroModules/Dispatcher.hpp>
#include <memory>

namespace margelo::nitro::networking {
class WebSocketState;

// The standalone host permits one runtime, owned by Android's main Looper.
class WebSocketRuntime final {
public:
  static std::shared_ptr<Dispatcher> dispatcher();
  static void track(const std::shared_ptr<WebSocketState> &socket);
};
} // namespace margelo::nitro::networking
