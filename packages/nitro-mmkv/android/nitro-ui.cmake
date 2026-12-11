find_package(mmkv REQUIRED CONFIG)

target_include_directories(NitroStorage PRIVATE "${CMAKE_CURRENT_LIST_DIR}/../cpp/include")
target_link_libraries(NitroStorage mmkv::mmkv)
