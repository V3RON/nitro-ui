import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { writeChanged } from './files'
import { debuggerRegistrar, readDebuggerIntegrations } from './modulePackage'
import type { NativeModule } from './nativeModules'

const swiftRegistrar = 'nitro_ui_register_swift_debugger_integrations'
const debuggerDefine = '.define("NITRO_UI_DEV_TOOLS", .when(configuration: .debug))'

export async function writeAppPackage(root: string, modules: NativeModule[]): Promise<void> {
  const packages = [
    { wrapper: 'layout-provider', product: 'NitroLayoutProvider' },
    { wrapper: 'nitro-ui-runtime', product: 'NitroUIRuntime' },
    { wrapper: 'nitro-ui-renderer', product: 'NitroUIRenderer' },
    { wrapper: 'nitro-networking', product: 'NitroUINetworking' },
    { wrapper: 'nitro-ui-dev', product: 'NitroUIDev' },
  ]
  for (const module of modules) packages.push({ wrapper: module.wrapper, product: module.name })
  const dependencies = packages.map((item) => `    .package(path: "../native/${item.wrapper}")`)
  const products = packages.map((item) => `        .product(name: "${item.product}", package: "${item.wrapper}")`)
  const integrations = await readDebuggerIntegrations(modules)
  const functions = integrations.flatMap(({ cpp }) => cpp === undefined ? [] : [cpp])
  const swiftIntegrations = integrations.flatMap(({ module, swift }) => swift === undefined ? [] : [{ module: module, type: swift }])
  let debuggerTarget = ''
  if (swiftIntegrations.length > 0) {
    functions.push(swiftRegistrar)
    dependencies.push('    .package(path: "../native/nitro-ui-core")')
    products.push('        .target(name: "NitroUIAppDebugger")')
    const integrationProducts = swiftIntegrations.map(({ module }) => `        .product(name: "${module.name}", package: "${module.wrapper}")`)
    integrationProducts.unshift('        .product(name: "NitroUIDebug", package: "nitro-ui-core")')
    debuggerTarget = `,
    .target(
      name: "NitroUIAppDebugger",
      dependencies: [
${integrationProducts.join(',\n')}
      ],
      path: "Debugger",
      swiftSettings: [
        ${debuggerDefine},
        .interoperabilityMode(.Cxx),
        .unsafeFlags(["-Xfrontend", "-clang-header-expose-decls=has-expose-attr-or-stdlib"]),
      ]
    )`
  }
  const cxxSettings = functions.length > 0 ? `,\n      cxxSettings: [${debuggerDefine}]` : ''
  const manifest = `
// swift-tools-version: 6.4
import PackageDescription

let package = Package(
  name: "NitroUIApp",
  platforms: [.iOS(.v16)],
  products: [.library(name: "NitroUIApp", targets: ["NitroUIApp"])],
  dependencies: [
${dependencies.join(',\n')}
  ],
  targets: [
    .target(
      name: "NitroUIApp",
      dependencies: [
${products.join(',\n')}
      ],
      path: "Sources",
      publicHeadersPath: "include"${cxxSettings}
    )${debuggerTarget}
  ],
  cxxLanguageStandard: .cxx20
)
`.trim()
  const includes = modules.map((module) => `#include <${module.name}/${module.name}Autolinking.hpp>`)
  const registrations = modules.map((module) => `    margelo::nitro::${module.namespace}::registerHybridClasses();`)
  let source = `
#include "NitroUIApp.h"
#include <mutex>
${includes.join('\n')}

void nitroUIRegisterAppModules(void) {
  static std::once_flag once;
  std::call_once(once, [] {
${registrations.join('\n')}
  });
}
`.trim()
  if (functions.length > 0) source += `\n\n${debuggerRegistrar(functions)}`
  const header = `
#pragma once
#ifdef __cplusplus
extern "C" {
#endif
void nitroUIRegisterAppModules(void);
#ifdef __cplusplus
}
#endif
`.trim()
  const directory = join(root, '.nitro/app')
  const manifestPath = join(directory, 'Package.swift')
  const sourcePath = join(directory, 'Sources/NitroUIApp.cpp')
  const headerPath = join(directory, 'Sources/include/NitroUIApp.h')
  await writeChanged(manifestPath, `${manifest}\n`)
  await writeChanged(sourcePath, `${source}\n`)
  await writeChanged(headerPath, `${header}\n`)
  const debuggerDirectory = join(directory, 'Debugger')
  if (swiftIntegrations.length === 0) {
    await rm(debuggerDirectory, { recursive: true, force: true })
    return
  }
  const imports = ['NitroUIDebug', ...swiftIntegrations.map(({ module }) => module.name)].toSorted()
  const types = swiftIntegrations.map(({ type }) => `    ${type}.self,`)
  const swift = `
#if NITRO_UI_DEV_TOOLS
${imports.map((name) => `internal import ${name}`).join('\n')}

@_cdecl("${swiftRegistrar}")
public func nitroUIRegisterSwiftDebuggerIntegrations() {
  let integrations: [any NitroDebugIntegration.Type] = [
${types.join('\n')}
  ]
  for integration in integrations {
    integration.register()
  }
}
#endif
`.trim()
  const swiftPath = join(debuggerDirectory, 'NitroUIAppDebugger.swift')
  await writeChanged(swiftPath, `${swift}\n`)
}
