import { z } from 'zod'
import { DOMAIN_NAME_PATTERN } from './constants'
import type { DeviceInfo, DomainInfo, HelloParams } from './domains'

type Domain = {
  version: number
  generation?: number
}

const generation = z.int().min(0)
const name = z.string().regex(DOMAIN_NAME_PATTERN)
const targetParams = z.object({ generation: generation })
const domainRemovedParams = z.object({ name: name })
const domainAddedParams = z.union([
  z.object({ name: name, version: z.int(), target: z.undefined().optional() }),
  z.object({ name: name, version: z.int(), target: z.literal('js'), generation: generation }),
])

/** What a connected app serves, kept current from the events it sends. */
export class DeviceState {
  readonly #domains = new Map<string, Domain>()
  readonly #generations = new Set<number>()

  constructor(readonly hello: HelloParams) {
    for (const domain of hello.domains) this.#domains.set(domain.name, { version: domain.version })
  }

  isJsDomain(domain: string): boolean {
    return this.#domains.get(domain)?.generation !== undefined
  }

  /** Returns false for an event it should understand but cannot read. */
  apply(method: string, params: unknown): boolean {
    if (method === 'Target.created' || method === 'Target.destroyed') {
      const target = targetParams.safeParse(params)
      if (!target.success) return false
      if (method === 'Target.created') {
        this.#generations.add(target.data.generation)
        return true
      }
      this.#generations.delete(target.data.generation)
      for (const [domain, owner] of this.#domains) {
        if (owner.generation === target.data.generation) this.#domains.delete(domain)
      }
      return true
    }
    if (method === 'Device.domainRemoved') {
      const removed = domainRemovedParams.safeParse(params)
      if (!removed.success) return false
      this.#domains.delete(removed.data.name)
      return true
    }
    if (method !== 'Device.domainAdded') return true
    const added = domainAddedParams.safeParse(params)
    if (!added.success) return false
    const domain: Domain = { version: added.data.version }
    if (added.data.target === 'js') domain.generation = added.data.generation
    this.#domains.set(added.data.name, domain)
    return true
  }

  info(deviceKey: string): DeviceInfo {
    const domains: DomainInfo[] = []
    const targets = new Map<number, DomainInfo[]>([...this.#generations].map((generation) => [generation, []]))
    for (const [name, { version, generation }] of this.#domains) {
      domains.push({ name: name, version: version })
      if (generation === undefined) continue
      const list = targets.get(generation) ?? []
      list.push({ name: name, version: version })
      targets.set(generation, list)
    }
    const { identity } = this.hello
    return {
      deviceKey: deviceKey,
      name: identity.name,
      platform: identity.platform,
      appId: identity.appId,
      connected: true,
      model: identity.model,
      osVersion: identity.osVersion,
      ...(identity.simulatorUdid === undefined ? {} : { simulatorUdid: identity.simulatorUdid }),
      ...(identity.avdName === undefined ? {} : { avdName: identity.avdName }),
      domains: domains,
      targets: [...targets]
        .sort(([a], [b]) => a - b)
        .map(([generation, list]) => ({ target: 'js', generation: generation, domains: list })),
    }
  }
}
