#pragma once

#include "Core.hpp"

#include <NitroModules/Callback.hpp>
#include <NitroModules/Dispatcher.hpp>

namespace margelo::nitro::dev::debugger {

class JsSession final : public std::enable_shared_from_this<JsSession> {
public:
  using DomainHandler = Callback<std::string(const std::string&, const std::string&)>;

  JsSession(Core& core, int generation, const std::shared_ptr<Dispatcher>& dispatcher)
      : _core(core), _generation(generation), _dispatcher(dispatcher) {}

  int generation() const { return _generation; }
  void registerDomain(const std::string& name, const DomainHandler& handler);
  void registerLog();
  void emit(const std::string& domain, const std::string& event, const std::string& json);
  int sendBlob(const uint8_t* data, size_t size);
  void setEnabledListener(const std::string& domain, const Callback<void(bool)>& listener);

private:
  using Blobs = std::vector<std::vector<uint8_t>>;
  Result serve(const DomainHandler& handler, const Request& request);

  Core& _core;
  const int _generation;
  const std::weak_ptr<Dispatcher> _dispatcher;
  Blobs* _replyBlobs = nullptr;
};

} // namespace margelo::nitro::dev::debugger
