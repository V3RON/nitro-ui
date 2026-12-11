find_package(mmkv REQUIRED CONFIG)

target_include_directories(NitroStorage PRIVATE "${CMAKE_CURRENT_LIST_DIR}/../cpp/include")
target_link_libraries(NitroStorage mmkv::mmkv)

if(NITRO_UI_DEV_TOOLS)
  target_compile_definitions(NitroStorage PRIVATE NITRO_UI_DEV_TOOLS)
  target_link_libraries(NitroStorage NitroUIDebuggerSupport dl)
endif()
