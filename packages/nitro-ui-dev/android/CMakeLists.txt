set(NITRO_UI_DEBUGGER "${CMAKE_CURRENT_LIST_DIR}/../Sources/NitroUIDebugger")

file(GLOB NITRO_UI_DEBUGGER_SOURCES CONFIGURE_DEPENDS "${NITRO_UI_DEBUGGER}/*.cpp")
target_sources(NitroUIDev PRIVATE
  ${NITRO_UI_DEBUGGER_SOURCES}
  "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/DebuggerNatives.cpp"
)
target_include_directories(NitroUIDev PUBLIC
  "${NITRO_UI_DEBUGGER}/include"
  "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/include"
  PRIVATE
  "${NITRO_UI_DEBUGGER}"
  "${NITRO_UI_DEBUGGER}/bindings/nitrogen/generated/shared/c++/include"
  "${NITRO_UI_RUNTIME}/Sources/NitroUIRuntimeCxx/include"
)
target_compile_definitions(NitroUIDev PRIVATE NITRO_UI_DEV_TOOLS)
target_link_libraries(NitroUIDev NitroUIDebuggerSupport log)
# Other native code finds this function with dlsym, so nothing here references it.
target_link_options(NitroUIDev INTERFACE "LINKER:--undefined=nitro_debug_api_v1")
