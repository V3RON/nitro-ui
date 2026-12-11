#ifdef NITRO_UI_DEV_TOOLS

// SwiftPM compiles the target in Release too. Include the bindings only in Debug.
#include "bindings/nitrogen/generated/shared/c++/HybridDebugSessionSpec.cpp"
#ifdef __ANDROID__
#include "bindings/nitrogen/generated/android/c++/HybridDebugSessionSpecClass.cpp"
#else
#include "bindings/nitrogen/generated/apple/c++/HybridDebugSessionSpecClass.cpp"
#endif

#endif
