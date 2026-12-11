#pragma once

#include <NitroUIDebugger/nitro_debug.h>

#ifdef NITRO_UI_DEBUGGER_HOST_TESTS
namespace margelo::nitro::dev::debugger {

class Core;

void setCApiCore(Core* core);

} // namespace margelo::nitro::dev::debugger
#endif
