import { connectDebuggerTool, parseMessage, type EventMessage, type LinkChannel, type LinkConnection } from 'nitro-ui-bundler/debugger'
import { CliError, EXIT } from './errors'

export type Reply = { result: unknown; channels: LinkChannel[] }

type Pending = { resolve: (reply: Reply) => void; reject: (error: Error) => void }

function closedByHub(): CliError {
  return new CliError(EXIT.unreachable, 'the hub closed the connection')
}

export function abortChannels(channels: LinkChannel[]): void {
  for (const channel of channels) channel.abort()
}

/** One tool connection to the debugger hub. */
export class HubClient {
  /** Takes the events the hub sends. Whoever takes one has to read or abort its channels. */
  onEvent: (event: EventMessage, channels: LinkChannel[]) => void = (_event, channels) => abortChannels(channels)
  /** Resolves when the connection ends, from either side. */
  readonly closed: Promise<void>
  readonly #link: LinkConnection
  readonly #pending = new Map<number, Pending>()
  #nextId = 1

  private constructor(link: LinkConnection) {
    this.#link = link
    link.onData((text) => this.#receive(text))
    this.closed = new Promise((resolve) => {
      link.onClose(() => {
        for (const { reject } of this.#pending.values()) reject(closedByHub())
        this.#pending.clear()
        resolve()
      })
    })
  }

  static async connect(url: string, timeoutMs: number): Promise<HubClient> {
    const unreachable = new CliError(
      EXIT.unreachable,
      `cannot reach the debugger hub at ${url}. It runs in the dev server, which \`bun run start\` starts.`,
    )
    const opening = connectDebuggerTool(url)
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(unreachable), timeoutMs)
    })
    try {
      return new HubClient(await Promise.race([opening, late]))
    } catch {
      void opening.then((link) => link.close()).catch(() => {})
      throw unreachable
    } finally {
      clearTimeout(timer)
    }
  }

  get disconnected(): boolean {
    return this.#link.closed
  }

  request(method: string, params?: unknown, device?: string): Promise<Reply> {
    if (this.#link.closed) return Promise.reject(closedByHub())
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve: resolve, reject: reject })
      void this.#link.write(JSON.stringify({ id: id, method: method, params: params, device: device }))
    })
  }

  close(): Promise<void> {
    return this.#link.close()
  }

  #receive(text: string): void {
    const parsed = parseMessage(text)
    if (!parsed.ok) {
      console.error(`ignored a message from the hub: ${parsed.errors.join('; ')}`)
      return
    }
    const received = parsed.value
    const channels = this.#accept(received.message.channels ?? [])
    if (received.kind === 'event') {
      this.onEvent(received.message, channels)
      return
    }
    if (received.kind === 'request') {
      abortChannels(channels)
      return
    }
    const { id, result, error } = received.message
    const pending = this.#pending.get(id)
    this.#pending.delete(id)
    if (pending === undefined) {
      abortChannels(channels)
      return
    }
    if (error === undefined) {
      pending.resolve({ result: result, channels: channels })
      return
    }
    abortChannels(channels)
    const exitCode = error.code === 'Timeout' ? EXIT.timeout : EXIT.protocol
    pending.reject(new CliError(exitCode, `${error.code}: ${error.message}`))
  }

  #accept(ids: string[]): LinkChannel[] {
    return ids.flatMap((id) => {
      try {
        return [this.#link.acceptChannel(id)]
      } catch {
        // It ended before its message was read.
        return []
      }
    })
  }
}
