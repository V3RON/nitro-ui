import type { Server, ServerWebSocket } from 'bun'
import { z } from 'zod'
import { createLink } from './link/index.js'
import { SystemClock, type TimerHandle } from './link/ports/clock/index.js'
import type { WebSocketRoute } from '../webSocketRoutes'
import { BunServerTransport } from './bunTransport'
import {
  CLOSE_MESSAGE_TOO_BIG,
  CLOSE_VERSION_MISMATCH,
  DEVICE_PATH,
  DEVICE_REQUEST_TIMEOUT_MS,
  DOMAIN_NAME_PATTERN,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_MAX_MISSED_PONGS,
  JS_REQUEST_TIMEOUT_MS,
  LINK_VERSION,
  MAX_FRAME_BYTES,
  MAX_JSON_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  REQUEST_TIMEOUT_MS,
  RESERVED_DOMAINS,
  TOOL_PATH,
} from './constants'
import { deviceKey } from './deviceKey'
import { DeviceState } from './deviceState'
import { validateHello } from './hello'
import { logger } from './logger'
import { parseMessage, type ErrorCode, type ErrorObject, type EventMessage, type MethodName, type RequestMessage, type ResponseMessage } from './messages'
import { DevicePeer, MAX_QUEUED_JSON_BYTES, Peer, RESERVED_QUEUE_BYTES, ToolPeer, type ConnectedDevice, type DebuggerSocket, type Role } from './peer'
import { Relay } from './relay'
import { rewriteEnvelope, type EnvelopeChanges } from './rewriteEnvelope'

const MAX_REMEMBERED_PROCESSES = 256
const MAX_REMEMBERED_MOVES = 256
const CLOSE_GOING_AWAY = 1001
const CLOSE_PROTOCOL_ERROR = 1002
const BROADCAST_DOMAINS = new Set(['Device', 'Target', 'Hub'])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** A tool's message to a device or to the hub: a request, or an event with no id. */
type Call = Omit<RequestMessage, 'id'> & { id?: number | undefined }

type Subscription = {
  readonly tools: Set<ToolPeer>
  waiting: { tool: ToolPeer; id: number }[] | undefined
}

const helloParams = z.object({ name: z.string() })
const registerDomainParams = z.object({ name: z.string().regex(DOMAIN_NAME_PATTERN) })
const refusedMessage = z.object({
  id: z.int().optional().catch(undefined),
  method: z.unknown().optional(),
  channels: z.array(z.unknown()).optional().catch(undefined),
})

// Browsers send an Origin, so this keeps web pages from other sites out. Apps and tools send none.
function isAllowedOrigin(origin: string | null): boolean {
  if (origin === null) return true
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname)
  } catch {
    return false
  }
}

function split(method: string): [domain: string, name: string] {
  const dot = method.indexOf('.')
  return [method.slice(0, dot), method.slice(dot + 1)]
}

function keyRank(key: string) {
  return Number(key.split('#')[1] ?? 1)
}

function isOverFrameLimit(message: string | Buffer): boolean {
  if (typeof message !== 'string') return message.byteLength > MAX_FRAME_BYTES
  // A UTF-16 code unit takes at most 3 bytes, so short strings need no counting.
  return message.length * 3 > MAX_FRAME_BYTES && Buffer.byteLength(message) > MAX_FRAME_BYTES
}

function isConnected(device: DevicePeer): device is ConnectedDevice {
  return device.session !== undefined
}

/**
 * Relays messages and binary channels between apps and tools. It serves `DEVICE_PATH` and `TOOL_PATH`
 * on a server whose WebSocket options include `DebuggerHub.serverOptions`.
 */
export class DebuggerHub implements WebSocketRoute<DebuggerSocket> {
  /** Bun sets these for a whole server, so its other WebSockets share them. */
  static readonly serverOptions = {
    // Above `MAX_FRAME_BYTES`, so the hub can close with a reason instead of Bun resetting the socket.
    maxPayloadLength: 4 * MAX_FRAME_BYTES,
    // Above the most the hub queues for one peer, because Bun drops what goes over it.
    backpressureLimit: MAX_QUEUED_JSON_BYTES + RESERVED_QUEUE_BYTES + MAX_FRAME_BYTES,
  }
  readonly #clock = new SystemClock()
  readonly #relay = new Relay(this.#clock)
  readonly #peers = new Set<Peer>()
  readonly #devices = new Map<string, ConnectedDevice>()
  readonly #tools = new Set<ToolPeer>()
  readonly #toolDomains = new Map<string, ToolPeer>()
  readonly #subscriptions = new Map<string, Map<string, Subscription>>()
  readonly #movedKeys = new Map<string, string>()
  readonly #processes = new Map<string, { key: string; replacedAt: number | undefined }>()
  #heartbeat: TimerHandle | undefined
  #stopped = false

  constructor() {
    this.#beatLater()
  }

  upgrade(request: Request, server: Server<DebuggerSocket>): Response | undefined {
    const { pathname } = new URL(request.url)
    let role: Role
    if (pathname === DEVICE_PATH) role = 'device'
    else if (pathname === TOOL_PATH) role = 'tool'
    else return new Response('Not found', { status: 404 })

    const origin = request.headers.get('origin')
    if (!isAllowedOrigin(origin)) {
      logger.warn(`refused a ${role} from origin ${origin}`)
      return new Response('Forbidden origin', { status: 403 })
    }
    if (server.upgrade(request, { data: { route: 'debugger', role: role, peer: undefined } })) return undefined
    return new Response('Expected a WebSocket', { status: 426 })
  }

  readonly websocket: WebSocketRoute<DebuggerSocket>['websocket'] = {
    open: (socket) => {
      socket.data.peer = this.#accept(socket)
    },
    message: (socket, message) => {
      const peer = socket.data.peer
      if (peer === undefined) return
      if (!isOverFrameLimit(message)) return peer.transport.events.message(message)
      if (peer.closed) return
      logger.warn(`${peer.label} sent a frame over ${MAX_FRAME_BYTES} bytes`)
      this.#close(peer, CLOSE_MESSAGE_TOO_BIG, 'message too big')
    },
    pong: (socket, data) => {
      socket.data.peer?.transport.events.pong(data)
    },
    drain: (socket) => {
      socket.data.peer?.transport.events.drain()
    },
    close: (socket) => {
      socket.data.peer?.transport.events.close()
    },
  }

  /** Closes every connection. */
  stop(): void {
    if (this.#stopped) return
    this.#stopped = true
    if (this.#heartbeat !== undefined) this.#clock.cancel(this.#heartbeat)
    for (const peer of [...this.#peers]) this.#close(peer, CLOSE_GOING_AWAY, 'the hub stopped')
  }

  #accept(socket: ServerWebSocket<DebuggerSocket>): Peer {
    const transport = new BunServerTransport(socket)
    const link = createLink(transport, { end: 'gateway', clock: this.#clock, logger: logger })
    let peer: DevicePeer | ToolPeer
    if (socket.data.role === 'tool') {
      peer = new ToolPeer(socket, transport, link)
      this.#tools.add(peer)
    } else {
      peer = new DevicePeer(socket, transport, link)
    }
    this.#peers.add(peer)
    transport.onPong(() => {
      peer.awaitingPong = false
      peer.missedPongs = 0
    })
    link.onData((text) => {
      if (peer.closed) return
      try {
        if (peer instanceof DevicePeer) this.#onDeviceText(peer, text)
        else this.#onToolText(peer, text)
      } catch (error) {
        logger.error(`failed to handle a message from ${peer.label}: ${String(error)}`)
      }
    })
    link.onError((error) => logger.warn(`${peer.label}: ${error.message}`))
    link.onClose(() => this.#drop(peer))
    return peer
  }

  #beatLater(): void {
    this.#heartbeat = this.#clock.setTimer(HEARTBEAT_INTERVAL_MS, () => {
      for (const peer of [...this.#peers]) this.#beat(peer)
      if (!this.#stopped) this.#beatLater()
    })
  }

  #beat(peer: Peer): void {
    if (peer.awaitingPong) peer.missedPongs += 1
    if (peer.missedPongs >= HEARTBEAT_MAX_MISSED_PONGS) {
      logger.warn(`${peer.label} missed ${peer.missedPongs} pongs, closing`)
      this.#terminate(peer)
      return
    }
    peer.awaitingPong = true
    peer.transport.heartbeat()
  }

  #close(peer: Peer, code: number, reason: string): void {
    peer.socket.close(code, reason)
    this.#drop(peer)
  }

  #terminate(peer: Peer): void {
    peer.socket.terminate()
    this.#drop(peer)
    void peer.link.close()
  }

  #drop(peer: Peer): void {
    if (peer.closed) return
    peer.closed = true
    this.#peers.delete(peer)

    for (const [id, pending] of [...peer.pending]) {
      this.#settle(peer, id, { code: 'TargetUnavailable', message: `${peer.role} disconnected` })
      if (pending.from !== undefined && pending.fromId !== undefined) {
        pending.from.fail(pending.fromId, 'TargetUnavailable', `the ${peer.role} disconnected`)
      }
    }
    for (const other of this.#peers) {
      for (const [id, pending] of other.pending) {
        if (pending.from !== peer) continue
        pending.from = undefined
        if (pending.done === undefined) this.#settle(other, id)
      }
    }
    this.#relay.abortFor(peer)

    if (peer instanceof ToolPeer) this.#dropTool(peer)
    else if (peer instanceof DevicePeer) this.#dropDevice(peer)
  }

  #dropTool(tool: ToolPeer): void {
    this.#tools.delete(tool)
    for (const domain of tool.domains) this.#toolDomains.delete(domain)
    for (const [key, domains] of this.#subscriptions) {
      for (const [domain, subscription] of domains) {
        if (!subscription.tools.delete(tool) || subscription.tools.size > 0) continue
        domains.delete(domain)
        const device = this.#devices.get(key)
        if (device !== undefined) this.#ask(device, `${domain}.disable`)
      }
    }
    if (tool.name !== undefined) logger.info(`${tool.label} disconnected`)
  }

  #dropDevice(device: DevicePeer): void {
    const session = device.session
    if (session === undefined || this.#devices.get(session.key) !== device) return
    this.#devices.delete(session.key)
    logger.info(`${device.label} disconnected`)
    this.#announceRemoved(session.key)
    if (device.replaced || this.#stopped) return

    const { processId } = session.state.hello
    const heir = this.#socketsOf(session.baseKey, processId).at(-1)
    if (heir !== undefined) this.#handOver(session.key, heir)
    this.#remember(processId, heir?.session.key ?? session.key)
  }

  // An app can reconnect before the hub notices that its old socket died, and then gets a second key.
  // When the old one goes, the app takes back the lower key, and tools keep their subscriptions.
  #handOver(leftKey: string, heir: ConnectedDevice): void {
    const session = heir.session
    const heirKey = session.key
    const enabled = new Set(this.#subscriptions.get(heirKey)?.keys())
    const takesKey = keyRank(leftKey) < keyRank(heirKey)
    const key = takesKey ? leftKey : heirKey
    if (takesKey) {
      this.#devices.delete(heirKey)
      session.key = key
      this.#devices.set(key, heir)
      logger.info(`${heir.label} takes its key back from ${heirKey}`)
      this.#announceRemoved(heirKey)
    }
    const movedFrom = takesKey ? heirKey : leftKey
    this.#moveSubscriptions(movedFrom, key)
    this.#movedKeys.delete(movedFrom)
    this.#movedKeys.set(movedFrom, key)
    for (const oldest of this.#movedKeys.keys()) {
      if (this.#movedKeys.size <= MAX_REMEMBERED_MOVES) break
      this.#movedKeys.delete(oldest)
    }
    for (const [domain, subscription] of this.#subscriptions.get(key) ?? []) {
      if (!enabled.has(domain) && subscription.tools.size > 0) this.#ask(heir, `${domain}.enable`)
    }
    if (takesKey) this.#announceAdded(heir)
  }

  #moveSubscriptions(fromKey: string, toKey: string): void {
    const source = this.#subscriptions.get(fromKey)
    if (source === undefined) return
    this.#subscriptions.delete(fromKey)
    const domains = this.#subscriptions.get(toKey) ?? new Map<string, Subscription>()
    this.#subscriptions.set(toKey, domains)
    for (const [domain, moved] of source) {
      const existing = domains.get(domain)
      if (existing === undefined) {
        domains.set(domain, moved)
        continue
      }
      const [kept, merged] = moved.waiting === undefined ? [existing, moved] : [moved, existing]
      for (const tool of merged.tools) kept.tools.add(tool)
      domains.set(domain, kept)
    }
  }

  #request(
    from: Peer | undefined,
    destination: Peer,
    message: Call,
    text: string,
    timeoutMs: number,
    done?: (error?: ErrorObject) => void,
  ): void {
    const id = destination.nextId++
    const { id: fromId, method } = message
    const timer = this.#clock.setTimer(timeoutMs, () => {
      const pending = destination.pending.get(id)
      const error: ErrorObject = { code: 'Timeout', message: `${method} got no reply in ${timeoutMs} ms` }
      if (!this.#settle(destination, id, error)) return
      if (pending?.from !== undefined && pending.fromId !== undefined) {
        pending.from.fail(pending.fromId, error.code, error.message)
      }
    })
    destination.pending.set(id, { method: method, timer: timer, from: from, fromId: fromId, done: done })
    const outbound = this.#readdress(from, destination, text, { id: id })
    this.#forward(from, destination, outbound, message.channels, (code, reason) => {
      if (!this.#settle(destination, id, { code: code, message: reason })) return
      if (from !== undefined && fromId !== undefined) from.fail(fromId, code, reason)
    })
  }

  /** A request from the hub itself, whose reply goes to nobody. */
  #ask(device: ConnectedDevice, method: MethodName): void {
    const text = JSON.stringify({ id: 0, method: method })
    this.#request(undefined, device, { method: method }, text, this.#timeoutFor(device, method))
  }

  #settle(destination: Peer, id: number, error?: ErrorObject): boolean {
    const pending = destination.pending.get(id)
    if (pending === undefined) return false
    destination.pending.delete(id)
    this.#clock.cancel(pending.timer)
    pending.done?.(error)
    return true
  }

  #onResponse(peer: Peer, message: ResponseMessage, text: string): void {
    const pending = peer.pending.get(message.id)
    if (pending === undefined) {
      this.#relay.discard(peer, message.channels)
      return
    }
    this.#settle(peer, message.id, message.error)
    const { from, fromId } = pending
    if (from === undefined || fromId === undefined) {
      this.#relay.discard(peer, message.channels)
      return
    }
    const outbound = this.#readdress(peer, from, text, { id: fromId })
    this.#forward(peer, from, outbound, message.channels, (code, reason) => from.fail(fromId, code, reason))
  }

  #readdress(from: Peer | undefined, destination: Peer, text: string, changes: EnvelopeChanges = {}): string {
    const device = destination.role === 'tool' && from instanceof DevicePeer ? from.session?.key : undefined
    return rewriteEnvelope(text, { ...changes, device: device, target: undefined })
  }

  // Messages with channels wait for channels on the destination. Later messages between the same two
  // peers queue behind them, so they arrive in order.
  #forward(
    from: Peer | undefined,
    destination: Peer,
    text: string,
    channels: readonly string[] | undefined,
    failed: (code: ErrorCode, reason: string) => void,
    priority: 'normal' | 'reserved' = 'normal',
  ): void {
    const dropped = () => failed('Internal', `the ${destination.role} is reading too slowly`)
    const ids = channels ?? []
    if (from === undefined || (ids.length === 0 && !from.chains.has(destination))) {
      if (!destination.sendText(text, priority) && !destination.closed) dropped()
      return
    }
    const inbound = this.#relay.accept(from, ids)
    if (inbound === undefined) {
      failed('InvalidParams', 'the message names a channel that is not open')
      return
    }
    const next: Promise<void> = (from.chains.get(destination) ?? Promise.resolve())
      .then(async () => {
        let relayed: Awaited<ReturnType<Relay['connect']>> | undefined
        let outbound = text
        if (inbound.length > 0) {
          relayed = await this.#relay.connect(from, inbound, destination)
          outbound = rewriteEnvelope(text, { channels: relayed.ids })
        }
        if (destination.sendText(outbound, priority)) return relayed?.start()
        relayed?.abort()
        if (!destination.closed) dropped()
      })
      .catch((error: unknown) => {
        logger.warn(`could not relay a message from ${from.label}: ${String(error)}`)
        failed('TargetUnavailable', 'the message and its channels could not be relayed')
      })
      .finally(() => {
        if (from.chains.get(destination) === next) from.chains.delete(destination)
      })
    from.chains.set(destination, next)
  }

  #timeoutFor(device: ConnectedDevice, method: string): number {
    const [domain] = split(method)
    if (device.session.state.isJsDomain(domain)) return JS_REQUEST_TIMEOUT_MS
    return REQUEST_TIMEOUT_MS
  }

  #refuse(peer: Peer, text: string, errors: string[], validId: number | undefined): void {
    const reason = errors.join('; ')
    logger.warn(`refused a message from ${peer.label}: ${reason}`)
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return
    }
    const message = refusedMessage.safeParse(value)
    if (!message.success) return
    const { channels, method } = message.data
    if (channels !== undefined) {
      this.#relay.discard(peer, channels.filter((id) => typeof id === 'string'))
    }
    const id = validId ?? message.data.id
    if (id === undefined) return
    if (method !== undefined) {
      peer.fail(id, 'InvalidParams', reason)
      return
    }
    const pending = peer.pending.get(id)
    if (!this.#settle(peer, id, { code: 'Internal', message: reason })) return
    if (pending?.from !== undefined && pending.fromId !== undefined) {
      pending.from.fail(pending.fromId, 'Internal', `the ${peer.role} sent an invalid reply: ${reason}`)
    }
  }

  #onDeviceText(device: DevicePeer, text: string): void {
    if (!isConnected(device)) {
      this.#onHello(device, text)
      return
    }
    const parsed = parseMessage(text)
    if (!parsed.ok) return this.#refuse(device, text, parsed.errors, parsed.id)
    const received = parsed.value
    if (received.kind === 'response') this.#onResponse(device, received.message, text)
    else if (received.kind === 'request') this.#onDeviceRequest(device, received.message, text)
    else this.#onDeviceEvent(device, received.message, text)
  }

  #onHello(device: DevicePeer, text: string): void {
    const refuse = (reason: string) => {
      logger.warn(`refused a device: ${reason}`)
      this.#close(device, CLOSE_PROTOCOL_ERROR, 'expected a valid Device.hello')
    }
    if (Buffer.byteLength(text) > MAX_JSON_MESSAGE_BYTES) return refuse('first message is over the size limit')
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return refuse('first message is not JSON')
    }
    const hello = validateHello(value)
    if (!hello.ok) {
      const mismatch = hello.versionMismatch
      if (mismatch === undefined) return refuse(hello.errors.join('; '))
      logger.warn(
        `refused a device: it speaks protocol ${mismatch.protocol}, link ${mismatch.link}; ` +
          `the hub speaks protocol ${PROTOCOL_VERSION}, link ${LINK_VERSION}`,
      )
      this.#close(device, CLOSE_VERSION_MISMATCH, 'version mismatch')
      return
    }

    const params = hello.value
    const { platform, stableId, appId } = params.identity
    const baseKey = deviceKey(platform, stableId, appId)
    const { key, replacedTwin } = this.#assignKey(baseKey, params.processId)
    this.#remember(params.processId, key, replacedTwin ? this.#clock.now() : undefined)
    const connected = Object.assign(device, { session: { key: key, baseKey: baseKey, state: new DeviceState(params) } })
    this.#devices.set(key, connected)
    logger.info(`${connected.label} connected (${appId}, ${platform})`)

    for (const [domain, subscription] of this.#subscriptions.get(key) ?? []) {
      if (subscription.tools.size > 0) this.#ask(connected, `${domain}.enable`)
    }
    this.#announceAdded(connected)
  }

  #socketsOf(baseKey: string, processId: string): ConnectedDevice[] {
    return [...this.#devices.values()].filter(
      (device) => device.session.baseKey === baseKey && device.session.state.hello.processId === processId,
    )
  }

  #remember(processId: string, key: string, replacedAt?: number): void {
    const entry = { key: key, replacedAt: replacedAt ?? this.#processes.get(processId)?.replacedAt }
    this.#processes.delete(processId)
    this.#processes.set(processId, entry)
    for (const oldest of this.#processes.keys()) {
      if (this.#processes.size <= MAX_REMEMBERED_PROCESSES) break
      this.#processes.delete(oldest)
    }
  }

  // A reconnecting app takes over its old socket's key. Two live apps with one identity, such as
  // emulators cloned from one image, get `key`, `key#2` and so on.
  #assignKey(baseKey: string, processId: string): { key: string; replacedTwin: boolean } {
    const siblings = [...this.#devices.values()].filter((device) => device.session.baseKey === baseKey)
    const known = this.#processes.get(processId)
    const remembered = known?.key

    const sameProcess = this.#socketsOf(baseKey, processId).sort(
      (a, b) => keyRank(a.session.key) - keyRank(b.session.key),
    )[0]
    // Two sockets of one process that keep replacing each other would never settle.
    const window = HEARTBEAT_INTERVAL_MS * HEARTBEAT_MAX_MISSED_PONGS
    const again = known?.replacedAt !== undefined && this.#clock.now() - known.replacedAt < window

    const idle = siblings.filter((device) => device.missedPongs > 0)
    const stale =
      (sameProcess !== undefined && !again ? sameProcess : undefined) ??
      idle.find((device) => device.session.key === remembered) ??
      idle[0]
    if (stale !== undefined) {
      const key = stale.session.key
      logger.info(`${stale.label} is replaced by a new connection`)
      stale.replaced = true
      this.#terminate(stale)
      return { key: key, replacedTwin: stale === sameProcess }
    }

    let key: string
    if (remembered !== undefined && remembered.split('#')[0] === baseKey && !this.#devices.has(remembered)) {
      key = remembered
    } else {
      key = baseKey
    }
    for (let suffix = 2; this.#devices.has(key); suffix++) key = `${baseKey}#${suffix}`
    if (siblings.length > 0) {
      logger.warn(`two live devices report the same identity (processId ${processId}); the new one is ${key}`)
    }
    return { key: key, replacedTwin: false }
  }

  #onDeviceRequest(device: ConnectedDevice, message: RequestMessage, text: string): void {
    const [domain] = split(message.method)
    if (domain === 'Hub') {
      this.#relay.discard(device, message.channels)
      if (message.method === 'Hub.time') device.reply(message.id, { now: this.#clock.now() })
      else device.fail(message.id, 'MethodNotFound', `the hub has no ${message.method}`)
      return
    }
    const tool = this.#toolDomains.get(domain)
    if (tool === undefined) {
      this.#relay.discard(device, message.channels)
      device.fail(message.id, 'TargetUnavailable', `no tool serves ${domain}`)
      return
    }
    this.#request(device, tool, message, text, DEVICE_REQUEST_TIMEOUT_MS)
  }

  #onDeviceEvent(device: ConnectedDevice, message: EventMessage, text: string): void {
    const { key, state } = device.session
    const [domain] = split(message.method)
    if (message.method === 'Device.hello') {
      logger.warn(`${device.label} sent a second Device.hello; ignored`)
      return
    }
    const broadcast = BROADCAST_DOMAINS.has(domain)
    let recipients: ToolPeer[]
    if (broadcast) {
      if (!state.apply(message.method, message.params)) {
        logger.warn(`${device.label} sent an unreadable ${message.method}`)
      }
      recipients = [...this.#tools]
    } else {
      recipients = [...(this.#subscriptions.get(key)?.get(domain)?.tools ?? [])]
    }

    if (recipients.length === 0) return this.#relay.discard(device, message.channels)

    const priority = broadcast ? 'reserved' : 'normal'
    const outbound = rewriteEnvelope(text, { device: key, target: undefined })
    if (message.channels === undefined || message.channels.length === 0) {
      for (const tool of recipients) {
        if (device.chains.has(tool)) this.#forward(device, tool, outbound, undefined, () => {}, priority)
        else tool.sendText(outbound, priority)
      }
      return
    }
    // A channel's bytes can only be read once.
    const [only, ...others] = recipients
    if (only === undefined || others.length > 0) {
      logger.warn(`dropped ${message.method}: it has channels and several recipients`)
      this.#relay.discard(device, message.channels)
      return
    }
    this.#forward(device, only, outbound, message.channels, () => {}, priority)
  }

  #announceAdded(device: ConnectedDevice): void {
    const { key, state } = device.session
    this.#broadcast({ method: 'Hub.deviceAdded', params: state.info(key), device: key })
  }

  #announceRemoved(key: string): void {
    this.#broadcast({ method: 'Hub.deviceRemoved', params: { deviceKey: key }, device: key })
  }

  #broadcast(event: EventMessage): void {
    for (const tool of this.#tools) tool.send(event, 'reserved')
  }

  #onToolText(tool: ToolPeer, text: string): void {
    const parsed = parseMessage(text)
    if (!parsed.ok) return this.#refuse(tool, text, parsed.errors, parsed.id)
    const received = parsed.value
    if (received.kind === 'response') return this.#onResponse(tool, received.message, text)

    const call: Call = received.message
    const [domain, name] = split(call.method)
    if (domain === 'Hub' && (call.id !== undefined || call.method === 'Hub.hello')) {
      this.#relay.discard(tool, call.channels)
      this.#onHubCall(tool, call)
      return
    }

    const fail = (code: ErrorCode, reason: string) => {
      this.#relay.discard(tool, call.channels)
      if (call.id !== undefined) tool.fail(call.id, code, reason)
      else logger.warn(`dropped ${call.method} from ${tool.label}: ${reason}`)
    }
    if (call.device === undefined) return fail('InvalidParams', `${call.method} needs a device`)
    const device = this.#devices.get(call.device)

    if (name === 'enable') {
      if (device === undefined) return fail('TargetUnavailable', `no device ${call.device}`)
      return this.#enable(tool, device, domain, call, text)
    }
    if (name === 'disable') return this.#disable(tool, call.device, domain, call, text)
    if (device === undefined) return fail('TargetUnavailable', `no device ${call.device}`)

    if (call.id === undefined) {
      this.#forward(tool, device, this.#readdress(tool, device, text), call.channels, () => {})
      return
    }
    this.#request(tool, device, call, text, this.#timeoutFor(device, call.method))
  }

  #onHubCall(tool: ToolPeer, call: Call): void {
    const { id, method } = call
    const answer = (result: unknown) => {
      if (id !== undefined) tool.reply(id, result)
    }
    const fail = (code: ErrorCode, reason: string) => {
      if (id !== undefined) tool.fail(id, code, reason)
    }

    switch (method) {
      case 'Hub.hello': {
        const params = helloParams.safeParse(call.params)
        if (!params.success) return fail('InvalidParams', 'params.name must be a string')
        tool.name = params.data.name
        logger.info(`${tool.label} connected`)
        return answer({})
      }
      case 'Hub.time':
        return answer({ now: this.#clock.now() })
      case 'Hub.listDevices':
        return answer([...this.#devices].map(([key, device]) => device.session.state.info(key)))
      case 'Hub.registerDomain': {
        const params = registerDomainParams.safeParse(call.params)
        if (!params.success) return fail('InvalidParams', 'params.name must be a domain name')
        const { name } = params.data
        if (RESERVED_DOMAINS.some((reserved) => reserved === name)) {
          return fail('InvalidParams', `${name} is a reserved domain`)
        }
        const owner = this.#toolDomains.get(name)
        if (owner !== undefined && owner !== tool) return fail('InvalidParams', `${name} is already registered`)
        this.#toolDomains.set(name, tool)
        tool.domains.add(name)
        return answer({})
      }
      default:
        return fail('MethodNotFound', `the hub has no ${method}`)
    }
  }

  // The device hears one enable for all tools, from the first one.
  #enable(tool: ToolPeer, device: ConnectedDevice, domain: string, call: Call, text: string): void {
    const { key } = device.session
    const domains = this.#subscriptions.get(key) ?? new Map<string, Subscription>()
    this.#subscriptions.set(key, domains)
    const existing = domains.get(domain)
    if (existing !== undefined) {
      existing.tools.add(tool)
      this.#relay.discard(tool, call.channels)
      if (call.id === undefined) return
      if (existing.waiting !== undefined) existing.waiting.push({ tool: tool, id: call.id })
      else tool.reply(call.id, {})
      return
    }

    const subscription: Subscription = { tools: new Set([tool]), waiting: [] }
    domains.set(domain, subscription)
    this.#request(tool, device, call, text, this.#timeoutFor(device, call.method), (error) => {
      const waiting = subscription.waiting ?? []
      subscription.waiting = undefined
      for (const { tool: other, id } of waiting) {
        if (error === undefined) other.reply(id, {})
        else other.fail(id, error.code, error.message)
      }
      if (error === undefined) return
      subscription.tools.delete(tool)
      for (const { tool: other } of waiting) subscription.tools.delete(other)
      const current = this.#subscriptions.get(device.session.key)
      if (current?.get(domain) !== subscription || subscription.tools.size > 0) return
      current.delete(domain)
      if (error.code === 'Timeout' && !device.closed) this.#ask(device, `${domain}.disable`)
    })
  }

  // The device hears a disable only when the last tool stops listening.
  #disable(tool: ToolPeer, requestedKey: string, domain: string, call: Call, text: string): void {
    let key = requestedKey
    for (let hops = 0; hops < 8 && !this.#subscriptions.has(key) && !this.#devices.has(key); hops++) {
      const moved = this.#movedKeys.get(key)
      if (moved === undefined) break
      key = moved
    }
    const domains = this.#subscriptions.get(key)
    const subscription = domains?.get(domain)
    const wasLast = subscription?.tools.delete(tool) === true && subscription.tools.size === 0
    if (wasLast) domains?.delete(domain)
    const device = this.#devices.get(key)
    if (wasLast && device !== undefined) {
      this.#request(tool, device, call, text, this.#timeoutFor(device, call.method))
      return
    }
    this.#relay.discard(tool, call.channels)
    if (call.id !== undefined) tool.reply(call.id, {})
  }
}
