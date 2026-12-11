#pragma once

#import <Foundation/Foundation.h>

#include "Core.hpp"

NS_ASSUME_NONNULL_BEGIN

@interface NitroUIDebuggerSocket : NSObject

- (instancetype)initWithCore:(margelo::nitro::dev::debugger::Core*)core NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;

- (void)connectToURL:(NSString*)url;

@end

NS_ASSUME_NONNULL_END
