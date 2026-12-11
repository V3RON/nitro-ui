#pragma once

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface NitroUIDebuggerAPI : NSObject

+ (BOOL)registerDomain:(NSString*)domain
               handler:(void (^)(NSString* method, NSString* params, uint64_t ticket))handler;
+ (BOOL)registerPlatformDomainWithHandler:(void (^)(NSString* method, NSString* params, uint64_t ticket))handler;
+ (void)emit:(NSString*)domain event:(NSString*)event json:(nullable NSString*)json;
+ (BOOL)isEnabled:(NSString*)domain;
+ (void)setEnabledListener:(NSString*)domain listener:(nullable void (^)(BOOL enabled))listener;
+ (int)addBlob:(uint64_t)ticket data:(NSData*)data;
+ (void)succeed:(uint64_t)ticket json:(NSString*)json;
+ (void)fail:(uint64_t)ticket message:(NSString*)message;

@end

NS_ASSUME_NONNULL_END
