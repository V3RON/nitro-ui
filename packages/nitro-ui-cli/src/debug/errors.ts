/** The exit codes of `nitro-ui debug`, which scripts rely on. */
export const EXIT = {
  ok: 0,
  failed: 1,
  device: 2,
  unreachable: 3,
  protocol: 4,
  timeout: 5,
} as const

export type ExitCode = (typeof EXIT)[keyof typeof EXIT]

/** A failure that ends the command with its message on stderr and this exit code. */
export class CliError extends Error {
  constructor(
    readonly exitCode: ExitCode,
    message: string,
  ) {
    super(message)
  }
}

export function usageError(message: string, command?: string): CliError {
  const help = command === undefined ? 'nitro-ui debug --help' : `nitro-ui debug ${command} --help`
  return new CliError(EXIT.failed, `${message}\nSee \`${help}\`.`)
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
