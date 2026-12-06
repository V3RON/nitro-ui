import type { Platform } from '../fixture'

export type PixelRatio = { ratio: number; source: string }

function run(command: string[]): string {
  const result = Bun.spawnSync(command, { stdout: 'pipe', stderr: 'pipe' })
  if (result.exitCode !== 0) throw new Error(`${command.join(' ')} failed: ${result.stderr.toString().trim()}`)
  return result.stdout.toString()
}

/**
 * Asks the operating system for the display scale of the device the frames are measured on. The app cannot report it to
 * JavaScript (`Screen.displayScale` is reachable only from a `Window`, which the harness runner does not expose), so the host
 * asks and stamps the number on every `PARITY` line it writes to the log, and `report` checks it against the pixel ratio of the
 * browser frames the log is compared with.
 * - Android: `adb shell wm density`, the override if there is one, divided by 160.
 * - iOS simulator: `ArtworkDeviceScaleFactor` in the capabilities of the simulator's device type.
 */
export function devicePixelRatio(platform: Platform, device: string): PixelRatio {
  if (platform === 'android') {
    const text = run(['perl', '-e', 'alarm 60; exec @ARGV', 'adb', '-s', device, 'shell', 'wm', 'density'])
    const override = /Override density:\s*(\d+)/.exec(text)
    const physical = /Physical density:\s*(\d+)/.exec(text)
    const dpi = Number((override ?? physical)?.[1])
    if (!Number.isFinite(dpi) || dpi <= 0) throw new Error(`Cannot read the density of ${device} from: ${text.trim()}`)
    return { ratio: dpi / 160, source: `adb shell wm density: ${dpi} dpi` }
  }
  const devices = JSON.parse(run(['xcrun', 'simctl', 'list', 'devices', '-j'])) as { devices: Record<string, { udid: string; deviceTypeIdentifier?: string }[]> }
  const typeId = Object.values(devices.devices).flat().find((candidate) => candidate.udid === device)?.deviceTypeIdentifier
  if (typeId === undefined) throw new Error(`No simulator with UDID ${device}`)
  const types = JSON.parse(run(['xcrun', 'simctl', 'list', 'devicetypes', '-j'])) as { devicetypes: { identifier: string; bundlePath: string }[] }
  const bundle = types.devicetypes.find((candidate) => candidate.identifier === typeId)?.bundlePath
  if (bundle === undefined) throw new Error(`No device type ${typeId}`)
  const ratio = Number(run(['plutil', '-extract', 'capabilities.ArtworkTraits.ArtworkDeviceScaleFactor', 'raw', '-o', '-', `${bundle}/Contents/Resources/capabilities.plist`]).trim())
  if (!Number.isFinite(ratio) || ratio <= 0) throw new Error(`Cannot read ArtworkDeviceScaleFactor of ${typeId}`)
  return { ratio: ratio, source: `${typeId} ArtworkDeviceScaleFactor ${ratio}` }
}
