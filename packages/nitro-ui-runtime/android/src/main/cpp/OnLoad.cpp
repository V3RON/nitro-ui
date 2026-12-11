#include "AndroidRuntime.hpp"
#include "NitroUIAppOnLoad.hpp"
#include "LayoutNode.hpp"
#include "ImagePixels.hpp"
#include <NitroOnLoad.hpp>
#include <NitroUICore/private/NitroUICoreOnLoad.hpp>
#ifdef NITRO_UI_DEV_TOOLS
#include <NitroUIDebugger/Debugger.hpp>
#include <NitroUIDebugger/DebuggerNatives.hpp>
#include <NitroUIDev/private/NitroUIDevOnLoad.hpp>
#endif
#include <NitroUINetworking/private/NitroUINetworkingOnLoad.hpp>
#include <NitroUIRenderer/private/NitroUIRendererOnLoad.hpp>
#include <NitroUINavigation/private/NitroUINavigationOnLoad.hpp>
#include <fbjni/fbjni.h>

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
  return facebook::jni::initialize(vm, [] {
    margelo::nitro::registerNatives();
    margelo::nitro::core::registerAllNatives();
#ifdef NITRO_UI_DEV_TOOLS
    margelo::nitro::dev::registerAllNatives();
    margelo::nitro::dev::debugger::start();
    margelo::nitro::dev::debugger::registerNatives();
#endif
    margelo::nitro::networking::registerAllNatives();
    margelo::nitro::renderer::registerAllNatives();
    margelo::nitro::navigation::registerAllNatives();
    margelo::nitro::renderer::LayoutNode::registerNatives();
    margelo::nitro::renderer::ImagePixels::registerNatives();
    margelo::nitro::runtime::AndroidRuntime::registerNatives();
    nitroUIRegisterAppNatives();
  });
}
