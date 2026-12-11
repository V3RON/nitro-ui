import { z } from 'zod'
import { CHANNEL_ID_PATTERN, DOMAIN_NAME_PATTERN, ERROR_CODES, MAX_JSON_MESSAGE_BYTES } from './constants'

export type ErrorCode = (typeof ERROR_CODES)[number]

/** A method or event name, such as `Device.state`. */
export type MethodName = `${string}.${string}`

export type Address = {
  /** The device key. Tools set it on what they send, and the hub sets it on what devices send. */
  device?: string
  target?: string
}

export type ErrorObject = {
  code: ErrorCode
  message: string
}

export type RequestMessage = Address & {
  id: number
  method: MethodName
  params?: unknown
  /** Ids of the link channels that carry this message's binary data. */
  channels?: string[]
}

export type ResponseMessage = Address & {
  id: number
  result?: unknown
  error?: ErrorObject
  channels?: string[]
}

export type EventMessage = Address & {
  method: MethodName
  params?: unknown
  channels?: string[]
}

export type Message = RequestMessage | ResponseMessage | EventMessage

/** Where a result or an event refers to binary data: an index into the message's `channels`. */
export type ChannelRef = {
  channel: number
}

export type ClassifiedMessage =
  | { kind: 'request'; message: RequestMessage }
  | { kind: 'response'; message: ResponseMessage }
  | { kind: 'event'; message: EventMessage }

export type MessageValidation = { ok: true; value: ClassifiedMessage } | { ok: false; errors: string[]; id?: number }

function isMethodName(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const dot = value.indexOf('.')
  return dot > 0 && dot < value.length - 1 && DOMAIN_NAME_PATTERN.test(value.slice(0, dot))
}

function isChannelList(value: unknown): boolean {
  return Array.isArray(value) && value.every((id) => typeof id === 'string' && CHANNEL_ID_PATTERN.test(id))
}

const id = z.int({ error: 'must be an integer' })
const payload = z.unknown().optional()
const method = z.custom<MethodName>(isMethodName, { error: 'must have the form "Domain.name"' })
const errorObject = z.looseObject({
  code: z.enum(ERROR_CODES, { error: `must be one of ${ERROR_CODES.join(', ')}` }),
  message: z.string({ error: 'must be a string' }),
}, { error: 'must be an object' })
const shared = {
  device: z.string({ error: 'must be a string' }).optional(),
  target: z.string({ error: 'must be a string' }).optional(),
  channels: z.custom<string[]>(isChannelList, { error: 'must be an array of channel ids' }).optional(),
}

const requestSchema = z.looseObject({ ...shared, id: id, method: method, params: payload }) satisfies z.ZodType<RequestMessage>
const responseSchema = z.looseObject({ ...shared, id: id, result: payload, error: errorObject.optional() }) satisfies z.ZodType<ResponseMessage>
const eventSchema = z.looseObject({ ...shared, method: method, params: payload }) satisfies z.ZodType<EventMessage>
const fieldsSchema = z.looseObject({ ...shared, id: id.optional(), method: method.optional(), error: errorObject.optional() })

/** Turns zod issues into messages such as `error.code must be one of ...`. */
export function describeIssues(error: z.ZodError, prefix: PropertyKey[] = []): string[] {
  return error.issues.map((issue) => {
    let path = ''
    for (const key of [...prefix, ...issue.path]) {
      if (typeof key === 'number') path += `[${key}]`
      else path += path === '' ? String(key) : `.${String(key)}`
    }
    return path === '' ? issue.message : `${path} ${issue.message}`
  })
}

const jsonObject = z.record(z.string(), z.unknown())

/** Checks a parsed JSON value and says whether it is a request, a response or an event. */
export function validateMessage(value: unknown): MessageValidation {
  const object = jsonObject.safeParse(value)
  if (!object.success) return { ok: false, errors: ['message must be a JSON object'] }
  const data = object.data

  const errors: string[] = []
  const hasId = data.id !== undefined
  const hasMethod = data.method !== undefined
  if (!hasId && !hasMethod) errors.push('message needs an id, a method, or both')
  const fields = fieldsSchema.safeParse(data)
  if (!fields.success) errors.push(...describeIssues(fields.error))

  let kind: ClassifiedMessage['kind']
  if (!hasMethod) kind = 'response'
  else if (hasId) kind = 'request'
  else kind = 'event'

  if (kind === 'response') {
    if (data.params !== undefined) errors.push('params is not allowed in a response')
    if (data.result !== undefined && data.result !== null && data.error !== undefined) {
      errors.push('a response cannot have both result and error')
    }
  } else {
    const article = kind === 'event' ? 'an' : 'a'
    if (data.result !== undefined) errors.push(`result is not allowed in ${article} ${kind}`)
    if (data.error !== undefined) errors.push(`error is not allowed in ${article} ${kind}`)
  }

  if (errors.length > 0) {
    const known = id.safeParse(data.id)
    if (!known.success) return { ok: false, errors: errors }
    return { ok: false, errors: errors, id: known.data }
  }
  if (kind === 'request') return { ok: true, value: { kind: kind, message: requestSchema.parse(data) } }
  if (kind === 'event') return { ok: true, value: { kind: kind, message: eventSchema.parse(data) } }
  // A device may send `result: null` next to an error.
  const { result, ...withoutResult } = data
  const response = result === null && data.error !== undefined ? withoutResult : data
  return { ok: true, value: { kind: kind, message: responseSchema.parse(response) } }
}

function exceedsJsonLimit(text: string): boolean {
  if (text.length > MAX_JSON_MESSAGE_BYTES) return true
  if (text.length * 3 <= MAX_JSON_MESSAGE_BYTES) return false
  return new TextEncoder().encode(text).length > MAX_JSON_MESSAGE_BYTES
}

/** `validateMessage` for the text of one WebSocket message, including the size limit. */
export function parseMessage(text: string): MessageValidation {
  if (exceedsJsonLimit(text)) {
    return { ok: false, errors: [`message is larger than ${MAX_JSON_MESSAGE_BYTES} bytes`] }
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { ok: false, errors: [`invalid JSON: ${error instanceof Error ? error.message : String(error)}`] }
  }
  return validateMessage(value)
}
