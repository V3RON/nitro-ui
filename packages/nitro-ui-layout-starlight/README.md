# Starlight layout provider

This provider implements the NitroUI layout interface with Lynx Starlight. Each view owns a Starlight layout object. Native callbacks handle intrinsic measurement and deliver changed frames along dirty paths.

The `lynx` submodule pins the Lynx 4.1.0 revision used in the original experiment. The `files` list in `package.json` selects the engine sources and dependencies used by SwiftPM, CMake, and the published package. `Generated/` contains the CSS enum header produced from that same revision. When updating the pin, regenerate that header using the Lynx CSS generator, check the selected source files and layout SDK version, and rerun geometry comparisons on both platforms. [Lynx CSS generator](https://github.com/lynx-family/lynx/tree/b7eb5a809c0526bcfdca8c629848e01475f70ad9/tools/css_generator)

## Engine patches

Fixes that Lynx does not have yet are patch files in `patches/`, listed in the `files` list so they are published. `nitro-ui prepare` applies them before every native build. In this repository it makes the `lynx` submodule equal to its pinned commit plus the patches: a removed patch leaves nothing behind, and submodule edits that no patch explains are saved to a file in the submodule's git directory and removed. The release applies the patches before packing, and an app applies any that are missing. A patch that is listed but absent, or does not apply, fails the build.

To add a patch, edit the sources in `lynx`, write the diff of your change to `patches/NNNN-name.patch` with `git -C lynx diff` before the next build, and add the file to `files`.

## Behaviour

At this revision Starlight models static containers with relative positioning and cleared offsets, and clipping is a native view property. Yoga also accounts for static containing blocks and scroll overflow during layout. Some intrinsic sizes, baselines, and pixel rounding can therefore differ across providers.

The Nitro bindings are MIT licensed. The package includes the [Lynx license](lynx/LICENSE) and [NOTICE](lynx/NOTICE), [Flutter notices](lynx/base/include/fml/LICENSE), [RapidJSON notices](lynx/third_party/rapidjson/license.txt), [QuickJS attribution](lynx/base/src/string/quickjs_dtoa.c), and [Chromium notice](third-party-notices/Chromium-LICENSE). Include the applicable third-party notices when distributing the compiled app.

[Provider selection and native contract](../nitro-ui-layout/README.md)
