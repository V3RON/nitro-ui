#ifdef NITRO_UI_DEV_TOOLS

#import <NitroUIDebugger/DebuggerStartup.h>

#import "DebuggerSocket.h"
#import <UIKit/UIKit.h>
#import <os/log.h>
#include <sys/utsname.h>

#include "Core.hpp"
#include <NitroUIDebugger/Debugger.hpp>

#include <string>

namespace debugger = margelo::nitro::dev::debugger;

namespace {

std::string utf8(NSString* value) {
  return value.UTF8String ?: "";
}

NSString* environment(NSString* name) {
  NSString* value = NSProcessInfo.processInfo.environment[name];
  return value.length > 0 ? value : nil;
}

NSString* machine() {
  utsname system{};
  return uname(&system) == 0 ? @(system.machine) : nil;
}

NSString* stableId() {
  NSString* vendor = UIDevice.currentDevice.identifierForVendor.UUIDString;
  if (vendor != nil)
    return vendor;
  NSString* const key = @"NitroUIDev.debuggerStableId";
  NSString* saved = [NSUserDefaults.standardUserDefaults stringForKey:key];
  if (saved != nil)
    return saved;
  NSString* created = NSUUID.UUID.UUIDString;
  [NSUserDefaults.standardUserDefaults setObject:created forKey:key];
  return created;
}

debugger::Identity identity() {
  UIDevice* device = UIDevice.currentDevice;
  NSString* udid = environment(@"SIMULATOR_UDID");
  debugger::Identity identity;
  identity.platform = "ios";
  identity.appId = utf8(NSBundle.mainBundle.bundleIdentifier);
  identity.stableId = utf8(stableId());
  identity.name = utf8(environment(@"SIMULATOR_DEVICE_NAME") ?: device.name);
  identity.model = utf8(environment(@"SIMULATOR_MODEL_IDENTIFIER") ?: machine() ?: device.model);
  identity.osVersion = utf8(device.systemVersion);
  if (udid != nil)
    identity.simulatorUdid = utf8(udid);
  identity.pid = NSProcessInfo.processInfo.processIdentifier;
  return identity;
}

} // namespace

@implementation NitroUIDebuggerStartup

+ (void)start {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    debugger::start();
    debugger::Core& core = debugger::Core::shared();
    core.setLogger([](const std::string& message) {
      static const os_log_t log = os_log_create("com.margelo.nitroui", "debugger");
      os_log(log, "%{public}s", message.c_str());
    });
    core.routingThread().setTaskWrapper([](const debugger::RoutingThread::Task& task) {
      @autoreleasepool {
        task();
      }
    });
    core.setIdentity(identity());
    // Creating a URL session takes milliseconds that the launch doesn't have to wait for.
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      @autoreleasepool {
        NitroUIDebuggerSocket* socket = [[NitroUIDebuggerSocket alloc] initWithCore:&debugger::Core::shared()];
        debugger::Core::shared().setConnector([socket](const std::string& url) {
          @autoreleasepool {
            NSString* string = @(url.c_str());
            if (string != nil)
              [socket connectToURL:string];
          }
        });
      }
    });
  });
}

+ (void)connectToDevServer:(NSString*)serverURL {
  NSURLComponents* components = [NSURLComponents componentsWithString:serverURL];
  if (components.host.length == 0)
    return;
  components.scheme = [components.scheme.lowercaseString isEqualToString:@"https"] ? @"wss" : @"ws";
  components.path = @"/debugger/device";
  components.query = nil;
  components.fragment = nil;
  debugger::Core::shared().connect(utf8(components.string));
}

@end

#endif
