import { mkdir, mkdtemp, open, rm, type FileHandle } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { LinkChannel } from 'nitro-ui-bundler/debugger'
import { CliError, errorMessage, EXIT } from './errors'
import { abortChannels, type HubClient } from './hubClient'

export type SavedBlob = { channel: number; file: string; byteLength: number }

/** Saves the binary data of messages to new files, in `out` or in a new temporary folder. */
export class BlobFiles {
  #directory: Promise<string> | undefined
  #count = 0

  constructor(
    private readonly hub: HubClient,
    private readonly out: string | undefined,
  ) {}

  async save(method: string, channels: LinkChannel[]): Promise<SavedBlob[]> {
    const saving = channels.map((channel, index) => this.#saveOne(method, channel, index))
    try {
      return await Promise.all(saving)
    } catch (error) {
      abortChannels(channels)
      // The others remove their half-written files before the command can exit.
      await Promise.allSettled(saving)
      if (error instanceof CliError) throw error
      throw new CliError(EXIT.failed, `cannot save the bytes of ${method}: ${errorMessage(error)}`)
    }
  }

  async #saveOne(method: string, channel: LinkChannel, index: number): Promise<SavedBlob> {
    this.#directory ??= this.#makeDirectory()
    const { file, handle } = await this.#createFile(await this.#directory, method)
    let byteLength = 0
    try {
      const reader = channel.readable.getReader()
      for (;;) {
        const { value, done } = await reader.read().catch((error: unknown) => {
          throw this.#incomplete(method, error)
        })
        if (done) break
        await handle.writeFile(value)
        byteLength += value.length
      }
    } catch (error) {
      await rm(file, { force: true })
      throw error
    } finally {
      await handle.close()
    }
    return { channel: index, file: file, byteLength: byteLength }
  }

  // A channel fails when the whole connection closes, or when the app or the hub gives up on it.
  #incomplete(method: string, error: unknown): CliError {
    const exitCode = this.hub.disconnected ? EXIT.unreachable : EXIT.protocol
    return new CliError(exitCode, `the bytes of ${method} did not all arrive: ${errorMessage(error)}`)
  }

  async #createFile(directory: string, method: string): Promise<{ file: string; handle: FileHandle }> {
    const name = method.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)
    for (;;) {
      const file = join(directory, `${name}-${++this.#count}.bin`)
      try {
        return { file: file, handle: await open(file, 'wx') }
      } catch (error) {
        const taken = error instanceof Error && 'code' in error && error.code === 'EEXIST'
        if (!taken) throw error
      }
    }
  }

  async #makeDirectory(): Promise<string> {
    if (this.out === undefined) return mkdtemp(join(tmpdir(), 'nitro-ui-debug-'))
    const directory = resolve(this.out)
    await mkdir(directory, { recursive: true })
    return directory
  }
}

/** Adds the file and size to each `{ "channel": n }` in a payload. `unnamed` are the files it never refers to. */
export function nameFiles(payload: unknown, saved: SavedBlob[]): { payload: unknown; unnamed: SavedBlob[] } {
  if (saved.length === 0) return { payload: payload, unnamed: [] }
  const named = new Set<SavedBlob>()
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk)
    if (typeof value !== 'object' || value === null) return value
    const entries: [string, unknown][] = Object.entries(value)
    const [first] = entries
    if (entries.length === 1 && first !== undefined && first[0] === 'channel' && typeof first[1] === 'number') {
      const blob = saved[first[1]]
      if (blob !== undefined) {
        named.add(blob)
        return blob
      }
    }
    return Object.fromEntries(entries.map(([key, entry]) => [key, walk(entry)]))
  }
  const walked = walk(payload)
  return { payload: walked, unnamed: saved.filter((blob) => !named.has(blob)) }
}
