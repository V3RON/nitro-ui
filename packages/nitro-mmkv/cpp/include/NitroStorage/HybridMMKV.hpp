#pragma once

#include <NitroStorage/HybridMMKVSpec.hpp>
#include <NitroStorage/MMKVPlatform.hpp>

namespace margelo::nitro::storage {

#ifdef NITRO_UI_DEV_TOOLS
class MMKVDebugInstance;
#endif

class HybridMMKV final : public HybridMMKVSpec {
public:
  explicit HybridMMKV(const std::optional<Configuration>& configuration);

  std::string getId() override;
  double getLength() override;
  double getByteSize() override;
  void set(const std::string& key, const std::variant<bool, ArrayBuffer, std::string, double>& value) override;
  std::optional<std::string> getString(const std::string& key) override;
  std::optional<double> getNumber(const std::string& key) override;
  std::optional<bool> getBoolean(const std::string& key) override;
  std::optional<ArrayBuffer> getBuffer(const std::string& key) override;
  bool contains(const std::string& key) override;
  bool remove(const std::string& key) override;
  std::vector<std::string> getAllKeys() override;
  void clearAll() override;
  void trim() override;

private:
#ifdef NITRO_UI_DEV_TOOLS
  friend class MMKVDebugInstance;
  HybridMMKV(const std::string& id, MMKVStore& store, MMKVDebugInstance* debug);
#endif

  const std::string _id;
  // MMKV owns the process-wide store. Closing it would invalidate other handles for this ID.
  MMKVStore& _store;
#ifdef NITRO_UI_DEV_TOOLS
  MMKVDebugInstance* _debug;
#endif
};

} // namespace margelo::nitro::storage
