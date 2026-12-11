import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Connected, Update } from '../src/protocol'

type ServerMessage = Connected | Update

const devServerPath = resolve(import.meta.dir, '../src/dev.ts')
const dependencySource = (value: string) => `export const value = ${JSON.stringify(value)}\nimport.meta.hot.accept()\n`

let app: string
let dependency: string
let url: string
let server: Bun.Subprocess<'ignore', 'pipe', 'inherit'>

// The app resolves packages from the bundler's node_modules, so it lives next to this file.
beforeAll(async () => {
  app = await mkdtemp(join(import.meta.dir, 'dev-server-'))
  await mkdir(join(app, 'src'))
  const entry = join(app, 'src/index.ts')
  dependency = join(app, 'src/dependency.ts')
  await writeFile(entry, [
    "import { Platform } from 'nitro-ui-core'",
    "import { value } from './dependency'",
    "globalThis.devServerTest = [value, Platform.select({ ios: 'ios-value', android: 'android-value' })]",
  ].join('\n'))
  await writeFile(dependency, dependencySource('before'))

  const probe = Bun.serve({ port: 0, fetch: () => new Response() })
  const port = probe.port
  await probe.stop()
  if (port === undefined) throw new Error('The port probe has no port.')
  url = `http://localhost:${port}`

  server = Bun.spawn([
    process.execPath, devServerPath, entry,
    '--ios-project', join(app, 'ios/App.xcodeproj'),
    '--ios-scheme', 'App',
    '--react-compiler', 'false',
    '--root', app,
    '--plugins', '[]',
    '--debugger', 'false',
  ], {
    cwd: app,
    env: { ...process.env, NITRO_DEV_SERVER_URL: url },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  })
  await printed(server.stdout, `NitroUI waiting on ${url}`)
}, 30000)

afterAll(async () => {
  server.kill('SIGTERM')
  await server.exited
  await rm(app, { recursive: true, force: true })
})

// Keeps reading so the server never blocks on a full pipe.
function printed(stream: ReadableStream<Uint8Array>, text: string) {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  const decoder = new TextDecoder()
  let output = ''
  void (async () => {
    for await (const chunk of stream) {
      output += decoder.decode(chunk, { stream: true })
      if (output.includes(text)) resolve()
    }
    reject(new Error(`The dev server exited before printing "${text}":\n${output}`))
  })()
  return promise
}

function nextMessage<Type extends ServerMessage['type']>(socket: WebSocket, type: Type) {
  return new Promise<Extract<ServerMessage, { type: Type }>>((resolve) => {
    socket.addEventListener('message', function listener(event) {
      const message: ServerMessage = JSON.parse(String(event.data))
      if (message.type !== type) return
      socket.removeEventListener('message', listener)
      resolve(message as Extract<ServerMessage, { type: Type }>)
    })
  })
}

test('serves the dev client', async () => {
  const response = await fetch(`${url}/client.js`)
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toBe('application/javascript')
  expect(await response.text()).not.toBe('')
})

test('serves each platform its own app bundle', async () => {
  const ios = await fetch(`${url}/app.js?platform=ios`).then(response => response.text())
  expect(ios).toContain('ios-value')
  expect(ios).not.toContain('android-value')

  const android = await fetch(`${url}/app.js?platform=android`).then(response => response.text())
  expect(android).toContain('android-value')
  expect(android).not.toContain('ios-value')
}, 15000)

test('rejects an app bundle request without a platform', async () => {
  const response = await fetch(`${url}/app.js`)
  expect(response.status).toBe(400)
})

test('sends a patch after a file changes, then a syntax error', async () => {
  const socket = new WebSocket(`${url.replace('http:', 'ws:')}/hmr?platform=ios`)
  try {
    await nextMessage(socket, 'Connected')
    socket.send('ready:app')

    const patch = nextMessage(socket, 'Patch')
    await writeFile(dependency, dependencySource('after'))
    expect((await patch).code).toContain('after')

    const failure = nextMessage(socket, 'BuildError')
    await writeFile(dependency, 'export const value = \n')
    expect((await failure).title).toBe('Syntax Error')

    const response = await fetch(`${url}/app.js?platform=ios`)
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ type: 'BuildError', title: 'Syntax Error' })
  } finally {
    socket.close()
  }
}, 15000)
