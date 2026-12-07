// Usage: node build.mjs <root> [--ssr <entry>]
// Builds a sample project with the vite.config.ts in it, as `vite build` does, and prints
// { css, js, files } as one JSON line: the text of every emitted file by name.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { build } from 'vite'

const [root, ...rest] = process.argv.slice(2)
const ssrIndex = rest.indexOf('--ssr')
const ssrEntry = ssrIndex === -1 ? undefined : rest[ssrIndex + 1]
const outDir = ssrEntry === undefined ? 'dist' : 'dist-ssr'

try {
  await build({ root: root, logLevel: 'silent', build: { outDir: outDir, emptyOutDir: true, ...(ssrEntry === undefined ? {} : { ssr: ssrEntry }) } })
} catch (error) {
  console.log(JSON.stringify({ error: String(error?.message ?? error) }))
  process.exit(1)
}
const files = {}
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else files[relative(join(root, outDir), path)] = readFileSync(path, 'utf8')
  }
}
walk(join(root, outDir))
console.log(JSON.stringify({ files }))
