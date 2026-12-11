import { z } from 'zod'
import { DOMAIN_NAME_PATTERN, LINK_VERSION, PLATFORMS, PROTOCOL_VERSION } from './constants'
import type { HelloParams } from './domains'
import { describeIssues } from './messages'

export type HelloValidation =
  | { ok: true; value: HelloParams }
  | { ok: false; errors: string[]; versionMismatch?: { protocol: number; link: number | null } }

const string = z.string({ error: 'must be a string' })
const nonEmptyString = z.string({ error: 'must be a non-empty string' }).min(1, { error: 'must be a non-empty string' })
const nonNegativeInteger = z.int({ error: 'must be a non-negative integer' }).min(0, { error: 'must be a non-negative integer' })
const domainName = z.string({ error: 'must be a domain name' }).regex(DOMAIN_NAME_PATTERN, { error: 'must be a domain name' })

const domains = z.array(
  z.looseObject({ name: domainName, version: nonNegativeInteger }, { error: 'must be an object' }),
  { error: 'must be an array' },
).superRefine((list, context) => {
  const seen = new Set<string>()
  for (const [index, { name }] of list.entries()) {
    if (seen.has(name)) {
      context.addIssue({ code: 'custom', path: [index, 'name'], message: `repeats ${name}: names are unique per device` })
    }
    seen.add(name)
  }
})

const paramsSchema = z.looseObject({
  protocol: z.literal(PROTOCOL_VERSION, { error: 'must be a number' }),
  link: z.literal(LINK_VERSION, { error: 'must be a number' }),
  connectionId: nonEmptyString,
  processId: nonEmptyString,
  identity: z.looseObject({
    platform: z.enum(PLATFORMS, { error: `must be one of ${PLATFORMS.join(', ')}` }),
    appId: nonEmptyString,
    stableId: nonEmptyString,
    name: string,
    model: string,
    osVersion: string,
    simulatorUdid: string.optional(),
    avdName: string.optional(),
    pid: nonNegativeInteger,
  }, { error: 'must be an object' }),
  domains: domains,
}) satisfies z.ZodType<HelloParams>

const jsonObject = z.record(z.string(), z.unknown())

/** Checks an app's first message. A different protocol or link version is reported on its own. */
export function validateHello(value: unknown): HelloValidation {
  const message = jsonObject.safeParse(value)
  if (!message.success) return { ok: false, errors: ['message must be a JSON object'] }

  const errors: string[] = []
  if (message.data.method !== 'Device.hello') errors.push('method must be "Device.hello"')
  if (message.data.id !== undefined) errors.push('Device.hello is an event and has no id')

  const params = jsonObject.safeParse(message.data.params)
  if (!params.success) return { ok: false, errors: [...errors, 'params must be an object'] }

  const { protocol, link } = params.data
  if (typeof protocol === 'number' && (protocol !== PROTOCOL_VERSION || (typeof link === 'number' && link !== LINK_VERSION))) {
    const linkSeen = typeof link === 'number' ? link : null
    errors.push(
      `version mismatch: protocol ${protocol}, link ${linkSeen}; expected protocol ${PROTOCOL_VERSION}, link ${LINK_VERSION}`,
    )
    return { ok: false, errors: errors, versionMismatch: { protocol: protocol, link: linkSeen } }
  }

  const parsed = paramsSchema.safeParse(params.data)
  if (!parsed.success) errors.push(...describeIssues(parsed.error, ['params']))
  if (!parsed.success || errors.length > 0) return { ok: false, errors: errors }
  return { ok: true, value: parsed.data }
}
