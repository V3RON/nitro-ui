// swift-tools-version: 6.4
import Foundation
import PackageDescription

let manifest = URL(fileURLWithPath: #filePath)
let directory = manifest.deletingLastPathComponent()
struct SourceManifest: Decodable {
  let files: [String]
}
let list = directory.appendingPathComponent("package.json")
let data = try Data(contentsOf: list)
let sourceManifest = try JSONDecoder().decode(SourceManifest.self, from: data)
let upstream = sourceManifest.files.filter { path in
  path.hasPrefix("lynx/") && (path.hasSuffix(".cc") || path.hasSuffix(".c") || path.hasSuffix(".cpp"))
}

let package = Package(
  name: "NitroLayoutStarlight",
  platforms: [.iOS(.v16), .macOS(.v13)],
  products: [.library(name: "NitroLayoutProvider", targets: ["NitroLayoutStarlight"])],
  dependencies: [.package(path: "../nitro-ui-layout")],
  targets: [
    .target(
      name: "NitroLayoutStarlight",
      dependencies: [.product(name: "NitroLayout", package: "nitro-ui-layout")],
      path: ".",
      exclude: excludes(in: ".", keeping: sourceManifest.files.filter { !$0.hasPrefix("patches/") }),
      sources: ["Sources"] + upstream,
      publicHeadersPath: "include",
      cSettings: [
        .unsafeFlags(["-O2"], .when(configuration: .debug)),
        .define("NDEBUG", .when(configuration: .release)),
        .headerSearchPath("Generated"),
        .headerSearchPath("lynx"),
      ])
  ],
  cLanguageStandard: .gnu11,
  cxxLanguageStandard: .cxx20
)

func excludes(in path: String, keeping sources: [String]) -> [String] {
  var parents: Set<String> = [""]
  for source in sources {
    var components = source.split(separator: "/").dropLast()
    while !components.isEmpty {
      parents.insert(components.joined(separator: "/"))
      components = components.dropLast()
    }
  }
  let root = URL(fileURLWithPath: Context.packageDirectory).appendingPathComponent(path)
  return parents.sorted().flatMap { parent in
    let entries =
      (try? FileManager.default.contentsOfDirectory(
        atPath: root.appendingPathComponent(parent).path)) ?? []
    return entries.sorted().compactMap { entry in
      let entryPath = parent.isEmpty ? entry : "\(parent)/\(entry)"
      return entry.hasPrefix(".") || sources.contains(entryPath) || parents.contains(entryPath)
        ? nil : entryPath
    }
  }
}
