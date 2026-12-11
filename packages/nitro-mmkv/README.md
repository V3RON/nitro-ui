# NitroUI MMKV

Use `nitro-mmkv` to persist settings and cached data across app launches. The module uses MMKV on iOS and 64-bit Android.

Install the package as an app dependency.

```sh
bun add nitro-mmkv
```

Rebuild the native app after installation. The starter runs `nitro-ui prepare`
during installation to discover the module from `package.json`.
On iOS, the generated `NitroUIApp` Swift package links and
registers the module when the app calls `nitroUIRegisterAppModules()` at
startup, as in the starter project.

On Android, `NitroActivity` initializes MMKV before the JavaScript bundle runs.
If you host the runtime outside `NitroActivity`, call
`StorageModule.initialize(applicationContext)` before evaluating JavaScript.

Open the default store with `new MMKV()` or pass a stable ID for a separate
store. Reopening the same ID reads the same data.

```ts
import { MMKV } from 'nitro-mmkv'

const storage = new MMKV()
const cache = new MMKV({ id: 'response-cache' })

storage.set('theme', 'dark')
storage.set('launchCount', 1)
storage.set('onboardingComplete', false)
cache.set('response', JSON.stringify({ status: 'ready' }))

const theme = storage.getString('theme')
const launchCount = storage.getNumber('launchCount')
const onboardingComplete = storage.getBoolean('onboardingComplete')
const keys = storage.getAllKeys()
const wasRemoved = cache.remove('response')
```

`set` accepts strings, numbers, booleans, and `ArrayBuffer` values. Read a key
with the getter for the type you stored. A missing key returns `undefined`.
Use `contains` to check for a key, `clearAll` to empty a store, and `trim` to
reclaim unused space. `length` is the key count and `byteSize` is the number of
bytes in use.

The default store ID is `mmkv.default`. Calls are synchronous, so keep values
small. Data is unencrypted and scoped to the app.

## Inspect a Debug app's storage

Use the debugger's `MMKV` domain to inspect the stores the app has opened. Pass
the store ID returned by `MMKV.listInstances` to the other methods.

| Method | Params | Result |
| --- | --- | --- |
| `MMKV.listInstances` | None | `{ instances: [{ id, length, byteSize }] }` |
| `MMKV.listKeys` | `{ id }` | `{ keys: [{ key, type, byteSize }] }` |
| `MMKV.get` | `{ id, key, type? }` | `{ found, type?, byteSize?, value? }` |
| `MMKV.set` | `{ id, key, type, value }` | `{}` |
| `MMKV.delete` | `{ id, key }` | `{ deleted }` |

Use `boolean`, `buffer`, `string`, or `number` for `type`. A buffer value is a
hexadecimal string such as `"00ff"`. Use the strings `"NaN"`, `"Infinity"`,
and `"-Infinity"` for non-finite numbers. For each key, `byteSize` is the
encoded value size in bytes.

A value written before the current process started may have type `unknown`.
Pass its type to `MMKV.get` to read it, for example
`{ "id": "mmkv.default", "key": "theme", "type": "string" }`.

Enable `MMKV` to receive `MMKV.changed` events. Each event includes `id` and
`operation` (`set`, `delete`, or `clear`). A set or delete includes `key`. A
set also includes the new `type`.
