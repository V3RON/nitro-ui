import type { DeviceInfo, DomainInfo } from 'nitro-ui-bundler/debugger'
import { z } from 'zod'
import { CliError, EXIT } from './errors'

const domainSchema = z.object({ name: z.string(), version: z.number() }) satisfies z.ZodType<DomainInfo>

// The parts of `Hub.listDevices` that the CLI shows.
const deviceSchema = z.object({
  deviceKey: z.string(),
  name: z.string(),
  platform: z.enum(['ios', 'android']),
  appId: z.string(),
  model: z.string(),
  osVersion: z.string(),
  simulatorUdid: z.string().optional(),
  avdName: z.string().optional(),
  domains: z.array(domainSchema),
}) satisfies z.ZodType<Omit<DeviceInfo, 'connected' | 'targets'>>

export type Device = z.infer<typeof deviceSchema>

export function parseDevices(result: unknown): Device[] {
  const devices = z.array(deviceSchema).safeParse(result)
  if (devices.success === false) {
    throw new CliError(EXIT.protocol, `cannot read the hub's device list:\n${z.prettifyError(devices.error)}`)
  }
  return devices.data
}

function sortedDomains(device: Device): DomainInfo[] {
  return [...device.domains].sort((a, b) => a.name.localeCompare(b.name))
}

/** A device as `devices --json` prints it. */
export function summary(device: Device): Device {
  return {
    deviceKey: device.deviceKey,
    name: device.name,
    platform: device.platform,
    appId: device.appId,
    model: device.model,
    osVersion: device.osVersion,
    simulatorUdid: device.simulatorUdid,
    avdName: device.avdName,
    domains: sortedDomains(device),
  }
}

/** A device as `domains --json` prints it. */
export function domainSummary(device: Device) {
  return { deviceKey: device.deviceKey, name: device.name, domains: sortedDomains(device) }
}

// Apps choose their names, so keep control characters away from the terminal.
export function printable(text: string): string {
  return text.replace(/\p{Cc}/gu, '?')
}

function virtualDevice(device: Device): string | undefined {
  if (device.simulatorUdid !== undefined) return `simulator ${device.simulatorUdid}`
  if (device.avdName !== undefined) return `avd ${device.avdName}`
  return undefined
}

export function describeDevices(devices: Device[]): string {
  if (devices.length === 0) return 'no devices connected'
  const blocks = devices.map((device) => {
    const lines = [`${device.deviceKey}  ${device.name}`, `  ${device.platform} ${device.osVersion}, ${device.model}, ${device.appId}`]
    const virtual = virtualDevice(device)
    if (virtual !== undefined) lines.push(`  ${virtual}`)
    const names = sortedDomains(device).map((domain) => domain.name)
    lines.push(`  domains: ${names.join(', ') || 'none'}`)
    return lines.map(printable).join('\n')
  })
  return blocks.join('\n')
}

export function describeDomains(devices: Device[]): string {
  if (devices.length === 0) return 'no devices connected'
  const blocks = devices.map((device) => {
    const lines = sortedDomains(device).map((domain) => `  ${domain.name} ${domain.version}`)
    if (lines.length === 0) lines.push('  no domains')
    return [`${device.deviceKey}  ${device.name}`, ...lines].map(printable).join('\n')
  })
  return blocks.join('\n')
}

function deviceError(message: string, among: Device[]): CliError {
  const choices = among.map((device) => {
    const kind = [device.platform, virtualDevice(device)].filter((part) => part !== undefined).join(', ')
    return printable(`  ${device.deviceKey}  ${device.name} (${kind})  ${device.appId}`)
  })
  return new CliError(EXIT.device, [message, ...choices].join('\n'))
}

/** The device that `--device` names, or the only one when there is no `--device`. */
export function pickDevice(devices: Device[], wanted: string | undefined): Device {
  const [first, ...others] = devices
  if (first === undefined) throw deviceError('no devices connected', [])
  if (wanted === undefined) {
    if (others.length === 0) return first
    throw deviceError(`${devices.length} devices are connected; pick one with --device:`, devices)
  }
  const udid = wanted.toLowerCase()
  // An exact key wins over a UDID or AVD name, and those win over the start of a key.
  const tests: ((device: Device) => boolean)[] = [
    (device) => device.deviceKey === wanted,
    (device) => device.simulatorUdid?.toLowerCase() === udid || device.avdName === wanted,
    (device) => device.deviceKey.startsWith(wanted),
  ]
  for (const test of tests) {
    const found = devices.filter(test)
    const [match, ...more] = found
    if (match === undefined) continue
    if (more.length === 0) return match
    throw deviceError(`--device ${wanted} matches ${found.length} devices:`, found)
  }
  throw deviceError(`no device matches --device ${wanted}; connected:`, devices)
}
