import { addConsoleListener } from 'nitro-ui-runtime/internal'
import type { DebugSession } from '../Sources/NitroUIDebugger/bindings/DebugSession.nitro'

export function installLog() {
  const name = 'dev.debugger.DebugSession'
  const proxy = globalThis.NitroModulesProxy
  if (!proxy?.hasHybridClass(name)) return
  const Session = proxy.getHybridClass<typeof DebugSession>(name)
  const session = new Session(globalThis)
  session.registerLog()

  let removeListener: (() => void) | undefined
  session.setEnabledListener('Log', (enabled) => {
    removeListener?.()
    removeListener = undefined
    if (enabled) {
      removeListener = addConsoleListener((level, message) => {
        session.emit('Log', 'entry', JSON.stringify({
          level: level,
          message: message,
          timestamp: Date.now(),
        }))
      })
    }
  })
}
