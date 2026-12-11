import type { EventMessage, LinkChannel } from 'nitro-ui-bundler/debugger'
import { z } from 'zod'
import { BlobFiles, nameFiles, type SavedBlob } from './blobs'
import { describeDevices, describeDomains, domainSummary, parseDevices, pickDevice, printable, summary, type Device } from './devices'
import { CliError, errorMessage, EXIT, usageError, type ExitCode } from './errors'
import { DEFAULT_CALL_TIMEOUT_S, DEFAULT_URL, HELP } from './help'
import { abortChannels, HubClient, type Reply } from './hubClient'

const HUB_TIMEOUT_MS = 10_000
// The hub sends these domains' events to every tool, without an enable.
const ALWAYS_SENT = new Set(['Hub', 'Device', 'Target'])
const DOMAIN_NAME = /^[A-Z][A-Za-z0-9]*$/

const commandSchema = z.enum(['devices', 'domains', 'call', 'watch'])
type Command = z.infer<typeof commandSchema>

type CommandOption = 'device' | 'timeout' | 'out'
const COMMAND_OPTIONS: Record<Command, CommandOption[]> = {
  devices: [],
  domains: ['device'],
  call: ['device', 'timeout', 'out'],
  watch: ['device', 'out'],
}
const MAX_ARGUMENTS: Record<Command, number> = { devices: 0, domains: 0, call: 2, watch: Infinity }

export type DebugOptions = {
  help: boolean
  json: boolean
  url: string | undefined
  device: string | undefined
  timeout: string | undefined
  out: string | undefined
}

type Invocation = {
  command: Command
  args: string[]
  url: string
  json: boolean
  device: string | undefined
  timeout: number
  out: string | undefined
}

function parse(args: string[], options: DebugOptions): Invocation | { help: string } {
  const [name, ...rest] = args
  if (name === undefined) {
    if (options.help) return { help: HELP.debug }
    throw new CliError(EXIT.failed, HELP.debug)
  }
  const parsed = commandSchema.safeParse(name)
  if (parsed.success === false) throw usageError(`unknown command "${name}"`)
  const command = parsed.data
  if (options.help) return { help: HELP[command] }

  const checked: CommandOption[] = ['device', 'timeout', 'out']
  for (const option of checked) {
    if (options[option] === undefined) continue
    if (!COMMAND_OPTIONS[command].includes(option)) throw usageError(`${command} takes no --${option}`, command)
    if (options[option] === '') throw usageError(`--${option} is empty`, command)
  }
  const extra = rest.slice(MAX_ARGUMENTS[command])
  if (extra.length > 0) throw usageError(`too many arguments: ${extra.join(' ')}`, command)

  const url = options.url ?? DEFAULT_URL
  if (!URL.canParse(url) || !/^wss?:$/.test(new URL(url).protocol)) {
    throw usageError(`--url must be a ws:// or wss:// address, not "${url}"`, command)
  }
  const timeout = options.timeout === undefined ? DEFAULT_CALL_TIMEOUT_S : Number(options.timeout)
  if (!(timeout > 0 && timeout <= 2_000_000)) throw usageError('--timeout takes a number of seconds', command)

  return {
    command: command,
    args: rest,
    url: url,
    json: options.json || process.stdout.isTTY !== true,
    device: options.device,
    timeout: timeout,
    out: options.out,
  }
}

function stdoutFailed(error: Error): never {
  // A reader such as `head` closes the pipe once it has enough.
  if ('code' in error && error.code === 'EPIPE') process.exit(EXIT.ok)
  console.error(error.message)
  process.exit(EXIT.failed)
}

// Resolves once the line is written, so exiting cannot cut large output short.
function print(line: string): Promise<void> {
  return new Promise((resolve) => {
    process.stdout.write(`${line}\n`, (error) => {
      if (error) stdoutFailed(error)
      else resolve()
    })
  })
}

function reportUnnamed(unnamed: SavedBlob[]): void {
  for (const { file, byteLength } of unnamed) console.error(`saved ${byteLength} bytes to ${file}`)
}

async function within<T>(ms: number, message: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CliError(EXIT.timeout, `Timeout: ${message}`)), ms)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

function askHub(hub: HubClient, method: string, params?: unknown): Promise<Reply> {
  return within(HUB_TIMEOUT_MS, `no reply from the hub in ${HUB_TIMEOUT_MS / 1000} s`, hub.request(method, params))
}

async function listDevices(hub: HubClient): Promise<Device[]> {
  const reply = await askHub(hub, 'Hub.listDevices')
  return parseDevices(reply.result)
}

/** `devices` and `domains`. */
async function list({ command, url, json, device }: Invocation): Promise<void> {
  const hub = await HubClient.connect(url, HUB_TIMEOUT_MS)
  try {
    let found = await listDevices(hub)
    if (device !== undefined) found = [pickDevice(found, device)]
    let text: string
    if (command === 'devices') {
      text = json ? JSON.stringify(found.map(summary)) : describeDevices(found)
    } else {
      text = json ? JSON.stringify(found.map(domainSummary)) : describeDomains(found)
    }
    await print(text)
  } finally {
    await hub.close()
  }
}

function methodArgument(method: string | undefined): { method: string; domain: string; name: string } {
  if (method === undefined) throw usageError('call needs a method such as Device.state', 'call')
  const dot = method.indexOf('.')
  const domain = method.slice(0, dot)
  if (dot < 0 || dot === method.length - 1 || !DOMAIN_NAME.test(domain)) {
    throw usageError(`call needs a method such as Device.state, not "${method}"`, 'call')
  }
  return { method: method, domain: domain, name: method.slice(dot + 1) }
}

function paramsArgument(text: string | undefined): unknown {
  if (text === undefined) return undefined
  try {
    const params: unknown = JSON.parse(text)
    return params
  } catch (error) {
    throw usageError(`the params are not JSON: ${errorMessage(error)}`, 'call')
  }
}

async function call({ args, url, json, device, timeout, out }: Invocation): Promise<void> {
  const [methodText, paramsText] = args
  const { method, domain, name } = methodArgument(methodText)
  const params = paramsArgument(paramsText)
  if (domain === 'Hub' && device !== undefined) throw usageError('Hub.* methods take no --device', 'call')

  const deadline = Date.now() + timeout * 1000
  const hub = await HubClient.connect(url, Math.min(HUB_TIMEOUT_MS, timeout * 1000))
  const send = async () => {
    let key: string | undefined
    if (domain !== 'Hub') {
      key = pickDevice(await listDevices(hub), device).deviceKey
      if (!ALWAYS_SENT.has(domain) && name !== 'enable' && name !== 'disable') {
        await hub.request(`${domain}.enable`, undefined, key)
      }
    }
    const { result, channels } = await hub.request(method, params, key)
    return nameFiles(result ?? null, await new BlobFiles(hub, out).save(method, channels))
  }
  const sending = send()
  try {
    const left = Math.max(1, deadline - Date.now())
    const { payload, unnamed } = await within(left, `no reply to ${method} in ${timeout} s`, sending)
    reportUnnamed(unnamed)
    await print(JSON.stringify(payload, null, json ? 0 : 2))
  } finally {
    await hub.close()
    // After a timeout, let it remove a half-written file.
    await sending.catch(() => {})
  }
}

function interrupted(): Promise<void> {
  return new Promise((resolve) => {
    process.once('SIGINT', () => resolve())
    process.once('SIGTERM', () => resolve())
  })
}

async function watch({ args, url, device, out }: Invocation): Promise<void> {
  for (const domain of args) {
    if (!DOMAIN_NAME.test(domain)) throw usageError(`"${domain}" is not a domain name`, 'watch')
  }
  const wanted = new Set(args)
  const toEnable = [...wanted].filter((domain) => !ALWAYS_SENT.has(domain))
  const stopped = interrupted()

  const hub = await HubClient.connect(url, HUB_TIMEOUT_MS)
  const files = new BlobFiles(hub, out)
  let key: string | undefined
  const failure = Promise.withResolvers<never>()
  let printed = Promise.resolve()

  // Events print in the order they arrive, each after its bytes are saved.
  const printEvent = (event: EventMessage, channels: LinkChannel[]) => {
    const saving = files.save(event.method, channels)
    saving.catch(() => {})
    printed = printed
      .then(async () => {
        const saved = await saving.catch((error: unknown) => {
          // Bytes that never arrive cost only their file, not the watch.
          if (!(error instanceof CliError) || error.exitCode !== EXIT.protocol) throw error
          console.error(error.message)
          return []
        })
        const { payload, unnamed } = nameFiles(event.params, saved)
        reportUnnamed(unnamed)
        await print(JSON.stringify({ method: event.method, params: payload, device: event.device }))
      })
      .catch(failure.reject)
  }

  hub.onEvent = (event, channels) => {
    const domain = event.method.slice(0, event.method.indexOf('.'))
    const ours = key === undefined || event.device === key
    if (ours && key !== undefined && toEnable.length > 0) {
      if (event.method === 'Hub.deviceRemoved') console.error(`${printable(key)} disconnected; still watching`)
      if (event.method === 'Hub.deviceAdded') console.error(`${printable(key)} connected again`)
    }
    const named = wanted.size === 0 ? ALWAYS_SENT.has(domain) : wanted.has(domain)
    if (named && (ours || !ALWAYS_SENT.has(domain))) printEvent(event, channels)
    else abortChannels(channels)
  }

  const start = async () => {
    await askHub(hub, 'Hub.hello', { name: 'nitro-ui debug' })
    if (device !== undefined || toEnable.length > 0) key = pickDevice(await listDevices(hub), device).deviceKey
    for (const domain of toEnable) await hub.request(`${domain}.enable`, undefined, key)
    const what = [...wanted].join(', ') || 'devices and domains'
    const where = key === undefined ? '' : ` on ${printable(key)}`
    console.error(`watching ${what}${where}`)
    await hub.closed
    await printed
    throw new CliError(EXIT.unreachable, 'the hub closed the connection')
  }

  try {
    await Promise.race([stopped, failure.promise, start()])
    await printed
  } finally {
    await hub.close()
  }
}

const RUN: Record<Command, (invocation: Invocation) => Promise<void>> = {
  devices: list,
  domains: list,
  call: call,
  watch: watch,
}

/** Runs `nitro-ui debug` and exits the process with its exit code. */
export async function debug(args: string[], options: DebugOptions): Promise<never> {
  process.stdout.on('error', stdoutFailed)
  let exitCode: ExitCode = EXIT.ok
  try {
    const invocation = parse(args, options)
    if ('help' in invocation) await print(invocation.help)
    else await RUN[invocation.command](invocation)
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    console.error(error.message)
    exitCode = error.exitCode
  }
  // A connection that is still opening would otherwise keep the process alive.
  process.exit(exitCode)
}
