#ifdef NITRO_UI_DEV_TOOLS

#include "MMKVDebugDomain.hpp"

#include "MMKVCore.hpp"

#include <NitroUIDebugger/nitro_debug.h>
#include <NitroUIDebuggerJSON/JsonValues.hpp>
#include <NitroUIDebuggerJSON/YYJSON.hpp>

#include <atomic>
#include <charconv>
#include <cmath>
#include <dlfcn.h>
#include <iomanip>
#include <limits>
#include <locale>
#include <map>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <vector>

namespace margelo::nitro::storage {
namespace {

  namespace json = dev::debugger::json;
  using Type = MMKVDebugInstance::Type;
  using Value = std::variant<bool, ArrayBuffer, std::string, double>;
  constexpr char domain[] = "MMKV";

  struct Registry {
    std::mutex mutex;
    std::map<std::string, std::unique_ptr<MMKVDebugInstance>> instances;
    std::atomic<bool> enabled{false};

    static Registry& shared() {
      static auto* const registry = new Registry();
      return *registry;
    }
  };

  const nd_api_v1* debuggerApi() {
    static const nd_api_v1* const api = [] {
      auto getter = reinterpret_cast<nd_api_v1_getter>(dlsym(RTLD_DEFAULT, "nitro_debug_api_v1"));
      return getter != nullptr ? getter() : nullptr;
    }();
    return api;
  }

  std::string_view name(Type type) {
    switch (type) {
      case Type::Boolean: return "boolean";
      case Type::Buffer: return "buffer";
      case Type::String: return "string";
      case Type::Number: return "number";
      case Type::Unknown: return "unknown";
    }
  }

  std::string readString(yyjson_val* value, const char* error) {
    if (!yyjson_is_str(value))
      throw std::invalid_argument(error);
    return {yyjson_get_str(value), yyjson_get_len(value)};
  }

  Type readType(yyjson_val* value) {
    const std::string type = readString(value, "type must be a string");
    for (Type candidate : {Type::Boolean, Type::Buffer, Type::String, Type::Number}) {
      if (type == name(candidate))
        return candidate;
    }
    throw std::invalid_argument("type must be boolean, buffer, string or number");
  }

  double readNumber(yyjson_val* value) {
    if (yyjson_is_num(value))
      return yyjson_get_num(value);
    if (yyjson_equals_str(value, "NaN"))
      return std::numeric_limits<double>::quiet_NaN();
    if (yyjson_equals_str(value, "Infinity"))
      return std::numeric_limits<double>::infinity();
    if (yyjson_equals_str(value, "-Infinity"))
      return -std::numeric_limits<double>::infinity();
    throw std::invalid_argument("value must be a number, NaN, Infinity or -Infinity");
  }

  std::string numberJSON(double value) {
    if (std::isnan(value))
      return "\"NaN\"";
    if (std::isinf(value))
      return value < 0 ? "\"-Infinity\"" : "\"Infinity\"";
    std::ostringstream stream;
    stream.imbue(std::locale::classic());
    stream << std::setprecision(std::numeric_limits<double>::max_digits10) << value;
    return stream.str();
  }

  ArrayBuffer decodeBuffer(const std::string& hex) {
    if (hex.size() % 2 != 0)
      throw std::invalid_argument("value must contain pairs of hexadecimal digits");

    auto bytes = ArrayBuffer::allocate(hex.size() / 2);
    for (size_t i = 0; i < bytes.size(); ++i) {
      const auto* start = hex.data() + 2 * i;
      const auto result = std::from_chars(start, start + 2, bytes.data()[i], 16);
      if (result.ec != std::errc() || result.ptr != start + 2)
        throw std::invalid_argument("value must contain pairs of hexadecimal digits");
    }
    return bytes;
  }

  std::string bufferJSON(const ArrayBuffer& bytes) {
    constexpr std::string_view digits = "0123456789abcdef";
    std::string result;
    result.reserve(bytes.size() * 2 + 2);
    result += '"';
    const auto* data = bytes.data();
    for (size_t i = 0; i < bytes.size(); ++i) {
      const uint8_t byte = data[i];
      result += digits[byte >> 4];
      result += digits[byte & 0x0F];
    }
    result += '"';
    return result;
  }

  Value readValue(yyjson_val* value, Type type) {
    switch (type) {
      case Type::Boolean:
        if (!yyjson_is_bool(value))
          throw std::invalid_argument("value must be a boolean");
        return yyjson_get_bool(value);
      case Type::Buffer:
        return decodeBuffer(readString(value, "value must be a hexadecimal string"));
      case Type::String:
        return readString(value, "value must be a string");
      case Type::Number:
        return readNumber(value);
      case Type::Unknown:
        throw std::invalid_argument("type is required");
    }
  }

} // namespace

MMKVDebugInstance::MMKVDebugInstance(const std::string& id, MMKVStore& store) : _handle(id, store, this) {}

void MMKVDebugInstance::registerDomain() {
  const auto* api = debuggerApi();
  if (api == nullptr)
    return;

  const int result = api->register_domain(domain, [](void*, const char* method, const char* params, nd_reply_fn reply, void* context) {
    try {
      const std::string json = request(method, params);
      reply(context, json.c_str(), nullptr);
    } catch (const std::invalid_argument& error) {
      const std::string message = std::string("InvalidParams: ") + error.what();
      reply(context, nullptr, message.c_str());
    } catch (const std::exception& error) {
      reply(context, nullptr, error.what());
    }
  }, nullptr);
  if (result == 0) {
    api->set_enabled_listener(domain, [](void*, int enabled) {
      Registry::shared().enabled.store(enabled != 0, std::memory_order_relaxed);
    }, nullptr);
  }
}

MMKVDebugInstance* MMKVDebugInstance::open(const std::string& id, MMKVStore& store) {
  auto& registry = Registry::shared();
  const std::lock_guard lock(registry.mutex);
  auto& instance = registry.instances[id];
  if (!instance)
    instance.reset(new MMKVDebugInstance(id, store));
  return instance.get();
}

void MMKVDebugInstance::didSet(const std::string& key, Type type) {
  _types.insert_or_assign(key, type);
  emit("set", &key, type);
}

void MMKVDebugInstance::didRemove(const std::string& key) {
  _types.erase(key);
  emit("delete", &key);
}

void MMKVDebugInstance::didClear() {
  _types.clear();
  emit("clear", nullptr);
}

void MMKVDebugInstance::emit(const char* operation, const std::string* key, Type type) {
  if (!Registry::shared().enabled.load(std::memory_order_relaxed))
    return;
  auto event = json::Object().string("id", _handle._id).string("operation", operation);
  if (key != nullptr)
    event.string("key", *key);
  if (type != Type::Unknown)
    event.string("type", name(type));
  debuggerApi()->emit(domain, "changed", event.str().c_str());
}

std::string MMKVDebugInstance::request(std::string_view method, const char* params) {
  if (method == "MMKV.listInstances")
    return listInstances();

  if (method != "MMKV.listKeys" && method != "MMKV.get" && method != "MMKV.set" && method != "MMKV.delete")
    throw std::runtime_error("MethodNotFound: no such MMKV method");

  const std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)> doc(
      yyjson_read(params, std::char_traits<char>::length(params), YYJSON_READ_NOFLAG), &yyjson_doc_free);
  auto* root = yyjson_doc_get_root(doc.get());
  if (!yyjson_is_obj(root))
    throw std::invalid_argument("params must be an object");

  const auto id = readString(yyjson_obj_get(root, "id"), "id must be a string");
  auto& registry = Registry::shared();
  MMKVDebugInstance* instance;
  {
    const std::lock_guard lock(registry.mutex);
    const auto found = registry.instances.find(id);
    if (found == registry.instances.end())
      throw std::invalid_argument("no open MMKV instance with this id");
    instance = found->second.get();
  }

  if (method == "MMKV.listKeys")
    return instance->listKeys();

  const auto key = readString(yyjson_obj_get(root, "key"), "key must be a string");
  if (key.empty())
    throw std::invalid_argument("key must be nonempty");
  if (method == "MMKV.delete")
    return json::Object().boolean("deleted", instance->_handle.remove(key)).str();

  auto* type = yyjson_obj_get(root, "type");
  if (method == "MMKV.get")
    return instance->get(key, type != nullptr ? readType(type) : Type::Unknown);

  instance->_handle.set(key, readValue(yyjson_obj_get(root, "value"), readType(type)));
  return "{}";
}

std::string MMKVDebugInstance::listInstances() {
  std::vector<std::string> instances;
  auto& registry = Registry::shared();
  const std::lock_guard lock(registry.mutex);
  for (const auto& [id, instance] : registry.instances) {
    const auto guard = instance->lock();
    instances.push_back(json::Object()
                            .string("id", id)
                            .number("length", instance->_handle._store.count())
                            .number("byteSize", instance->_handle._store.actualSize())
                            .str());
  }
  return json::Object().raw("instances", json::array(instances)).str();
}

std::string MMKVDebugInstance::listKeys() {
  const auto guard = lock();
  std::vector<std::string> keys;
  for (const auto& key : _handle.getAllKeys()) {
    keys.push_back(json::Object().string("key", key).string("type", name(typeOf(key))).number("byteSize", sizeOf(key)).str());
  }
  return json::Object().raw("keys", json::array(keys)).str();
}

MMKVDebugInstance::Type MMKVDebugInstance::typeOf(const std::string& key) const {
  const auto found = _types.find(key);
  return found == _types.end() ? Type::Unknown : found->second;
}

size_t MMKVDebugInstance::sizeOf(const std::string& key) const {
#if defined(__APPLE__)
  return getMMKVPlatformValueSize(_handle._store, key);
#else
  std::string scratch;
  const auto encoded = encodeMMKVString(key, scratch);
  return _handle._store.getValueSize(encoded, false);
#endif
}

std::string MMKVDebugInstance::get(const std::string& key, Type requested) {
  const auto guard = lock();
  if (!_handle.contains(key))
    return json::Object().boolean("found", false).str();

  const Type known = typeOf(key);
  if (known != Type::Unknown && requested != Type::Unknown && requested != known)
    throw std::invalid_argument("requested type does not match the stored value");

  const Type type = requested == Type::Unknown ? known : requested;
  const auto size = sizeOf(key);
  std::string value;
  switch (type) {
    case Type::Boolean:
      if (size == 1) {
        if (auto boolean = _handle.getBoolean(key))
          value = *boolean ? "true" : "false";
      }
      break;
    case Type::Buffer:
      if (auto buffer = _handle.getBuffer(key))
        value = bufferJSON(*buffer);
      break;
    case Type::String:
      if (auto string = _handle.getString(key))
        value = json::quote(*string);
      break;
    case Type::Number:
      if (size == sizeof(double)) {
        if (auto number = _handle.getNumber(key))
          value = numberJSON(*number);
      }
      break;
    case Type::Unknown:
      throw std::invalid_argument("type is required for a value written before this process");
  }
  if (value.empty())
    throw std::invalid_argument("could not read the value as the requested type");
  return json::Object().boolean("found", true).string("type", name(type)).number("byteSize", size).raw("value", value).str();
}

} // namespace margelo::nitro::storage

extern "C" void nitro_mmkv_debugger_register(void) {
  margelo::nitro::storage::MMKVDebugInstance::registerDomain();
}

#endif
