# nitro-strict-dom-harness

Private workspace package. The parity and performance harness of `nitro-strict-dom` (spec 02). It is not published and not imported by product code.

It answers one question with numbers: does a tree of boxes get the same frames on iOS and Android as in Chromium and WebKit, and what does it cost against raw NitroUI?

## Commands

Run from this directory after `source <root>/tools/env.sh` (Bun 1.4.4, Playwright browsers). `bun run parity <command>`.

| Command | Does |
|---|---|
| `all` | The one command. Checks the browser frames, lays the fixtures out on the iOS simulator and the Android emulator (one log per renderer), judges them, prints the per-feature table and writes the report into `runs/latest/`. Exit code 1 on anything `report` fails on, or on browser drift. Writes nothing tracked. |
| `browser [--check]` | Renders every fixture in Chromium and WebKit at 3x and 2.625x and writes `expected/dpr-<dpr>.json` (commit it when a browser, the reset or the renderer changes on purpose). `--check` renders into memory and compares with the committed frames at 0.01 px, and checks the exclusions: this is what CI runs (the files carry `meta.generatedAt`, so a text diff always fails). |
| `device --platform ios\|android [--renderers a,b]` | Runs the three parity test files on a device through `nitro-ui test`, once per renderer (`-t '\[<renderer>\]'`), into `runs/latest/<platform>.<renderer>.log`. Every `PARITY` line gets the device's pixel ratio, read from the OS. |
| `density --platform ...` | Fails when the device's pixel ratio is not the one of the browser frames (Android 420 dpi, iOS 3x). |
| `report [--expect-renderer nitro-view[,html-div]] [--platforms ios,android] [--strict]` | Judges the logs against the browser frames and `expectations.json`. Fails on a regression, a changed known difference, a fixture without usable frames, a missing log for a requested platform, a log of another renderer or of mixed renderers, a pixel ratio that is not the browser frames', an exclusion that is not pinned, and under `--strict` a difference that was fixed. It also fails when `web.json` (from `web`, same `--out`) is missing, was made at another commit or with uncommitted files, or the tree has uncommitted files now; `--no-web` judges the devices alone. Writes `report.md`, `results.json`, `run.json` and `support.generated.json` into `--out`. **Writes nothing tracked.** |
| `support [--raise key]` | After a passing `report` of the code at hand (it reads `run.json` and refuses a failed run, a report made at another commit, and a tree with uncommitted files; neither the two files `support` writes nor edits inside a submodule, such as the applied engine patches, count): merges the generated statuses into `packages/nitro-strict-dom/support.json`, and records in `support.written.json` which statuses the harness wrote. A status written by hand is only ever lowered; `--raise <key>` (per key) lets the measured status replace it. A status the harness wrote is rewritten freely, up or down, so a `partial` from a bad run does not stick. The harness note on an entry is replaced on a rerun. The `web` column is written only from the web run (`web`); after a `report --no-web` it stays as it was. |
| `expectations seed\|update\|pin` | Rewrites `expectations.json` from the logs (`seed`: every difference; `update`: re-record the ones that changed, drop the fixed ones; `pin`: the browsers' exclusions). Reviewed like code. |
| `web` | The web column: every fixture rendered as `html.div` with the compiled rule of its generated style module (`src/browser/web`, built with `dom()` of `nitro-strict-dom/vite`, react-dom, StyleX) in Chromium and WebKit at both pixel ratios, compared with the plain-DOM frames of `browser` at 0.01 px. Writes `runs/latest/web.json`; `report` fails on any fixture that differs and `support` writes the `web` column from it. `all` runs it with the browser check. |
| `precedence` | The precedence fixtures (`src/precedence/cases.ts`): conditions, combined conditions, merging, themes and tag defaults, driven with real hover, focus, press, resize and colour-scheme changes through the web target, in both browsers. Each case lists what a device run of it needs (`needs`). |
| `acceptance` | Spec 02 acceptance 2: runs the fixtures with a deliberately wrong default (`flexDirection` flipped) and requires the report to fail. |
| `perf` | The paired mount comparison on a device. Debug by default; `--release` builds and runs a Release app; `--counts 250,500,1000,2000` runs the scaling check; `--scenario layout` runs the layout timing instead (about 5,000 auto-size containers, `NLSetWebSizing` off against on: mount, re-solve after one leaf changed, re-solve after every leaf changed). |
| `styles` | Writes one `css.create` module per fixture into `generated/styles/` (and `table.ts`, a static table of them). The web column renders them; milestone 04 compiles them for the device. |

Typical device options: `--ios-device <simulator UDID>` (or `NSD_IOS_DEVICE`), `--android-device emulator-5554`, `--skip-build` to reuse the installed app, `--platforms web,ios,android`, `--renderers nitro-view,html-div`, `--out <dir>`. `--android-lock <dir>` and `--release-lock <dir>` take a `mkdir` lock before the Android leg or a Release build and release it afterwards, also on failure.

Unit tests: `bun run test`. Typecheck: `bun run typecheck`.

## Layout

```
src/fixture.ts          fixture types, WebStyle, tolerances, device pixel ratios
src/builders.ts         n(), box(), fixture(): the builder rejects a duplicate node id
src/fixtures/           fixtures in four sets (core, followup, finding20: 481 from spike 01; engine: milestone 07a)
src/features.ts         support.json keys of a fixture; which features a finding blames
src/compare.ts          comparator: finite-number check, browser envelope, boundary rule, browser disagreement
src/expectations.ts     known differences (per node and amount), verdicts, pinned exclusions
src/support.ts          support.json generation and merge (harness-written statuses tracked apart from hand-recorded ones)
src/browser/            the Vite pages: plain DOM and the reset of spec 06; web/ (the web target), precedence/
src/device/             DeviceRenderer interface, renderer names, the View renderer, the runner
src/host/               CLI, browser runner, device runner, report
src/timing/, src/perf/  paired timing kit and the mount scenario
expected/               committed browser frames per device pixel ratio
expectations.json       committed: known differences per renderer (finding, nodes, amounts) and pinned exclusions
support.written.json    committed by `support`: which statuses of support.json the harness wrote
generated/              git-ignored, `styles` output
```

The device tests are `apps/example/__tests__/dom.parity.*.harness.tsx` (one file per fixture set, because the runtime is reloaded between files) and `dom.perf.mount.harness.tsx`.

## Writing a fixture

A fixture is data: a tree of nodes with styles in the web shape a person writes for `html.*`.

```ts
// src/fixtures/layout/wrap.ts
import { box, fixture, n } from './helpers'

export default [
  fixture('wrap', 'two-lines', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: 200 }, [
    box('a', 90, 40), box('b', 90, 40), box('c', 90, 40),
  ])),
]
```

Add the file to the set's `index.ts`, run `bun run parity browser` for the browser frames, run the device legs, and `bun run parity report`. Every node id is measured; ids must be unique inside a fixture. A new fixture that differs from the browser fails the report as a regression until its difference is recorded with `bun run parity expectations update` (give it a finding number in `src/host/findings.ts` if it has one; the record lists the nodes that differ and by how much).

`features` defaults to the keys the styles use, in the naming of `support.json`: `property:flexWrap` for every property, `value:unit/px`, `value:unit/%` and `value:keyword/auto` for numeric lengths, percent lengths and auto margins. A known difference is blamed on the features its finding names (`blamedFeatures` in `src/features.ts`), not on every property the fixture sets. Name `features` explicitly when the default would blame the wrong thing.

## What a result means

Per fixture, platform and renderer, against Chromium and WebKit at the platform's device pixel ratio (iOS simulator 3x, Pixel 8 emulator 2.625x). **Each number of a frame must lie within the tolerance of the interval between the Chromium and the WebKit number** (the browser envelope: where the browsers differ by 0.3 px, a device that sits on either side within the tolerance matches; it is not "within tolerance of both").

| Verdict | Meaning | Fails the run |
|---|---|---|
| pass | Expected to match, matches | no |
| known | Expected to differ: it differs in the recorded nodes by the recorded amounts (each number within max(1 px, 10%) of what `expectations.json` has) | no |
| REGRESSION | Expected to match and differs; or expected to differ and another node differs, or a recorded node moved or grew by more than the allowance | yes |
| fixed | Expected to differ, now matches or is closer by more than the allowance. Update the expectations | with `--strict` (CI) |
| excluded | Chromium and WebKit disagree by more than 0.5 px, so it is not a valid parity test. Must be pinned in `expectations.json`, at most 2% of the fixtures | no, unless unpinned or over the cap |
| missing | No usable frames: missing, or a number that is missing or not finite (`NaN`, `{}`, `null`, an infinity) | yes |

Tolerance is 0.5 px on Android and 1.0 px on iOS for `nitro-view` (frames snap to whole points, finding 21 of spec 07). A renderer that passes the real display scale (`nitro-view-scaled`, `scaledRenderers` in `src/device/names.ts`) is judged at 0.5 px on iOS too. The limit is inclusive; a result within 0.001 px of it is flagged as a boundary result in the report. A fixture can set its own `tolerance` and `viewport`: one whose tolerance is below the pixel grid needs numbers on the grid (multiples of 8 px are whole device pixels at 2.625x too).

## The device renderers

A renderer implements `DeviceRenderer` (`src/device/renderer.ts`): one method, `box({ id, style, color, nodeRef, rule, children })`. Every renderer is registered by name in `src/device/renderers/index.tsx`; the parity test files register one `describe` block per renderer, tagged `[<name>]`, and the host picks which run (`device --renderers`) without a rebuild. `View` (`nitro-view`) is the baseline; `nitro-view-web` is `View` with `NLSetWebSizing` on every node (what spec 07 finding 20 changes for `html.*`) and `nitro-view-scaled` is `View` with `NLSetScale(node, Application.displayScale)` on every node (finding 21), both built by `makeViewRenderer` (`src/device/renderers/view.tsx`), which also draws text leaves with `Text` in the Ahem font; `html-div` is the native runtime's `html.div`. It calls both functions for every element, so it is judged against `nitro-view-dom` (`View` with both), at 0.5 px on iOS too; each renderer has its own table in `expectations.json`. `src/device/names.ts` holds the names and the default (`src/device/current.ts` exports the default as `deviceRenderer`); `report --expect-renderer` defaults to it and fails on a log from any other.

`nodeRef` must receive something whose `getFrameInWindow()` returns a plain `{ x, y, width, height }` object of numbers (`frameSourceOf(read)` adapts a `getBoundingClientRect()`).

## Performance

`src/timing` is the paired timing kit: alternating pair, A/A control before and after, a header that names the build, raw samples in the log (and in `perf-<platform>.jsonl` next to the host load). `src/perf/mount.tsx` is the mount scenario: styled leaves with a renderer on each side. Today both sides are `View` (an A/A pair). Every result carries a warning when half or more of the samples sit within 1 ms of a 60 Hz frame multiple: that is a window bound to the display, not to the work. Add a pair by adding a `Pair` in `src/perf/suite.tsx`.

- JavaScript-only cost belongs in a JS case (`scripts/performance/js/cases/`), as in the repository's `AGENTS.md`. The kit does not replace those.
- A native runtime feature needs a paired Android Release scenario in `scripts/performance/scenarios/`. The suite stages one scenario file into the baseline and the candidate checkout, so it cannot import this package or `html.*`. `scenarios/domMount.tsx` shows the self-contained shape.
- Numbers from a simulator or emulator are indicative. Record the host load (`uptime`) and take timings when the one-minute load is below about 8 where you can.
