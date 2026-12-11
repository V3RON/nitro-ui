#pragma once

namespace margelo::nitro::dev::debugger {

/** Registers the natives of the debugger's socket. Call it from JNI_OnLoad. */
void registerNatives();

} // namespace margelo::nitro::dev::debugger
