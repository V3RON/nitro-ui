#pragma once

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace margelo::nitro::dev::debugger::json {

std::string quote(std::string_view value);

std::string array(const std::vector<std::string>& rawItems);

class Object {
public:
  Object& string(std::string_view key, std::string_view value);
  Object& number(std::string_view key, int64_t value);
  Object& boolean(std::string_view key, bool value);
  Object& raw(std::string_view key, std::string_view rawJson);
  std::string str() const {
    return "{" + _body + "}";
  }

private:
  std::string _body;
};

} // namespace margelo::nitro::dev::debugger::json
