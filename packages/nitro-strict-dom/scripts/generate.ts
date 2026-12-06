/**
 * Writes the files that are derived from the tables in `src/shared`:
 *
 * - `src/web/reset.css`, from the default styles (`defaults.ts`);
 * - `support.json`, merged with the committed file so that statuses written by the harness survive.
 *
 * Run `bun run generate` after changing a table. `test/` checks both files are current.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeSupportFile, renderResetCss } from '../src/shared'
import { supportFileSchema } from './support-schema'

const root = join(import.meta.dir, '..')

writeFileSync(join(root, 'src/web/reset.css'), renderResetCss())

const supportPath = join(root, 'support.json')
const existing = existsSync(supportPath) ? supportFileSchema.parse(JSON.parse(readFileSync(supportPath, 'utf8'))) : undefined
const merged = mergeSupportFile(existing)
writeFileSync(supportPath, `${JSON.stringify(merged, null, 2)}\n`)

console.log(`reset.css written, support.json has ${Object.keys(merged.entries).length} entries`)
