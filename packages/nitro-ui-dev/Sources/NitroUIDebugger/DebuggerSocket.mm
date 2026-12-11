#ifdef NITRO_UI_DEV_TOOLS

#import "DebuggerSocket.h"
#import <UIKit/UIKit.h>

#include "Transport.hpp"
#include "Types.hpp"
#include <NitroUIDebugger/Debugger.hpp>

#include <cerrno>
#include <cstdint>
#include <deque>
#include <memory>
#include <string>
#include <utility>
#include <vector>

static const int64_t kRetryDelaySeconds = 2;
static const int64_t kMaxRetryDelaySeconds = 10;
static const int64_t kAttemptSeconds = 5;

@interface NitroUIDebuggerConnection : NSObject {
@public
  NSURLSessionWebSocketTask* _task;
  NSString* _url;
  uint64_t _connection;
  BOOL _closed;
  uint64_t _started;
  uint64_t _completed;
  std::deque<uint64_t> _pings;
}
@end

@implementation NitroUIDebuggerConnection
@end

@interface NitroUIDebuggerSocket () <NSURLSessionWebSocketDelegate>
- (void)sendMessage:(NSURLSessionWebSocketMessage*)message on:(NitroUIDebuggerConnection*)connection;
- (void)pingOn:(NitroUIDebuggerConnection*)connection;
- (void)closeConnection:(NitroUIDebuggerConnection*)connection code:(uint16_t)code reason:(NSString*)reason;
@end

namespace {

class SocketTransport final : public margelo::nitro::dev::debugger::Transport {
public:
  SocketTransport(NitroUIDebuggerSocket* socket, NitroUIDebuggerConnection* connection) : _socket(socket), _connection(connection) {}

  void sendText(std::string text) override {
    @autoreleasepool {
      NSString* string = [[NSString alloc] initWithBytes:text.data() length:text.size() encoding:NSUTF8StringEncoding];
      if (string == nil)
        return;
      [_socket sendMessage:[[NSURLSessionWebSocketMessage alloc] initWithString:string] on:_connection];
    }
  }

  void sendBinary(std::vector<uint8_t> frame) override {
    @autoreleasepool {
      NSData* data = [NSData dataWithBytes:frame.data() length:frame.size()];
      [_socket sendMessage:[[NSURLSessionWebSocketMessage alloc] initWithData:data] on:_connection];
    }
  }

  void close(uint16_t code, const std::string& reason) override {
    @autoreleasepool {
      [_socket closeConnection:_connection code:code reason:@(reason.c_str()) ?: @""];
    }
  }

  void sendPing(const std::string&) override {
    [_socket pingOn:_connection];
  }
  bool pingCarriesPayload() const override {
    return false;
  }

private:
  NitroUIDebuggerSocket* const _socket;
  NitroUIDebuggerConnection* const _connection;
};

NSURL* webSocketURL(NSString* string) {
  NSURL* url = [NSURL URLWithString:string];
  NSString* scheme = url.scheme.lowercaseString;
  if (url.host.length == 0 || !([scheme isEqualToString:@"ws"] || [scheme isEqualToString:@"wss"]))
    return nil;
  return url;
}

} // namespace

@implementation NitroUIDebuggerSocket {
  margelo::nitro::dev::debugger::Core* _core;
  dispatch_queue_t _queue;
  NSURLSession* _session;
  NSString* _url;
  NitroUIDebuggerConnection* _current;
  uint64_t _retry;
  int64_t _retrySeconds;
  NSString* _lastFailure;
  BOOL _wasInBackground;
}

- (instancetype)initWithCore:(margelo::nitro::dev::debugger::Core*)core {
  if ((self = [super init])) {
    _core = core;
    _retrySeconds = kRetryDelaySeconds;
    _queue = dispatch_queue_create("com.margelo.nitroui.debugger", dispatch_queue_attr_make_with_autorelease_frequency(
                                                                       DISPATCH_QUEUE_SERIAL, DISPATCH_AUTORELEASE_FREQUENCY_WORK_ITEM));
    NSOperationQueue* delegateQueue = [NSOperationQueue new];
    delegateQueue.underlyingQueue = _queue;
    delegateQueue.maxConcurrentOperationCount = 1;
    NSURLSessionConfiguration* configuration = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    _session = [NSURLSession sessionWithConfiguration:configuration delegate:self delegateQueue:delegateQueue];
    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(didEnterBackground)
                                               name:UIApplicationDidEnterBackgroundNotification
                                             object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(willEnterForeground)
                                               name:UIApplicationWillEnterForegroundNotification
                                             object:nil];
  }
  return self;
}

- (void)connectToURL:(NSString*)url {
  dispatch_async(_queue, ^{
    [self onQueueConnectTo:url];
  });
}

- (void)didEnterBackground {
  dispatch_async(_queue, ^{
    self->_wasInBackground = YES;
  });
}

// UIKit also posts this during launch.
- (void)willEnterForeground {
  dispatch_async(_queue, ^{
    if (!self->_wasInBackground)
      return;
    self->_wasInBackground = NO;
    self->_retrySeconds = kRetryDelaySeconds;
    if (self->_url != nil && self->_current == nil)
      [self open];
  });
}

- (void)log:(NSString*)message {
  _core->log(message.UTF8String ?: "");
}

- (void)onQueueConnectTo:(NSString*)url {
  if (webSocketURL(url) == nil) {
    [self log:[NSString stringWithFormat:@"not a WebSocket URL: %@", url]];
    return;
  }
  _retrySeconds = kRetryDelaySeconds;
  if ([url isEqualToString:_url] && _current != nil)
    return;
  _url = [url copy];
  _lastFailure = nil;
  if (_current != nil)
    [self drop:_current code:NSURLSessionWebSocketCloseCodeGoingAway reason:@"another dev server"];
  [self open];
}

- (void)open {
  _retry++;
  NitroUIDebuggerConnection* connection = [NitroUIDebuggerConnection new];
  connection->_url = _url;
  connection->_task = [_session webSocketTaskWithURL:webSocketURL(_url)];
  connection->_task.maximumMessageSize = margelo::nitro::dev::debugger::kMaxFrameBytes;
  _current = connection;
  [connection->_task resume];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kAttemptSeconds * NSEC_PER_SEC), _queue, ^{
    if (self->_current != connection || connection->_connection != 0)
      return;
    [self lost:connection
          code:NSURLSessionWebSocketCloseCodeGoingAway
        reason:@""
           why:[NSString stringWithFormat:@"no answer in %lld s", kAttemptSeconds]];
  });
}

- (void)drop:(NitroUIDebuggerConnection*)connection code:(NSURLSessionWebSocketCloseCode)code reason:(NSString*)reason {
  if (connection->_closed)
    return;
  connection->_closed = YES;
  connection->_pings.clear();
  [connection->_task cancelWithCloseCode:code reason:[reason dataUsingEncoding:NSUTF8StringEncoding]];
  if (_current == connection)
    _current = nil;
  if (connection->_connection != 0)
    _core->transportClosed(connection->_connection);
}

- (void)lost:(NitroUIDebuggerConnection*)connection code:(NSURLSessionWebSocketCloseCode)code reason:(NSString*)reason why:(NSString*)why {
  if (connection->_closed)
    return;
  const BOOL wasCurrent = _current == connection;
  if (connection->_connection != 0 || ![why isEqualToString:_lastFailure]) {
    [self log:[NSString stringWithFormat:@"%@ %@: %@", connection->_connection != 0 ? @"lost" : @"cannot reach", connection->_url, why]];
    _lastFailure = connection->_connection != 0 ? nil : why;
  }
  [self drop:connection code:code reason:reason];
  if (wasCurrent)
    [self scheduleRetry];
}

- (void)scheduleRetry {
  const uint64_t ticket = ++_retry;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, _retrySeconds * NSEC_PER_SEC), _queue, ^{
    if (ticket == self->_retry && self->_current == nil)
      [self open];
  });
  _retrySeconds = MIN(_retrySeconds * 2, kMaxRetryDelaySeconds);
}

- (NSString*)describe:(NitroUIDebuggerConnection*)connection error:(NSError*)error {
  const NSURLSessionWebSocketCloseCode code = connection->_task.closeCode;
  if (code != NSURLSessionWebSocketCloseCodeInvalid) {
    NSData* data = connection->_task.closeReason;
    NSString* reason = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
    return [NSString stringWithFormat:@"close code %ld %@", (long)code, reason ?: @""];
  }
  return error.localizedDescription ?: @"the socket completed";
}

- (void)sendMessage:(NSURLSessionWebSocketMessage*)message on:(NitroUIDebuggerConnection*)connection {
  dispatch_async(_queue, ^{
    if (connection->_closed)
      return;
    connection->_started++;
    [connection->_task sendMessage:message
                 completionHandler:^(NSError* error) {
                   dispatch_async(self->_queue, ^{
                     if (connection->_closed)
                       return;
                     if (error != nil) {
                       [self lost:connection
                             code:NSURLSessionWebSocketCloseCodeGoingAway
                           reason:@"send failed"
                              why:[self describe:connection error:error]];
                       return;
                     }
                     connection->_completed++;
                     [self sendDuePings:connection];
                   });
                 }];
  });
}

- (void)pingOn:(NitroUIDebuggerConnection*)connection {
  dispatch_async(_queue, ^{
    if (connection->_closed)
      return;
    connection->_pings.push_back(connection->_started);
    [self sendDuePings:connection];
  });
}

- (void)sendDuePings:(NitroUIDebuggerConnection*)connection {
  while (!connection->_closed && !connection->_pings.empty() && connection->_pings.front() <= connection->_completed) {
    connection->_pings.pop_front();
    __block BOOL answered = NO;
    [connection->_task sendPingWithPongReceiveHandler:^(NSError* error) {
      dispatch_async(self->_queue, ^{
        if (answered || connection->_closed)
          return;
        answered = YES;
        if (error != nil) {
          [self lost:connection
                code:NSURLSessionWebSocketCloseCodeGoingAway
              reason:@"ping failed"
                 why:[self describe:connection error:error]];
          return;
        }
        self->_core->transportPong(connection->_connection);
      });
    }];
  }
}

- (void)closeConnection:(NitroUIDebuggerConnection*)connection code:(uint16_t)code reason:(NSString*)reason {
  dispatch_async(_queue, ^{
    [self lost:connection
          code:static_cast<NSURLSessionWebSocketCloseCode>(code)
        reason:reason
           why:[NSString stringWithFormat:@"closed with %u %@", code, reason]];
  });
}

- (void)receiveOn:(NitroUIDebuggerConnection*)connection {
  [connection->_task receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage* message, NSError* error) {
    dispatch_async(self->_queue, ^{
      if (connection->_closed)
        return;
      if (error != nil || message == nil) {
        const BOOL tooBig = [error.domain isEqualToString:NSPOSIXErrorDomain] && error.code == EMSGSIZE;
        [self lost:connection
              code:tooBig ? NSURLSessionWebSocketCloseCodeMessageTooBig : NSURLSessionWebSocketCloseCodeGoingAway
            reason:tooBig ? @"message too big" : @""
               why:[self describe:connection error:error]];
        return;
      }
      if (message.type == NSURLSessionWebSocketMessageTypeString) {
        NSData* data = [message.string dataUsingEncoding:NSUTF8StringEncoding];
        self->_core->transportText(connection->_connection, std::string(static_cast<const char*>(data.bytes), data.length));
      } else {
        const uint8_t* bytes = static_cast<const uint8_t*>(message.data.bytes);
        self->_core->transportBinary(connection->_connection, std::vector<uint8_t>(bytes, bytes + message.data.length));
      }
      [self receiveOn:connection];
    });
  }];
}

- (void)URLSession:(NSURLSession*)session webSocketTask:(NSURLSessionWebSocketTask*)task didOpenWithProtocol:(NSString*)protocol {
  NitroUIDebuggerConnection* connection = _current;
  if (connection == nil || connection->_task != task)
    return;
  _lastFailure = nil;
  margelo::nitro::dev::debugger::registerIntegrations();
  auto transport = std::make_shared<SocketTransport>(self, connection);
  connection->_connection = _core->transportOpened(std::move(transport), connection->_url.UTF8String);
  if (connection->_connection == 0)
    return;
  _retrySeconds = kRetryDelaySeconds;
  [self log:[NSString stringWithFormat:@"connected to %@", connection->_url]];
  [self receiveOn:connection];
}

- (void)URLSession:(NSURLSession*)session
       webSocketTask:(NSURLSessionWebSocketTask*)task
    didCloseWithCode:(NSURLSessionWebSocketCloseCode)closeCode
              reason:(NSData*)reason {
  NitroUIDebuggerConnection* connection = _current;
  if (connection == nil || connection->_task != task)
    return;
  [self lost:connection code:NSURLSessionWebSocketCloseCodeNormalClosure reason:@"" why:[self describe:connection error:nil]];
}

- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task didCompleteWithError:(NSError*)error {
  NitroUIDebuggerConnection* connection = _current;
  if (connection == nil || connection->_task != task)
    return;
  // A dev server without the debugger answers 404. It stays that way, so the next attempt waits for the app to
  // open a server again or to return to the foreground.
  if (connection->_connection == 0 && [task.response isKindOfClass:NSHTTPURLResponse.class] &&
      static_cast<NSHTTPURLResponse*>(task.response).statusCode == 404) {
    [self log:[NSString stringWithFormat:@"%@ has no debugger (HTTP 404)", connection->_url]];
    [self drop:connection code:NSURLSessionWebSocketCloseCodeGoingAway reason:@""];
    return;
  }
  [self lost:connection code:NSURLSessionWebSocketCloseCodeGoingAway reason:@"" why:[self describe:connection error:error]];
}

@end

#endif
