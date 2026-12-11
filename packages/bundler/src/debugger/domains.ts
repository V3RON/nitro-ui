import type { PLATFORMS } from './constants'

export type Platform = (typeof PLATFORMS)[number]

export type DomainInfo = {
  name: string
  version: number
}

/** What an app says about itself and its device when it connects. */
export type DeviceIdentity = {
  platform: Platform
  appId: string
  stableId: string
  name: string
  model: string
  osVersion: string
  simulatorUdid?: string
  avdName?: string
  pid: number
}

/** The first message an app sends. */
export type HelloParams = {
  protocol: 1
  link: 1
  connectionId: string
  processId: string
  identity: DeviceIdentity
  domains: DomainInfo[]
}

/** `Target.destroyed`: a JavaScript runtime ended. */
export type TargetDestroyedParams = {
  target: 'js'
  generation: number
}

/** `Target.created`: a JavaScript runtime started. */
export type TargetCreatedParams = TargetDestroyedParams

/** `Device.domainAdded`. `target` and `generation` are set for a domain that a JavaScript runtime serves. */
export type DomainAddedParams = DomainInfo & {
  target?: 'js'
  generation?: number
}

/** `Device.domainRemoved`. */
export type DomainRemovedParams = {
  name: string
}

/** `Hub.hello`: a tool says its name. */
export type HubHelloParams = {
  name: string
}

/** The result of `Hub.time`. */
export type HubTimeResult = {
  now: number
}

/** `Hub.registerDomain`: a tool takes the requests that apps send to a domain. */
export type HubRegisterDomainParams = {
  name: string
}

export type TargetInfo = TargetCreatedParams & {
  domains: DomainInfo[]
}

/** A connected app, as in the result of `Hub.listDevices` and in `Hub.deviceAdded`. */
export type DeviceInfo = {
  /** Names the device in the `device` field of messages. */
  deviceKey: string
  name: string
  platform: Platform
  appId: string
  connected: boolean
  model: string
  osVersion: string
  simulatorUdid?: string
  avdName?: string
  domains: DomainInfo[]
  targets: TargetInfo[]
}

/** `Hub.deviceRemoved`. */
export type DeviceRemovedParams = {
  deviceKey: string
}
