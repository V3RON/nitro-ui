import { z } from 'zod'

/** The runtime form of `support.schema.json`, for code that reads the file. The JSON schema is the contract. */
export const supportStatusSchema = z.enum(['supported', 'partial', 'unsupported', 'planned'])

export const supportEntrySchema = z.strictObject({
  web: supportStatusSchema,
  ios: supportStatusSchema,
  android: supportStatusSchema,
  spec: z.string().regex(/^[0-9]{2}$/),
  notes: z.string().min(1).optional(),
})

export const supportFileSchema = z.strictObject({
  version: z.literal(1),
  entries: z.record(z.string().regex(/^(property|value|element|attribute|event|member):.+$/), supportEntrySchema),
})
