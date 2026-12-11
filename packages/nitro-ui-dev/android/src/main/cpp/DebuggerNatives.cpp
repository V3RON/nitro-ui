#include <NitroUIDebugger/DebuggerNatives.hpp>

#include <NitroUIDebugger/Debugger.hpp>

#include "Core.hpp"
#include "NativeApi.hpp"

#include <android/log.h>
#include <fbjni/fbjni.h>

#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace margelo::nitro::dev::debugger {

namespace {

  using namespace facebook::jni;

  void log(const std::string& message) {
    __android_log_print(ANDROID_LOG_INFO, "NitroUIDev", "%s", message.c_str());
  }

  std::string toString(alias_ref<jbyteArray> bytes) {
    std::string out(bytes->size(), '\0');
    if (!out.empty())
      bytes->getRegion(0, static_cast<jsize>(out.size()), reinterpret_cast<jbyte*>(out.data()));
    return out;
  }

  local_ref<jbyteArray> toByteArray(const void* data, size_t size) {
    auto array = JArrayByte::newArray(size);
    if (size != 0)
      array->setRegion(0, static_cast<jsize>(size), static_cast<const jbyte*>(data));
    return array;
  }

  void onRoutingThread(RoutingThread::Task call) {
    RoutingThread& thread = Core::shared().routingThread();
    auto run = [call = std::move(call)] {
      try {
        call();
      } catch (const std::exception& error) {
        log(std::string("the debugger's socket failed: ") + error.what());
      }
    };
    if (thread.isCurrent()) {
      run();
    } else {
      thread.post(std::move(run));
    }
  }

  struct JDebuggerNative : JavaClass<JDebuggerNative> {
    static constexpr auto kJavaDescriptor = "Lcom/margelo/nitro/dev/DebuggerNative;";

    static void sendText(jlong socket, const void* data, size_t size) {
      static const auto function = javaClassStatic()->getStaticMethod<void(jlong, alias_ref<jbyteArray>)>("sendText");
      function(javaClassStatic(), socket, toByteArray(data, size));
    }

    static void sendBinary(jlong socket, const void* data, size_t size) {
      static const auto function = javaClassStatic()->getStaticMethod<void(jlong, alias_ref<jbyteArray>)>("sendBinary");
      function(javaClassStatic(), socket, toByteArray(data, size));
    }

    static void sendPing(jlong socket, const void* data, size_t size) {
      static const auto function = javaClassStatic()->getStaticMethod<void(jlong, alias_ref<jbyteArray>)>("sendPing");
      function(javaClassStatic(), socket, toByteArray(data, size));
    }

    static void close(jlong socket, uint16_t code, const std::string& reason) {
      static const auto function = javaClassStatic()->getStaticMethod<void(jlong, jint, alias_ref<jbyteArray>)>("close");
      function(javaClassStatic(), socket, code, toByteArray(reason.data(), reason.size()));
    }
  };

  class SocketTransport final : public Transport {
  public:
    explicit SocketTransport(jlong socket) : _socket(socket) {}

    void sendText(std::string text) override {
      onRoutingThread([socket = _socket, text = std::move(text)] { JDebuggerNative::sendText(socket, text.data(), text.size()); });
    }

    void sendBinary(std::vector<uint8_t> frame) override {
      onRoutingThread(
          [socket = _socket, frame = std::move(frame)] { JDebuggerNative::sendBinary(socket, frame.data(), frame.size()); });
    }

    void sendPing(const std::string& payload) override {
      onRoutingThread([socket = _socket, payload] { JDebuggerNative::sendPing(socket, payload.data(), payload.size()); });
    }

    void close(uint16_t code, const std::string& reason) override {
      onRoutingThread([socket = _socket, code, reason] { JDebuggerNative::close(socket, code, reason); });
    }

  private:
    const jlong _socket;
  };

  void nativeSetIdentity(alias_ref<jclass>, alias_ref<jbyteArray> appId, alias_ref<jbyteArray> stableId, alias_ref<jbyteArray> name,
                         alias_ref<jbyteArray> model, alias_ref<jbyteArray> osVersion, alias_ref<jbyteArray> avdName, jint pid) {
    Identity identity;
    identity.platform = "android";
    identity.appId = toString(appId);
    identity.stableId = toString(stableId);
    identity.name = toString(name);
    identity.model = toString(model);
    identity.osVersion = toString(osVersion);
    if (avdName)
      identity.avdName = toString(avdName);
    identity.pid = pid;
    Core::shared().setIdentity(std::move(identity));
  }

  jlong nativeOpened(alias_ref<jclass>, jlong socket, alias_ref<jbyteArray> url) {
    registerIntegrations();
    return static_cast<jlong>(Core::shared().transportOpened(std::make_shared<SocketTransport>(socket), toString(url)));
  }

  void nativeText(alias_ref<jclass>, jlong connection, alias_ref<jbyteArray> text) {
    Core::shared().transportText(static_cast<uint64_t>(connection), toString(text));
  }

  void nativeBinary(alias_ref<jclass>, jlong connection, alias_ref<jbyteArray> frame) {
    std::vector<uint8_t> bytes(frame->size());
    frame->getRegion(0, static_cast<jsize>(bytes.size()), reinterpret_cast<jbyte*>(bytes.data()));
    Core::shared().transportBinary(static_cast<uint64_t>(connection), std::move(bytes));
  }

  void nativePong(alias_ref<jclass>, jlong connection, alias_ref<jbyteArray> payload) {
    Core::shared().transportPong(static_cast<uint64_t>(connection), toString(payload));
  }

  void nativeClosed(alias_ref<jclass>, jlong connection) {
    Core::shared().transportClosed(static_cast<uint64_t>(connection));
  }

  struct JDebuggerApi : JavaClass<JDebuggerApi> {
    static constexpr auto kJavaDescriptor = "Lcom/margelo/nitro/dev/DebuggerApi;";
  };

  struct JRequestCallback : JavaClass<JRequestCallback> {
    static constexpr auto kJavaDescriptor = "Lcom/margelo/nitro/dev/DebuggerApi$RequestCallback;";
  };

  struct JEnabledCallback : JavaClass<JEnabledCallback> {
    static constexpr auto kJavaDescriptor = "Lcom/margelo/nitro/dev/DebuggerApi$EnabledCallback;";
  };

  NativeApi::Handler requestHandler(alias_ref<JRequestCallback> handler) {
    static const auto onRequest =
        JRequestCallback::javaClassStatic()->getMethod<void(alias_ref<jbyteArray>, alias_ref<jbyteArray>, jlong)>("onRequest");
    auto callback = std::make_shared<global_ref<JRequestCallback>>(make_global(handler));
    return [callback](const std::string& method, const std::string& params, uint64_t ticket) {
      try {
        auto methodBytes = toByteArray(method.data(), method.size());
        auto paramsBytes = toByteArray(params.data(), params.size());
        onRequest(*callback, methodBytes, paramsBytes, static_cast<jlong>(ticket));
      } catch (const std::exception& error) {
        NativeApi::shared().fail(ticket, error.what());
      }
    };
  }

  jboolean nativeRegister(alias_ref<jclass>, alias_ref<jbyteArray> domain, alias_ref<JRequestCallback> handler) {
    return NativeApi::shared().registerDomain(toString(domain), requestHandler(handler));
  }

  jboolean nativeRegisterPlatform(alias_ref<jclass>, alias_ref<JRequestCallback> handler) {
    return NativeApi::shared().registerPlatformDomain(requestHandler(handler));
  }

  void nativeEmit(alias_ref<jclass>, alias_ref<jbyteArray> domain, alias_ref<jbyteArray> event, alias_ref<jbyteArray> params) {
    NativeApi::shared().emit(toString(domain), toString(event), params ? std::optional(toString(params)) : std::nullopt);
  }

  jboolean nativeIsEnabled(alias_ref<jclass>, alias_ref<jbyteArray> domain) {
    return NativeApi::shared().isEnabled(toString(domain));
  }

  void nativeSetEnabledListener(alias_ref<jclass>, alias_ref<jbyteArray> domain, alias_ref<JEnabledCallback> listener) {
    EnabledListener enabled;
    if (listener) {
      static const auto onEnabled = JEnabledCallback::javaClassStatic()->getMethod<void(jboolean)>("onEnabled");
      auto callback = std::make_shared<global_ref<JEnabledCallback>>(make_global(listener));
      enabled = [callback](bool value) { onEnabled(*callback, value ? JNI_TRUE : JNI_FALSE); };
    }
    NativeApi::shared().setEnabledListener(toString(domain), std::move(enabled));
  }

  jint nativeAddBlob(alias_ref<jclass>, jlong ticket, alias_ref<jbyteArray> data) {
    std::vector<uint8_t> bytes(data->size());
    if (!bytes.empty())
      data->getRegion(0, static_cast<jsize>(bytes.size()), reinterpret_cast<jbyte*>(bytes.data()));
    return NativeApi::shared().addBlob(static_cast<uint64_t>(ticket), std::move(bytes));
  }

  void nativeSuccess(alias_ref<jclass>, jlong ticket, alias_ref<jbyteArray> json) {
    NativeApi::shared().succeed(static_cast<uint64_t>(ticket), toString(json));
  }

  void nativeFailure(alias_ref<jclass>, jlong ticket, alias_ref<jbyteArray> message) {
    NativeApi::shared().fail(static_cast<uint64_t>(ticket), toString(message));
  }

} // namespace

void registerNatives() {
  JDebuggerNative::javaClassStatic()->registerNatives({
      makeNativeMethod("nativeSetIdentity", nativeSetIdentity),
      makeNativeMethod("nativeOpened", nativeOpened),
      makeNativeMethod("nativeText", nativeText),
      makeNativeMethod("nativeBinary", nativeBinary),
      makeNativeMethod("nativePong", nativePong),
      makeNativeMethod("nativeClosed", nativeClosed),
  });

  auto api = JDebuggerApi::javaClassStatic();
  api->registerNatives({
      makeNativeMethod("nativeRegister", nativeRegister),
      makeNativeMethod("nativeRegisterPlatform", nativeRegisterPlatform),
      makeNativeMethod("nativeEmit", nativeEmit),
      makeNativeMethod("nativeIsEnabled", nativeIsEnabled),
      makeNativeMethod("nativeSetEnabledListener", nativeSetEnabledListener),
      makeNativeMethod("nativeAddBlob", nativeAddBlob),
      makeNativeMethod("nativeSuccess", nativeSuccess),
      makeNativeMethod("nativeFailure", nativeFailure),
  });

  Core& core = Core::shared();
  core.setLogger(log);
  core.routingThread().setTaskWrapper([](const RoutingThread::Task& task) {
    // The routing thread stays attached for as long as it runs, so its tasks can call into Java.
    thread_local ThreadScope scope;
    task();
  });
  api->getStaticMethod<void()>("install")(api);
}

} // namespace margelo::nitro::dev::debugger
