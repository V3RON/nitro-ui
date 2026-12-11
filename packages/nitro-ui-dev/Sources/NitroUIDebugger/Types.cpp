#ifdef NITRO_UI_DEV_TOOLS

#include "Types.hpp"

namespace margelo::nitro::dev::debugger {

std::string_view errorCodeName(ErrorCode code) {
  switch (code) {
    case ErrorCode::TargetUnavailable:
      return "TargetUnavailable";
    case ErrorCode::MethodNotFound:
      return "MethodNotFound";
    case ErrorCode::InvalidParams:
      return "InvalidParams";
    case ErrorCode::Timeout:
      return "Timeout";
    case ErrorCode::Internal:
      return "Internal";
  }
  return "Internal";
}

Result Result::success(std::string json, std::vector<std::string> channels) {
  return Result{std::move(json), std::nullopt, std::move(channels)};
}

Result Result::failure(ErrorCode code, std::string message) {
  return Result{"null", Error{std::string(errorCodeName(code)), std::move(message)}, {}};
}

Result Result::failureFromText(std::string_view text) {
  for (auto code :
       {ErrorCode::TargetUnavailable, ErrorCode::MethodNotFound, ErrorCode::InvalidParams, ErrorCode::Timeout, ErrorCode::Internal}) {
    const std::string prefix = std::string(errorCodeName(code)) + ": ";
    if (text.starts_with(prefix))
      return failure(code, std::string(text.substr(prefix.size())));
  }
  return failure(ErrorCode::Internal, std::string(text));
}

} // namespace margelo::nitro::dev::debugger

#endif
