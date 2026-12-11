#pragma once

namespace margelo::nitro::dev::debugger {

/**
 Starts the debugger and has it follow the app's JavaScript runtimes. Call it before the app creates its first
 runtime. Further calls do nothing. Only Debug builds define it.
 */
void start();

/**
 Runs the C, C++ and Swift entry points that the app's libraries declare in `nitroUI.debugger`. Call it when the
 debugger first reaches a dev server, before the hello, so the hello lists their domains. Further calls do nothing.
 Only Debug builds define it.
 */
void registerIntegrations();

} // namespace margelo::nitro::dev::debugger
