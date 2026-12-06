/** Rewrites `test/fixtures/contract-tables.json`. Read the comment of `contract-tables.ts` first: a change here is a format change. */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { contractTables } from './contract-tables'

const path = join(import.meta.dir, '../test/fixtures/contract-tables.json')
writeFileSync(path, `${JSON.stringify(contractTables(), null, 2)}\n`)
console.log(`wrote ${path}`)
