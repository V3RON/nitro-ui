#pragma once

#ifdef NITRO_UI_DEV_TOOLS

#include <NitroStorage/HybridMMKV.hpp>

#include <mutex>
#include <string>
#include <unordered_map>

namespace margelo::nitro::storage {

class MMKVDebugInstance {
public:
  enum class Type { Unknown, Boolean, Buffer, String, Number };

  static void registerDomain();
  static MMKVDebugInstance* open(const std::string& id, MMKVStore& store);

  std::unique_lock<std::mutex> lock() {
    return std::unique_lock(_mutex);
  }

  void didSet(const std::string& key, Type type);
  void didRemove(const std::string& key);
  void didClear();

private:
  MMKVDebugInstance(const std::string& id, MMKVStore& store);

  static std::string request(std::string_view method, const char* params);
  static std::string listInstances();

  std::string listKeys();
  std::string get(const std::string& key, Type requestedType);
  Type typeOf(const std::string& key) const;
  size_t sizeOf(const std::string& key) const;
  void emit(const char* operation, const std::string* key, Type type = Type::Unknown);

  HybridMMKV _handle;
  std::mutex _mutex;
  std::unordered_map<std::string, Type> _types;
};

} // namespace margelo::nitro::storage

#endif
