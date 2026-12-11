#ifdef NITRO_UI_DEV_TOOLS

#include "Json.hpp"

#include <NitroUIDebuggerJSON/YYJSON.hpp>

#include <charconv>
#include <memory>

namespace margelo::nitro::dev::debugger::json {
namespace {

  constexpr yyjson_read_flag kReadFlags = YYJSON_READ_NUMBER_AS_RAW;

  using Document = std::unique_ptr<yyjson_doc, decltype(&yyjson_doc_free)>;

  Document read(std::string_view text) {
    return Document(yyjson_read_opts(const_cast<char*>(text.data()), text.size(), kReadFlags, nullptr, nullptr), &yyjson_doc_free);
  }

  bool isSpace(char character) {
    return character == ' ' || character == '\t' || character == '\n' || character == '\r';
  }

  size_t skipSpace(std::string_view json, size_t at) {
    while (at < json.size() && isSpace(json[at]))
      at++;
    return at;
  }

  size_t stringEnd(std::string_view json, size_t at) {
    for (at++; json[at] != '"'; at++) {
      if (json[at] == '\\')
        at++;
    }
    return at + 1;
  }

  size_t valueEnd(std::string_view json, size_t at) {
    if (json[at] == '"')
      return stringEnd(json, at);
    if (json[at] != '{' && json[at] != '[')
      return json.find_first_of(",}] \t\n\r", at);
    size_t depth = 0;
    while (true) {
      const char character = json[at];
      if (character == '"') {
        at = stringEnd(json, at);
        continue;
      }
      at++;
      if (character == '{' || character == '[')
        depth++;
      if ((character == '}' || character == ']') && --depth == 0)
        return at;
    }
  }

  class MemberValues {
  public:
    explicit MemberValues(std::string_view validObject) : _json(validObject), _at(skipSpace(_json, 0)) {}

    std::string_view next() {
      const size_t key = skipSpace(_json, _at + 1);
      const size_t colon = skipSpace(_json, stringEnd(_json, key));
      const size_t value = skipSpace(_json, colon + 1);
      const size_t end = valueEnd(_json, value);
      _at = skipSpace(_json, end);
      return _json.substr(value, end - value);
    }

  private:
    const std::string_view _json;
    size_t _at;
  };

  void takeRawMembers(std::string_view text, yyjson_val* root, Message& message) {
    MemberValues values(text);
    bool hasParams = false;
    bool hasResult = false;
    size_t index = 0;
    size_t count = 0;
    yyjson_val* key = nullptr;
    yyjson_val* value = nullptr;
    yyjson_obj_foreach(root, index, count, key, value) {
      const std::string_view raw = values.next();
      if (!hasParams && yyjson_equals_str(key, "params")) {
        message.params = raw;
        hasParams = true;
      } else if (!hasResult && yyjson_equals_str(key, "result")) {
        message.result = raw;
        hasResult = true;
      }
    }
  }

  std::optional<std::string> stringOf(yyjson_val* value) {
    if (!yyjson_is_str(value))
      return std::nullopt;
    std::string out(yyjson_get_str(value), yyjson_get_len(value));
    if (out.find('\0') != std::string::npos)
      return std::nullopt;
    return out;
  }

  std::string quotedArray(const std::vector<std::string>& values) {
    std::vector<std::string> items;
    items.reserve(values.size());
    for (const auto& value : values)
      items.push_back(quote(value));
    return array(items);
  }

} // namespace

bool isValid(std::string_view text) {
  return read(text) != nullptr;
}

std::optional<Message> parseMessage(std::string_view text) {
  const Document doc = read(text);
  if (doc == nullptr)
    return std::nullopt;
  yyjson_val* root = yyjson_doc_get_root(doc.get());
  if (!yyjson_is_obj(root))
    return std::nullopt;

  Message message;
  if (yyjson_val* id = yyjson_obj_get(root, "id")) {
    if (!yyjson_is_raw(id))
      return std::nullopt;
    const std::string raw(yyjson_get_raw(id), yyjson_get_len(id));
    const auto parsed = std::from_chars(raw.data(), raw.data() + raw.size(), message.id);
    if (parsed.ec != std::errc() || parsed.ptr != raw.data() + raw.size())
      return std::nullopt;
    message.rawId = raw;
  }
  if (yyjson_val* method = yyjson_obj_get(root, "method")) {
    message.method = stringOf(method);
    if (!message.method)
      return std::nullopt;
  }
  if (!message.rawId && !message.method)
    return std::nullopt;
  if (yyjson_obj_get(root, "params") != nullptr || yyjson_obj_get(root, "result") != nullptr) {
    takeRawMembers(text, root, message);
  }
  if (yyjson_val* error = yyjson_obj_get(root, "error"); error != nullptr && !yyjson_is_null(error)) {
    message.error =
        Error{stringOf(yyjson_obj_get(error, "code")).value_or("Internal"), stringOf(yyjson_obj_get(error, "message")).value_or("")};
  }
  if (yyjson_val* channels = yyjson_obj_get(root, "channels"); yyjson_is_arr(channels)) {
    size_t index = 0;
    size_t count = 0;
    yyjson_val* item = nullptr;
    yyjson_arr_foreach(channels, index, count, item) {
      auto channel = stringOf(item);
      if (!channel)
        return std::nullopt;
      message.channels.push_back(std::move(*channel));
    }
  }
  return message;
}

std::string request(int64_t id, std::string_view method, const std::optional<std::string>& params) {
  Object object;
  object.number("id", id).string("method", method);
  if (params)
    object.raw("params", *params);
  return object.str();
}

std::string response(std::string_view rawId, const Result& result) {
  Object object;
  object.raw("id", rawId);
  if (result.error) {
    object.raw("error", Object().string("code", result.error->code).string("message", result.error->message).str());
  } else {
    object.raw("result", result.json);
  }
  if (!result.channels.empty())
    object.raw("channels", quotedArray(result.channels));
  return object.str();
}

std::string event(std::string_view method, const std::optional<std::string>& params, const std::vector<std::string>& channels) {
  Object object;
  object.string("method", method);
  if (params)
    object.raw("params", *params);
  if (!channels.empty())
    object.raw("channels", quotedArray(channels));
  return object.str();
}

} // namespace margelo::nitro::dev::debugger::json

#endif
