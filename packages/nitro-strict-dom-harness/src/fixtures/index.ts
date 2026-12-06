import type { Fixture } from '../fixture'
import core from './layout'
import engine from './layout/engine'
import finding20 from './layout/finding20'
import followup from './layout/followup'

/**
 * The fixture sets. A set is the unit of one device test file (one runtime per file, reloaded between files), so the sets are
 * kept few. `core` is spike 01 round one (208), `followup` the review follow-up (226, groups `v2-*`), `finding20` the 47
 * fixtures written for finding 20 (groups `f20-*`), `engine` the fixtures of milestone 07a for the engine patches (groups `v3-*`). Sets are also the unit of the `--set` option of the host commands.
 */
export const fixtureSets = { core: core, followup: followup, finding20: finding20, engine: engine } as const satisfies Record<string, Fixture[]>
export type FixtureSetName = keyof typeof fixtureSets
export const fixtureSetNames = Object.keys(fixtureSets) as FixtureSetName[]

export const allFixtures: Fixture[] = fixtureSetNames.flatMap((name) => fixtureSets[name])

const names = new Set<string>()
for (const fixture of allFixtures) {
  if (names.has(fixture.name)) throw new Error(`Duplicate fixture name ${fixture.name}`)
  names.add(fixture.name)
}

export function setOf(fixture: Fixture): FixtureSetName {
  for (const name of fixtureSetNames) if (fixtureSets[name].includes(fixture)) return name
  throw new Error(`Fixture ${fixture.name} is in no set`)
}
