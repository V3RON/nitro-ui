import { Android, iOS, type CustomType, type HybridObject } from 'nitro-core'

export * from '#nitro/DebugSession'

type SessionRuntime = CustomType<object, 'SessionRuntime', { include: 'SessionRuntime.hpp' }>

@Android({ language: 'c++', implementation: { className: 'HybridDebugSession', include: '"HybridDebugSession.hpp"' } })
@iOS({ language: 'c++', implementation: { className: 'HybridDebugSession', include: '"HybridDebugSession.hpp"' } })
export declare class DebugSession extends HybridObject {
  public constructor(runtime: SessionRuntime)
  readonly generation: number
  registerDomain(name: string, handler: (method: string, params: string) => string): void
  registerLog(): void
  emit(domain: string, event: string, json: string): void
  sendBlob(data: ArrayBuffer): number
  setEnabledListener(domain: string, listener: (enabled: boolean) => void): void
}
