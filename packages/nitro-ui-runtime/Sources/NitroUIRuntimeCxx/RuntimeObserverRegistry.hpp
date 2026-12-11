#pragma once

#include <NitroUIRuntimeCxx/RuntimeObserver.hpp>
#include <memory>
#include <vector>

namespace margelo::nitro::runtime {

/** The observers a new runtime reports to, for as long as it lives. */
std::vector<std::shared_ptr<RuntimeObserver>> registeredRuntimeObservers();

} // namespace margelo::nitro::runtime
