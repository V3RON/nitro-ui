// The native entry registers the runtime's host types, which loads Nitro and needs a device. The
// bundles of the compiler tests run in plain Bun and are about the compiled output, so this app
// plugin leaves the runtime out of them.
export default () => ({
  name: 'nitro-strict-dom-test:no-runtime',
  load: (id: string) => (id.endsWith('/src/native/runtime/host.ts') ? 'export const boxHostTypes = {}' : null),
})
