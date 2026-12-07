/**
 * Builds the entries that must be plain JavaScript: `nitro-strict-dom/bundler-plugin`,
 * `nitro-strict-dom/validator` and `nitro-strict-dom/vite`. Node (a Vite config) does not strip
 * TypeScript under `node_modules`, and these are loaded by Node. NitroUI's bundler (Bun)
 * resolves the same names to the source through the `bun` export condition.
 *
 *   bun scripts/build.ts [outdir]
 */
import { resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const outdir = resolve(process.argv[2] ?? resolve(root, 'dist'))

const result = await Bun.build({
  entrypoints: [resolve(root, 'src/compiler/plugin.ts'), resolve(root, 'src/compiler/validator.ts'), resolve(root, 'src/vite.ts')],
  outdir: outdir,
  target: 'node',
  format: 'esm',
  naming: { entry: '[name].js' },
  // Dependencies stay imports: StyleX's plugin pulls in Babel, and `vite` is only types here.
  external: ['node:*', '@stylexjs/unplugin', 'unplugin', 'vite'],
  sourcemap: 'none',
  minify: false,
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
// plugin.js -> bundler-plugin.js, the name of the export
const plugin = Bun.file(resolve(outdir, 'plugin.js'))
await Bun.write(resolve(outdir, 'bundler-plugin.js'), plugin)
await Bun.$`rm ${resolve(outdir, 'plugin.js')}`
console.log(`built ${outdir}`)
