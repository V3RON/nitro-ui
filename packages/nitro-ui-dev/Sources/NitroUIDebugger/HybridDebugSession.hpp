#pragma once

#include "JsSession.hpp"

#include <NitroUIDebugger/HybridDebugSessionSpec.hpp>

namespace margelo::nitro::dev::debugger {

class HybridDebugSession final : public HybridDebugSessionSpec {
public:
  explicit HybridDebugSession(SessionRuntime runtime) : _session(std::move(runtime.session)) {}

  double getGeneration() override;
  void registerDomain(const std::string& name, const JsSession::DomainHandler& handler) override;
  void registerLog() override;
  void emit(const std::string& domain, const std::string& event, const std::string& json) override;
  double sendBlob(const ArrayBuffer& data) override;
  void setEnabledListener(const std::string& domain, const Callback<void(bool)>& listener) override;

private:
  std::weak_ptr<JsSession> _session;
};

} // namespace margelo::nitro::dev::debugger
