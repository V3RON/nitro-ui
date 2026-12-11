// What a tool needs to talk to the debugger hub that `nitro-ui start` serves.
import { createLink, type LinkConnection } from './link/index.js'
import { SystemClock } from './link/ports/clock/index.js'
import { BunClientTransport } from './bunTransport'
import { logger } from './logger'

export type { LinkChannel, LinkConnection } from './link/index.js'
export { PROTOCOL_VERSION, TOOL_PATH } from './constants'
export type * from './domains'
export { parseMessage, type Address, type ChannelRef, type ClassifiedMessage, type ErrorCode, type ErrorObject, type EventMessage, type Message, type MessageValidation, type MethodName, type RequestMessage, type ResponseMessage } from './messages'

/**
 * Connects a tool to the hub at a URL such as `ws://localhost:8081/debugger/tool`. Messages are JSON
 * text. Binary data travels in channels, which `openChannel` and `acceptChannel` give.
 */
export async function connectDebuggerTool(url: string): Promise<LinkConnection> {
  const transport = await BunClientTransport.connect(url)
  return createLink(transport, { end: 'worker', clock: new SystemClock(), logger: logger })
}
