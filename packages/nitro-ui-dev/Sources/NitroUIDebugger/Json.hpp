#pragma once

#include "Types.hpp"

#include <NitroUIDebuggerJSON/JsonValues.hpp>

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace margelo::nitro::dev::debugger::json {

bool isValid(std::string_view text);

struct Message {
  std::optional<std::string> rawId;
  int64_t id = 0;
  std::optional<std::string> method;
  std::string params = "null";
  std::string result = "null";
  std::optional<Error> error;
  std::vector<std::string> channels;
};

std::optional<Message> parseMessage(std::string_view text);

std::string request(int64_t id, std::string_view method, const std::optional<std::string>& params);
std::string response(std::string_view rawId, const Result& result);
std::string event(std::string_view method, const std::optional<std::string>& params, const std::vector<std::string>& channels = {});

} // namespace margelo::nitro::dev::debugger::json
