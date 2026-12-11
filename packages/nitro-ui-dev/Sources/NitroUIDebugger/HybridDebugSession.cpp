#ifdef NITRO_UI_DEV_TOOLS

#include "HybridDebugSession.hpp"

namespace margelo::nitro::dev::debugger {

double HybridDebugSession::getGeneration() {
  if (const auto session = _session.lock())
    return session->generation();
  return 0;
}

void HybridDebugSession::registerDomain(const std::string& name, const JsSession::DomainHandler& handler) {
  if (const auto session = _session.lock())
    session->registerDomain(name, handler);
}

void HybridDebugSession::registerLog() {
  if (const auto session = _session.lock())
    session->registerLog();
}

void HybridDebugSession::emit(const std::string& domain, const std::string& event, const std::string& json) {
  if (const auto session = _session.lock())
    session->emit(domain, event, json);
}

double HybridDebugSession::sendBlob(const ArrayBuffer& data) {
  if (const auto session = _session.lock())
    return session->sendBlob(data.data(), data.size());
  return -1;
}

void HybridDebugSession::setEnabledListener(const std::string& domain, const Callback<void(bool)>& listener) {
  if (const auto session = _session.lock())
    session->setEnabledListener(domain, listener);
}

} // namespace margelo::nitro::dev::debugger

#endif
