# nitro-strict-dom-harness

Private workspace package. The parity and performance harness of `nitro-strict-dom` (spec 02). It is not published and not imported by product code.

It answers one question with numbers: does a tree of boxes get the same frames on iOS and Android as in Chromium and WebKit, and what does it cost against raw NitroUI?

## Commands

Run from this directory after `source <root>/tools/env.sh` (Bun 1.4.4, Playwright browsers). `bun run parity <command>`.

| Command | Does |
|---|---|
| `all` | The one command. Verifies the browser frames, lays the fixtures out on the iOS simulator and the Android emulator, judges the frames, prints the per-feature table, writes `runs/latest/report.md` and `generated/support.generated.json`. Exit code 1 on a regression, a missing fixture or browser drift. |
| `browser` | Renders every fixture in Chromium and WebKit at 3x and 2.625x and writes `expected/dpr-<dpr>.json`. Commit the result when a browser, the reset or the renderer changes on purpose. |
| `device --platform ios\|android` | Runs the three parity test files on a device through `nitro-ui test` and writes the log to `runs/latest/<platform>.log`. |
| `report` | Judges the logs against the browser frames and `expectations.json`, prints the report, writes the generated support table and merges it into `packages/nitro-strict-dom/support.json` when that file exists. `--values` also lists value keys. `--update-expectations` accepts new differences and drops fixed ones. |
| `support` | Only the merge step. By default the worse of the recorded and the measured status wins per platform, so a caveat recorded by hand is not erased by fixtures that do not cover it; `--raise` lets a measured `supported` replace a recorded `partial` after a deliberate fix. |
| `expectations` | Seeds `expectations.json` from the logs. Use once, or after a deliberate reset. |
| `acceptance` | Spec 02 acceptance 2: runs the fixtures with a deliberately wrong default (`flexDirection` flipped) and requires the report to fail. |
| `perf` | The paired mount comparison on a device. Debug by default, `--release` builds and runs a Release app. |

Typical device options: `--ios-device <simulator UDID>` (or `NSD_IOS_DEVICE`), `--android-device emulator-5554`, `--skip-build` to reuse the installed app, `--platforms web,ios,android`, `--out <dir>`. `--android-lock <dir>` and `--release-lock <dir>` take a `mkdir` lock before the Android leg or a Release build and release it afterwards, also on failure.

Unit tests: `bun run test`. Typecheck: `bun run typecheck`.

## Layout

```
src/fixture.ts          fixture types, WebStyle, tolerances, device pixel ratios
src/builders.ts         n(), box(), fixture(): the builder rejects a duplicate node id
src/fixtures/           481 fixtures in three sets (core, followup, finding20)
src/features.ts         support.json keys of a fixture; which features a finding blames
src/compare.ts          comparator, boundary rule, browser disagreement
src/expectations.ts     known differences, verdicts
src/support.ts          support.json generation and merge
src/browser/            the Vite page: plain DOM elements and the reset of spec 06
src/device/             DeviceRenderer interface, the View renderer, the runner
src/host/               CLI, browser runner, device runner, report
src/timing/, src/perf/  paired timing kit and the mount scenario
expected/               committed browser frames per device pixel ratio
expectations.json       committed known differences (finding number per fixture)
generated/              support.generated.json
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

Add the file to the set's `index.ts`, run `bun run parity browser` for the browser frames, run the device legs, and `bun run parity report`. Every node id is measured; ids must be unique inside a fixture. A new fixture that differs from the browser fails the report as a regression until its difference is recorded in `expectations.json` (`report --update-expectations`, and give it a finding number in `src/host/findings.ts` if it has one).

`features` defaults to the keys the styles use, in the naming of `support.json`: `property:flexWrap` for every property, `value:unit/px`, `value:unit/%` and `value:keyword/auto` for numeric lengths, percent lengths and auto margins. A known difference is blamed on the features its finding names (`blamedFeatures` in `src/features.ts`), not on every property the fixture sets. Name `features` explicitly when the default would blame the wrong thing.

## What a result means

Per fixture and platform, against Chromium and WebKit at the platform's device pixel ratio (iOS simulator 3x, Pixel 8 emulator 2.625x):

| Verdict | Meaning | Fails the run |
|---|---|---|
| pass | Expected to match, matches | no |
| known | Expected to differ (a finding of spec 07), differs | no |
| REGRESSION | Expected to match, differs | yes |
| fixed | Expected to differ, now matches. Update the expectations | no |
| excluded | Chromium and WebKit disagree by more than 0.5 px, so it is not a valid parity test. Left out of every count and listed | no |
| missing | No frames came back | yes |

Tolerance is 0.5 px on Android and 1.0 px on iOS (frames snap to whole points until finding 21 of spec 07 is fixed). The limit is inclusive; a result within 0.001 px of it is flagged as a boundary result in the report.

## The device renderer

The renderer is behind `DeviceRenderer` (`src/device/renderer.ts`): one method, `box({ id, style, color, nodeRef, children })`. `src/device/current.ts` is the single line that chooses it. Today it is `viewRenderer`, NitroUI `View` with `layout` and `style`. Milestone 04 adds a renderer that returns `html.div` and changes that line.

## Performance

`src/timing` is the paired timing kit: alternating pair, A/A control before and after, a header that names the build, raw samples in the log (and in `perf-<platform>.jsonl` next to the host load). `src/perf/mount.tsx` is the mount scenario: 1,000 styled leaves with a renderer on each side. Today both sides are `View` (an A/A pair). Add a pair by adding a `Pair` in `src/perf/suite.tsx`.

- JavaScript-only cost belongs in a JS case (`scripts/performance/js/cases/`), as in the repository's `AGENTS.md`. The kit does not replace those.
- A native runtime feature needs a paired Android Release scenario in `scripts/performance/scenarios/`. The suite stages one scenario file into the baseline and the candidate checkout, so it cannot import this package or `html.*`. `scenarios/domMount.tsx` shows the self-contained shape.
- Numbers from a simulator or emulator are indicative. Record the host load (`uptime`) and take timings when the one-minute load is below about 8 where you can.
