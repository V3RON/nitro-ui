// What the Release benchmark entry runs. `bun run parity perf --release --counts 250,500,1000,2000 [--suite runtime] [--rounds n --warmup n --settle-ms n]`
// (or `--scenario layout`) overwrites this file for the duration of one build and restores it (the counts are baked into the bundle, like the entry itself). Do not edit by hand.
export type BenchSuite = 'mount' | 'layout' | 'runtime' | 'weakrefs' | 'stages'
export const benchConfig: { suite: BenchSuite; counts: number[]; rounds: number; warmup: number; settleMs: number; mounts: number; settleEvery: number; settleRounds: number; weakVariant: 'simple' | 'harness'; only: string[] } = { suite: 'mount', counts: [1000], rounds: 30, warmup: 3, settleMs: 0, mounts: 0, settleEvery: 0, settleRounds: 0, weakVariant: 'simple', only: [] }
