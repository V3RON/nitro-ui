#ifdef NITRO_UI_DEV_TOOLS

#include <NitroUIDebuggerJSON/JsonValues.hpp>

namespace margelo::nitro::dev::debugger::json {
namespace {

  size_t utf8SequenceLength(std::string_view s, size_t at) {
    const auto byte = [&](size_t i) { return static_cast<unsigned char>(s[i]); };
    const unsigned char first = byte(at);
    if (first < 0x80)
      return 1;
    size_t length = 0;
    unsigned char low = 0x80;
    unsigned char high = 0xBF;
    if (first >= 0xC2 && first <= 0xDF) {
      length = 2;
    } else if (first >= 0xE0 && first <= 0xEF) {
      length = 3;
      if (first == 0xE0)
        low = 0xA0;
      if (first == 0xED)
        high = 0x9F;
    } else if (first >= 0xF0 && first <= 0xF4) {
      length = 4;
      if (first == 0xF0)
        low = 0x90;
      if (first == 0xF4)
        high = 0x8F;
    } else {
      return 0;
    }
    if (at + length > s.size())
      return 0;
    if (byte(at + 1) < low || byte(at + 1) > high)
      return 0;
    for (size_t i = 2; i < length; i++) {
      if (byte(at + i) < 0x80 || byte(at + i) > 0xBF)
        return 0;
    }
    return length;
  }

  void appendAscii(std::string& out, char character) {
    switch (character) {
      case '"':
        out += "\\\"";
        return;
      case '\\':
        out += "\\\\";
        return;
      case '\b':
        out += "\\b";
        return;
      case '\t':
        out += "\\t";
        return;
      case '\n':
        out += "\\n";
        return;
      case '\f':
        out += "\\f";
        return;
      case '\r':
        out += "\\r";
        return;
      default:
        break;
    }
    const auto byte = static_cast<unsigned char>(character);
    if (byte >= 0x20) {
      out += character;
      return;
    }
    static constexpr char kHex[] = "0123456789ABCDEF";
    out += "\\u00";
    out += kHex[byte >> 4];
    out += kHex[byte & 0xF];
  }

} // namespace

std::string quote(std::string_view value) {
  std::string out;
  out.reserve(value.size() + 2);
  out += '"';
  for (size_t i = 0; i < value.size();) {
    const size_t length = utf8SequenceLength(value, i);
    if (length == 0) {
      out += "\xEF\xBF\xBD";
      i++;
      continue;
    }
    if (length == 1) {
      appendAscii(out, value[i]);
    } else {
      out += value.substr(i, length);
    }
    i += length;
  }
  out += '"';
  return out;
}

std::string array(const std::vector<std::string>& rawItems) {
  std::string out = "[";
  for (const auto& item : rawItems) {
    if (out.size() > 1)
      out += ',';
    out += item;
  }
  return out + "]";
}

Object& Object::raw(std::string_view key, std::string_view rawJson) {
  if (!_body.empty())
    _body += ',';
  _body += quote(key);
  _body += ':';
  _body += rawJson;
  return *this;
}

Object& Object::string(std::string_view key, std::string_view value) {
  return raw(key, quote(value));
}

Object& Object::number(std::string_view key, int64_t value) {
  return raw(key, std::to_string(value));
}

Object& Object::boolean(std::string_view key, bool value) {
  return raw(key, value ? "true" : "false");
}

} // namespace margelo::nitro::dev::debugger::json

#endif
