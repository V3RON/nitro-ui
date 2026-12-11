#pragma once

#import <Foundation/Foundation.h>
#import <NitroUIDebugger/DebuggerAPI.h>

NS_ASSUME_NONNULL_BEGIN

/** The debugger of a Debug app. Only Debug builds implement it. */
@interface NitroUIDebuggerStartup : NSObject

/**
 Starts the debugger. Call it on the main thread, before the app creates its first JavaScript runtime.
 Further calls do nothing.
 */
+ (void)start;

/**
 Connects to the debugger of the dev server at `serverURL`, such as `http://localhost:8081`, and keeps the app
 connected until another server is passed in.
 */
+ (void)connectToDevServer:(NSString*)serverURL;

@end

NS_ASSUME_NONNULL_END
