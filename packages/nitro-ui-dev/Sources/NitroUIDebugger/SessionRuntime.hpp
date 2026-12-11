#pragma once

#include "RuntimeTargets.hpp"

#include <NitroModules/JSIConverter.hpp>

namespace margelo::nitro::dev::debugger {

struct SessionRuntime {
  std::weak_ptr<JsSession> session;
};

} // namespace margelo::nitro::dev::debugger

namespace margelo::nitro {

template <>
struct JSIConverter<dev::debugger::SessionRuntime> final {
  // The constructor argument gives this converter access to the calling runtime.
  static dev::debugger::SessionRuntime fromJSI(jsi::Runtime& runtime, const jsi::Value&) {
    return {dev::debugger::RuntimeTargets::shared()->sessionFor(runtime)};
  }
};

} // namespace margelo::nitro
