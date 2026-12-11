import type { ServerWebSocket } from 'bun'
import type { LinkConnection } from './link/index.js'
import type { TimerHandle } from './link/ports/clock/index.js'
import type { BunServerTransport } from './bunTransport'
import type { DeviceState } from './deviceState'
import { logger } from './logger'
import type { ErrorCode, ErrorObject } from './messages'

export type Role = 'device' | 'tool'
export type DebuggerSocket = { route: 'debugger'; role: Role; peer: Peer | undefined }

export type Pending = {
  method: string
  timer: TimerHandle
  from: Peer | undefined
  fromId: number | undefined
  done: ((error?: ErrorObject) => void) | undefined
}

export const MAX_QUEUED_JSON_BYTES = 8 * 1024 * 1024
// Room above the limit for replies and device lists, so a flood of events cannot starve them.
export const RESERVED_QUEUE_BYTES = 1024 * 1024

type Priority = 'normal' | 'reserved'

export abstract class Peer {
  abstract readonly role: Role
  closed = false
  nextId = 1
  readonly pending = new Map<number, Pending>()
  readonly chains = new Map<Peer, Promise<void>>()
  awaitingPong = false
  missedPongs = 0
  #queued = 0
  #dropped = 0

  constructor(
    readonly socket: ServerWebSocket<DebuggerSocket>,
    readonly transport: BunServerTransport,
    readonly link: LinkConnection,
  ) {}

  abstract get label(): string

  send(message: object, priority: Priority = 'normal'): boolean {
    return this.sendText(JSON.stringify(message), priority)
  }

  /** Queues a message, or drops it and returns false when the peer reads too slowly. */
  sendText(text: string, priority: Priority = 'normal'): boolean {
    if (this.closed) return false
    const bytes = Buffer.byteLength(text)
    const limit = MAX_QUEUED_JSON_BYTES + (priority === 'reserved' ? RESERVED_QUEUE_BYTES : 0)
    if (this.#queued + bytes > limit) {
      if (this.#dropped === 0) {
        logger.warn(`${this.label} is reading too slowly: ${this.#queued} bytes queued, dropping messages`)
      }
      this.#dropped += 1
      return false
    }
    if (this.#dropped > 0 && this.#queued <= MAX_QUEUED_JSON_BYTES / 2) {
      logger.warn(`${this.label} caught up after ${this.#dropped} dropped messages`)
      this.#dropped = 0
    }
    this.#queued += bytes
    const release = () => {
      this.#queued -= bytes
    }
    this.link.write(text).then(release, release)
    return true
  }

  reply(id: number, result: unknown): void {
    this.send({ id: id, result: result }, 'reserved')
  }

  fail(id: number, code: ErrorCode, message: string): void {
    this.send({ id: id, error: { code: code, message: message } }, 'reserved')
  }
}

export type DeviceSession = { key: string; baseKey: string; state: DeviceState }

export class DevicePeer extends Peer {
  readonly role = 'device'
  /** Set once the app has said hello. */
  session: DeviceSession | undefined
  replaced = false

  get label(): string {
    if (this.session === undefined) return 'device'
    const suffix = this.session.key.slice(this.session.baseKey.length)
    return `${this.session.state.hello.identity.name}${suffix}`
  }
}

export type ConnectedDevice = DevicePeer & { session: DeviceSession }

export class ToolPeer extends Peer {
  readonly role = 'tool'
  name: string | undefined
  readonly domains = new Set<string>()

  get label(): string {
    return this.name === undefined ? 'tool' : `tool ${this.name}`
  }
}
