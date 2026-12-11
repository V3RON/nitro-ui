#ifdef NITRO_UI_DEV_TOOLS

#include "JsSession.hpp"

#include "Json.hpp"
#include "ReplyChannels.hpp"

#include <stdexcept>
#include <utility>

namespace margelo::nitro::dev::debugger {
namespace {

  class Reply {
  public:
    explicit Reply(Responder respond) : _respond(std::move(respond)) {}
    ~Reply() {
      if (_respond)
        _respond(Result::failure(ErrorCode::TargetUnavailable, "the JS runtime dropped the request"));
    }

    void send(Result result) {
      auto respond = std::exchange(_respond, nullptr);
      respond(std::move(result));
    }

  private:
    Responder _respond;
  };

  template <typename T>
  class ReplyScope {
  public:
    ReplyScope(T*& current, T& reply) : _current(current), _previous(std::exchange(current, &reply)) {}
    ~ReplyScope() { _current = _previous; }

  private:
    T*& _current;
    T* const _previous;
  };

} // namespace

void JsSession::registerDomain(const std::string& name, const DomainHandler& handler) {
  Handler serve = [session = weak_from_this(), dispatcher = _dispatcher, handler](const Request& request, Responder respond) {
    auto reply = std::make_shared<Reply>(std::move(respond));
    if (const auto queue = dispatcher.lock()) {
      queue->runAsync([session, handler, request, reply] {
        if (const auto active = session.lock())
          reply->send(active->serve(handler, request));
      });
    }
  };
  if (!_core.registerJsDomain(_generation, name, 1, std::move(serve))) {
    throw std::runtime_error("cannot register the domain \"" + name + "\": the name is invalid, reserved or already taken");
  }
}

void JsSession::registerLog() {
  _core.registerJsLogDomain(_generation);
}

Result JsSession::serve(const DomainHandler& handler, const Request& request) {
  try {
    Blobs blobs;
    std::string json;
    {
      const ReplyScope scope(_replyBlobs, blobs);
      json = handler.callSync(request.method, request.params);
    }
    if (blobs.empty() || !json::isValid(json))
      return Result::success(std::move(json));
    if (!replyFits(json, blobs.size()))
      return Result::failure(ErrorCode::Internal, "the response is larger than 1 MiB");

    const auto sink = makeBlobSink(_core);
    ReplyChannels channels;
    if (!channels.open(*sink, request, blobs.size()))
      return Result::failure(ErrorCode::Internal, "could not open a channel for a blob");
    Result result = Result::success(std::move(json), channels.ids());
    channels.send(std::move(blobs));
    return result;
  } catch (const jsi::JSError& error) {
    return Result::failureFromText(error.getMessage());
  } catch (const std::exception& error) {
    return Result::failureFromText(error.what());
  } catch (...) {
    return Result::failure(ErrorCode::Internal, "the handler threw");
  }
}

void JsSession::emit(const std::string& domain, const std::string& event, const std::string& json) {
  if (_core.emitFromRuntime(_generation, domain, event, json) || !_core.isEnabled(domain))
    return;
  if (!isValidEvent(domain, event))
    throw std::runtime_error("cannot emit \"" + domain + "." + event + "\": invalid domain or event name");
  if (!json::isValid(json))
    throw std::runtime_error("cannot emit \"" + domain + "." + event + "\": params are not valid JSON");
}

int JsSession::sendBlob(const uint8_t* data, size_t size) {
  if (_replyBlobs == nullptr || _replyBlobs->size() >= kMaxBlobsPerReply)
    return -1;
  if (data == nullptr && size > 0)
    throw std::runtime_error("sendBlob: the ArrayBuffer is detached");
  if (size == 0)
    _replyBlobs->emplace_back();
  else
    _replyBlobs->emplace_back(data, data + size);
  return static_cast<int>(_replyBlobs->size()) - 1;
}

void JsSession::setEnabledListener(const std::string& domain, const Callback<void(bool)>& listener) {
  _core.setJsEnabledListener(_generation, domain, [listener](bool enabled) { listener.callAndForget(enabled); });
}

} // namespace margelo::nitro::dev::debugger

#endif
