import type { Logger } from './link/ports/logging/index.js'

// Writes to the terminal of the dev server or of a tool.
export const logger: Logger = {
  debug() {},
  info(message) {
    console.log(`Debugger: ${message}`)
  },
  warn(message) {
    console.warn(`Debugger: ${message}`)
  },
  error(message) {
    console.error(`Debugger: ${message}`)
  },
  child: () => logger,
}
