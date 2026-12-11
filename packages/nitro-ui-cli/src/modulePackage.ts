import { join } from 'node:path'
import { z } from 'zod'
import type { NativeModule } from './nativeModules'
import { readPackageManifest } from './packageDirectory'

const qualifiedName = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/
const kotlinObjectName = z.string().regex(qualifiedName, 'Use the fully qualified name of a Kotlin object.')
const modulePackageSchema = z.object({
  nitroUI: z.object({
    android: z.object({ activityInitializer: kotlinObjectName.optional() }).optional(),
    debugger: z.object({
      cpp: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Use the name of an extern "C" function.').optional(),
      swift: z.string().regex(qualifiedName, 'Use the name of a Swift type, starting with its module name.').optional(),
      kotlin: kotlinObjectName.optional(),
    }).optional(),
  }).optional(),
})

export async function readModulePackage(module: NativeModule) {
  const path = join(module.directory, 'package.json')
  const contents = await readPackageManifest(path)
  return modulePackageSchema.parse(contents).nitroUI
}

export async function readDebuggerIntegrations(modules: NativeModule[]) {
  const sorted = modules.toSorted((first, second) => first.name < second.name ? -1 : 1)
  const integrations: { module: NativeModule; cpp: string | undefined; swift: string | undefined; kotlin: string | undefined }[] = []
  for (const module of sorted) {
    const settings = await readModulePackage(module)
    const entryPoints = settings?.debugger
    if (entryPoints === undefined) continue
    integrations.push({ module: module, cpp: entryPoints.cpp, swift: entryPoints.swift, kotlin: entryPoints.kotlin })
  }
  return integrations
}

export function debuggerRegistrar(functions: string[]): string {
  const declarations = functions.map((name) => `extern "C" void ${name}(void);`)
  const calls = functions.map((name) => `  ${name}();`)
  return `
#if NITRO_UI_DEV_TOOLS
${declarations.join('\n')}

extern "C" __attribute__((used, visibility("default"))) void nitro_ui_register_debugger_integrations(void) {
${calls.join('\n')}
}
#endif
`.trim()
}

export async function warnAboutMissingDevTools(modules: NativeModule[]): Promise<void> {
  const integrations = await readDebuggerIntegrations(modules)
  for (const { module } of integrations) {
    const path = join(module.directory, 'Package.swift')
    const manifest = Bun.file(path)
    if (await manifest.exists() === false) continue
    const contents = await manifest.text()
    if (contents.includes('NITRO_UI_DEV_TOOLS')) continue
    console.warn(`Warning: ${module.name} declares nitroUI.debugger, but ${path} doesn't define NITRO_UI_DEV_TOOLS, so iOS builds skip its debugger code. Add .define("NITRO_UI_DEV_TOOLS", .when(configuration: .debug)) to the cSettings, cxxSettings and swiftSettings of its targets.`)
  }
}
