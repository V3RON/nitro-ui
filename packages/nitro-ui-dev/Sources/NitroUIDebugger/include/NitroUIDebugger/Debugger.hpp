#pragma once

namespace margelo::nitro::dev::debugger {

/**
 Starts the debugger and has it follow the app's JavaScript runtimes. Call it before the app creates its first
 runtime. Further calls do nothing. Only Debug builds define it.
 */
void start();

} // namespace margelo::nitro::dev::debugger
