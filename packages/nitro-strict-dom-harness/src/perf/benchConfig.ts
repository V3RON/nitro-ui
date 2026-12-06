// What the Release benchmark entry runs. `bun run parity perf --release --counts 250,500,1000,2000 [--suite runtime]` (or `--scenario layout`) overwrites this
// file for the duration of one build and restores it (the counts are baked into the bundle, like the entry itself). Do not edit by hand.
export const benchConfig: { suite: 'mount' | 'layout' | 'runtime'; counts: number[]; rounds: number; warmup: number } = { suite: 'mount', counts: [1000], rounds: 30, warmup: 3 }
