set(TRANSPORT "${CMAKE_CURRENT_LIST_DIR}/../third-party")
set(NITRO_FETCH "${TRANSPORT}/nitro-fetch")

set(ENABLE_TESTING OFF CACHE BOOL "" FORCE)
set(ENABLE_PROGRAMS OFF CACHE BOOL "" FORCE)
set(USE_SHARED_MBEDTLS_LIBRARY OFF CACHE BOOL "" FORCE)
set(USE_STATIC_MBEDTLS_LIBRARY ON CACHE BOOL "" FORCE)
add_subdirectory("${TRANSPORT}/mbedtls" "${CMAKE_CURRENT_BINARY_DIR}/mbedtls" EXCLUDE_FROM_ALL)

# These link checks run before the in-tree static libraries exist. The pinned
# mbedTLS 3.6.5 exposes these APIs, as in Nitro Fetch's native build.
foreach(SYMBOL IN ITEMS
    mbedtls_md_setup mbedtls_net_init mbedtls_rsa_complete
    mbedtls_ssl_conf_alpn_protocols mbedtls_ssl_get_alpn_protocol
    mbedtls_ssl_conf_sni mbedtls_ssl_set_hs_ca_chain
    mbedtls_ssl_set_hs_own_cert mbedtls_ssl_set_hs_authmode
    mbedtls_ssl_set_verify mbedtls_x509_crt_parse_file)
  set(LWS_HAVE_${SYMBOL} 1 CACHE BOOL "" FORCE)
endforeach()
set(LWS_HAVE_mbedtls_internal_aes_encrypt 0 CACHE BOOL "" FORCE)
set(LWS_WITH_MBEDTLS ON CACHE BOOL "" FORCE)
set(LWS_WITH_SSL ON CACHE BOOL "" FORCE)
set(LWS_IPV6 ON CACHE BOOL "" FORCE)
set(LWS_WITH_SHARED OFF CACHE BOOL "" FORCE)
set(LWS_WITH_STATIC ON CACHE BOOL "" FORCE)
set(LWS_WITHOUT_SERVER ON CACHE BOOL "" FORCE)
set(LWS_WITHOUT_TESTAPPS ON CACHE BOOL "" FORCE)
set(LWS_WITHOUT_TEST_SERVER ON CACHE BOOL "" FORCE)
set(LWS_WITHOUT_DAEMONIZE ON CACHE BOOL "" FORCE)
set(LWS_WITH_LIBUV OFF CACHE BOOL "" FORCE)
set(LWS_WITH_ZLIB OFF CACHE BOOL "" FORCE)
set(LWS_WITH_HTTP2 OFF CACHE BOOL "" FORCE)
set(LWS_WITH_SECURE_STREAMS OFF CACHE BOOL "" FORCE)
set(LWS_WITH_EXPORT_LWSTARGETS OFF CACHE BOOL "" FORCE)
set(MBEDTLS_INCLUDE_DIRS "${TRANSPORT}/mbedtls/include" CACHE PATH "" FORCE)
set(MBEDTLS_LIBRARIES mbedtls mbedx509 mbedcrypto CACHE STRING "" FORCE)
set(CMAKE_POLICY_DEFAULT_CMP0052 OLD)
add_subdirectory("${TRANSPORT}/libwebsockets" "${CMAKE_CURRENT_BINARY_DIR}/libwebsockets" EXCLUDE_FROM_ALL)

file(READ "${NITRO_FETCH}/cacert.pem" CA_BUNDLE)
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/cacert_pem.cpp" "
namespace margelo::nitro::nitrofetchwebsockets {
extern const char kCacertPemData[] = R\"CACERT(${CA_BUNDLE})CACERT\";
extern const unsigned int kCacertPemLen = sizeof(kCacertPemData) - 1;
}
")
target_sources(NitroUINetworking PRIVATE
  "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/HybridWebSocket.cpp"
  "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/WebSocketState.cpp"
  "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/WebSocketRuntime.cpp"
  "${NITRO_FETCH}/WebSocketConnection.cpp"
  "${NITRO_FETCH}/LwsContext.cpp"
  "${CMAKE_CURRENT_BINARY_DIR}/cacert_pem.cpp"
)
target_include_directories(NitroUINetworking PUBLIC "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/include" PRIVATE
  "${NITRO_FETCH}"
  "${TRANSPORT}/libwebsockets/include"
  "${CMAKE_CURRENT_BINARY_DIR}/libwebsockets"
  "${TRANSPORT}/mbedtls/include"
  "${NITRO_UI_RUNTIME}/Sources/NitroUIRuntimeCxx/include"
)
target_link_libraries(NitroUINetworking websockets mbedtls mbedx509 mbedcrypto)
