import { walk, type Fixture, type WebStyle } from './fixture'

/**
 * Feature keys are the keys of `support.json`, in the naming milestone 01 settled on (`<kind>:<name>`):
 * - `property:<cssProperty>` for every style property a fixture sets;
 * - `value:unit/px` and `value:unit/%` for numeric and percent lengths, and `value:keyword/auto` for an auto margin.
 * The other keyword values of a property (`justify-content: space-between`) have no key of their own: they are part of the
 * property, and what a fixture shows about one of them goes into the notes of the property.
 */
export type FeatureKey = `property:${string}` | `value:${string}`

const marginKeys = /^margin(Inline|Block|Top|Bottom|Left|Right)?$/
const unitless = new Set(['flexGrow', 'flexShrink', 'aspectRatio', 'borderWidth'])

function valueKeys(property: string, value: unknown): FeatureKey[] {
  if (typeof value === 'number') return unitless.has(property) ? [] : ['value:unit/px']
  if (typeof value === 'string') {
    if (value === 'auto' && marginKeys.test(property)) return ['value:keyword/auto']
    if (value.endsWith('%')) return ['value:unit/%']
  }
  return []
}

/** Style properties of a fixture that carry a percent length. */
export function percentProperties(fixture: Fixture): string[] {
  const found = new Set<string>()
  walk(fixture.root, (node) => {
    for (const [property, value] of Object.entries((node.style ?? {}) as WebStyle)) if (typeof value === 'string' && value.endsWith('%')) found.add(property)
  })
  return [...found]
}

/** Every `property:` and `value:` key the styles of a fixture use. The wrapper is not part of the fixture and contributes nothing. */
export function usedFeatures(fixture: Fixture): FeatureKey[] {
  const keys = new Set<FeatureKey>()
  walk(fixture.root, (node) => {
    for (const [property, value] of Object.entries((node.style ?? {}) as WebStyle)) {
      keys.add(`property:${property}`)
      for (const key of valueKeys(property, value)) keys.add(key)
    }
  })
  return [...keys].sort()
}

/** The features a fixture speaks for when it matches: the ones it names, or every one it uses. */
export function featuresOf(fixture: Fixture): FeatureKey[] {
  // A web-only control (the reset without min-width: 0) is not a parity test of anything: it exists to show what the reset buys.
  if (fixture.webResetWithoutMinSize === true) return []
  return (fixture.features as FeatureKey[] | undefined) ?? usedFeatures(fixture)
}

/**
 * The features a known difference is blamed on, so that one differing fixture does not taint every property it happens to
 * set (a finding 20 fixture sets `flexDirection` and more, and none of those is the cause). The same findings are named by
 * hand in milestone 01's `support.json`; the properties here are the ones its notes name. For a finding with no entry here,
 * and for a difference nobody explained, every used feature is blamed: conservative, and visible in the table.
 */
export function blamedFeatures(finding: number | null, fixture: Fixture): FeatureKey[] {
  if (fixture.webResetWithoutMinSize === true) return []
  const used = usedFeatures(fixture)
  const only = (test: (key: FeatureKey) => boolean) => {
    const picked = used.filter(test)
    return picked.length > 0 ? picked : used
  }
  switch (finding) {
    case 3:
      return ['property:justifyContent']
    case 4:
      return ['property:flexShrink']
    case 11:
      return [...percentProperties(fixture).map((property) => `property:${property}` as const), 'value:unit/%']
    case 14:
      return ['property:aspectRatio']
    case 17:
      return only((key) => /^property:(min|max)(Width|Height)$/.test(key))
    case 18:
      return [...used.filter((key) => marginKeys.test(key.slice('property:'.length)) && key.startsWith('property:')), 'property:position', 'value:keyword/auto']
    case 19:
      return ['property:position']
    case 20:
      return ['property:width', 'property:height']
    default:
      return used
  }
}
