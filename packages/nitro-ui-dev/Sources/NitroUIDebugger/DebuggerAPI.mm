#ifdef NITRO_UI_DEV_TOOLS

#import <NitroUIDebugger/DebuggerAPI.h>

#include "NativeApi.hpp"

namespace debugger = margelo::nitro::dev::debugger;

namespace {

std::string utf8(NSString* text) {
  const char* bytes = text.UTF8String;
  return {bytes, [text lengthOfBytesUsingEncoding:NSUTF8StringEncoding]};
}

NSString* string(const std::string& text) {
  return [[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
}

debugger::NativeApi::Handler requestHandler(void (^handler)(NSString*, NSString*, uint64_t)) {
  return [handler](const std::string& method, const std::string& params, uint64_t ticket) {
    handler(string(method), string(params), ticket);
  };
}

} // namespace

@implementation NitroUIDebuggerAPI

+ (BOOL)registerDomain:(NSString*)domain handler:(void (^)(NSString*, NSString*, uint64_t))handler {
  return debugger::NativeApi::shared().registerDomain(utf8(domain), requestHandler(handler));
}

+ (BOOL)registerPlatformDomainWithHandler:(void (^)(NSString*, NSString*, uint64_t))handler {
  return debugger::NativeApi::shared().registerPlatformDomain(requestHandler(handler));
}

+ (void)emit:(NSString*)domain event:(NSString*)event json:(NSString*)json {
  debugger::NativeApi::shared().emit(utf8(domain), utf8(event), json == nil ? std::nullopt : std::optional(utf8(json)));
}

+ (BOOL)isEnabled:(NSString*)domain {
  return debugger::NativeApi::shared().isEnabled(utf8(domain));
}

+ (void)setEnabledListener:(NSString*)domain listener:(void (^)(BOOL))listener {
  debugger::EnabledListener callback;
  if (listener != nil)
    callback = [listener](bool enabled) { listener(enabled); };
  debugger::NativeApi::shared().setEnabledListener(utf8(domain), std::move(callback));
}

+ (int)addBlob:(uint64_t)ticket data:(NSData*)data {
  std::vector<uint8_t> bytes(data.length);
  if (!bytes.empty())
    [data getBytes:bytes.data() length:bytes.size()];
  return debugger::NativeApi::shared().addBlob(ticket, std::move(bytes));
}

+ (void)succeed:(uint64_t)ticket json:(NSString*)json {
  debugger::NativeApi::shared().succeed(ticket, utf8(json));
}

+ (void)fail:(uint64_t)ticket message:(NSString*)message {
  debugger::NativeApi::shared().fail(ticket, utf8(message));
}

@end

#endif
