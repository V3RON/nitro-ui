import type { ServerWebSocket } from 'bun'
import { subscribeListener } from './link/ports/link/ipc.js'
import type { UplinkTransportConnection } from './link/ports/link/index.js'

const OPEN = 1

// A write resolves when the peer has the bytes: each ping carries the number of bytes sent so far, and
// the peer's pong echoes it. A WebSocket client's `bufferedAmount` does not say that.
abstract class AckTransport implements UplinkTransportConnection {
  readonly #dataListeners = new Set<(chunk: string) => void>()
  readonly #binaryListeners = new Set<(bytes: Uint8Array) => void>()
  readonly #closeListeners = new Set<() => void>()
  readonly #errorListeners = new Set<(error: Error) => void>()
  readonly #sentListeners = new Set<() => void>()
  readonly #pongListeners = new Set<() => void>()
  readonly #pendingText: string[] = []
  readonly #pendingBinary: Uint8Array[] = []
  readonly #waiting: { readonly end: number; readonly resolve: () => void }[] = []
  #sent = 0
  #acked = 0
  #probe: number | undefined
  readonly #outstanding = new Set<number>()
  #closed = false

  protected abstract transmit(data: string | Uint8Array, size: number): boolean
  protected abstract ping(payload: string): boolean
  protected abstract closeSocket(): void

  get closed(): boolean {
    return this.#closed
  }

  get unsentBytes(): number {
    return this.#closed ? 0 : this.#sent - this.#acked
  }

  onData(listener: (chunk: string) => void): () => void {
    const unsubscribe = subscribeListener(this.#dataListeners, listener)
    for (const chunk of this.#pendingText.splice(0)) listener(chunk)
    return unsubscribe
  }

  onBinary(listener: (bytes: Uint8Array) => void): () => void {
    const unsubscribe = subscribeListener(this.#binaryListeners, listener)
    for (const bytes of this.#pendingBinary.splice(0)) listener(bytes)
    return unsubscribe
  }

  onClose(listener: () => void): () => void {
    if (this.#closed) {
      listener()
      return () => {}
    }
    return subscribeListener(this.#closeListeners, listener)
  }

  onError(listener: (error: Error) => void): () => void {
    return subscribeListener(this.#errorListeners, listener)
  }

  onSent(listener: () => void): () => void {
    return subscribeListener(this.#sentListeners, listener)
  }

  onPong(listener: () => void): () => void {
    return subscribeListener(this.#pongListeners, listener)
  }

  heartbeat(): boolean {
    return !this.#closed && this.ping('hb')
  }

  write(contents: string): Promise<void> {
    return this.#write(contents, Buffer.byteLength(contents))
  }

  writeBinary(bytes: Uint8Array): Promise<void> {
    return this.#write(bytes, bytes.length)
  }

  async close(): Promise<void> {
    if (this.#closed) return
    this.closeSocket()
    this.handleClose()
  }

  #write(data: string | Uint8Array, size: number): Promise<void> {
    if (this.#closed || !this.transmit(data, size)) return Promise.resolve()
    this.#sent += size
    if (this.#sent === this.#acked) return Promise.resolve()
    const done = new Promise<void>((resolve) => this.#waiting.push({ end: this.#sent, resolve: resolve }))
    this.sendProbe()
    return done
  }

  protected sendProbe(): void {
    if (this.#closed || this.#probe !== undefined || this.#sent === this.#acked) return
    this.#probe = this.#sent
    if (this.ping(String(this.#sent))) this.#outstanding.add(this.#sent)
    else this.#probe = undefined
  }

  protected handlePong(payload: string): void {
    for (const listener of this.#pongListeners) listener()
    if (this.#probe === undefined) return
    const count = /^\d+$/.test(payload) ? Number(payload) : NaN
    if (!this.#outstanding.has(count)) {
      this.#probe = undefined
      this.sendProbe()
      return
    }
    this.#acked = count
    this.#probe = undefined
    for (const pinged of this.#outstanding) if (pinged <= count) this.#outstanding.delete(pinged)
    while (this.#waiting[0] !== undefined && this.#waiting[0].end <= this.#acked) {
      this.#waiting.shift()?.resolve()
    }
    for (const listener of this.#sentListeners) listener()
    this.sendProbe()
  }

  protected handleMessage(message: string | Uint8Array): void {
    if (typeof message === 'string') {
      if (this.#dataListeners.size === 0) this.#pendingText.push(message)
      else for (const listener of this.#dataListeners) listener(message)
      return
    }
    if (this.#binaryListeners.size === 0) this.#pendingBinary.push(message)
    else for (const listener of this.#binaryListeners) listener(message)
  }

  protected handleError(error: Error): void {
    for (const listener of this.#errorListeners) listener(error)
  }

  protected handleClose(): void {
    if (this.#closed) return
    this.#closed = true
    for (const entry of this.#waiting.splice(0)) entry.resolve()
    for (const listener of this.#closeListeners) listener()
  }
}

/** The server's end of one socket. Feed it the socket's events through `events`. */
export class BunServerTransport extends AckTransport {
  readonly #socket: ServerWebSocket<unknown>

  constructor(socket: ServerWebSocket<unknown>) {
    super()
    this.#socket = socket
  }

  protected transmit(data: string | Uint8Array, size: number): boolean {
    if (this.#socket.readyState !== OPEN) return false
    // Bun returns 0 when it drops a message that would exceed `backpressureLimit`. The stream is
    // broken from then on, so the connection has to go.
    if (this.#socket.send(data) !== 0 || size === 0) return true
    this.handleError(new Error('websocket dropped a message: over backpressureLimit'))
    this.#socket.terminate()
    this.handleClose()
    return false
  }

  protected ping(payload: string): boolean {
    return this.#socket.ping(payload) !== 0
  }

  protected closeSocket(): void {
    this.#socket.close()
  }

  readonly events = {
    close: (): void => this.handleClose(),
    drain: (): void => this.sendProbe(),
    message: (message: string | Buffer): void => {
      if (typeof message === 'string') this.handleMessage(message)
      else this.handleMessage(new Uint8Array(message.buffer, message.byteOffset, message.byteLength))
    },
    pong: (payload: Buffer): void => this.handlePong(payload.toString()),
  }
}

/** A tool's end of a connection to the hub. Pass it to `createLink` with `end: 'worker'`. */
export class BunClientTransport extends AckTransport {
  readonly #socket: WebSocket

  private constructor(socket: WebSocket) {
    super()
    this.#socket = socket
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('message', (event) => {
      const data: unknown = event.data
      if (typeof data === 'string') this.handleMessage(data)
      else if (data instanceof ArrayBuffer) this.handleMessage(new Uint8Array(data))
    })
    // Bun's client reports pongs, which the DOM's WebSocket does not.
    socket.addEventListener('pong', (event) => {
      if (!(event instanceof MessageEvent)) return
      const data: unknown = event.data
      if (data instanceof ArrayBuffer || data instanceof Uint8Array) this.handlePong(new TextDecoder().decode(data))
    })
    socket.addEventListener('close', () => this.handleClose())
    socket.addEventListener('error', () => {
      this.handleError(new Error('websocket error'))
      this.handleClose()
    })
  }

  /** Opens a socket, such as `ws://localhost:8081/debugger/tool`. */
  static connect(url: string): Promise<BunClientTransport> {
    const socket = new WebSocket(url)
    const connection = new BunClientTransport(socket)
    return new Promise((resolve, reject) => {
      const fail = () => reject(new Error('could not open the websocket'))
      socket.addEventListener('open', () => resolve(connection), { once: true })
      socket.addEventListener('error', fail, { once: true })
      socket.addEventListener('close', fail, { once: true })
    })
  }

  protected transmit(data: string | Uint8Array): boolean {
    if (this.#socket.readyState !== OPEN) return false
    this.#socket.send(data)
    return true
  }

  protected ping(payload: string): boolean {
    this.#socket.ping(payload)
    return true
  }

  protected closeSocket(): void {
    this.#socket.close()
  }
}
