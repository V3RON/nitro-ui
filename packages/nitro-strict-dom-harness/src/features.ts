import { walk, type Fixture, type WebStyle } from './fixture'

/**
 * Feature keys are the keys of `support.json`: `<kind>:<name>`. The layout fixtures use two kinds:
 * - `property:<cssProperty>`, for every style property a fixture sets.
 * - `value:<cssProperty>:<value>` for a keyword value (`value:justifyContent:space-between`), `value:<cssProperty>:percent`
 *   for a percent length and `value:margin:auto` for an auto margin on any side. The same name pattern milestone 01 should
 *   use for values (proposed in the report of milestone 02).
 */
export type FeatureKey = `property:${string}` | `value:${string}`

const keywordProperties = new Set(['position', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignSelf', 'overflow'])
const marginKeys = /^margin(Inline|Block|Top|Bottom|Left|Right)?$/

function valueKey(property: string, value: unknown): FeatureKey | undefined {
  if (typeof value === 'string') {
    if (value === 'auto' && marginKeys.test(property)) return 'value:margin:auto'
    if (value.endsWith('%')) return `value:${property}:percent`
    if (keywordProperties.has(property)) return `value:${property}:${value}`
  }
  return undefined
}

/** Every `property:` and `value:` key the styles of a fixture use. The wrapper is not part of the fixture and contributes nothing. */
export function usedFeatures(fixture: Fixture): FeatureKey[] {
  const keys = new Set<FeatureKey>()
  walk(fixture.root, (node) => {
    for (const [property, value] of Object.entries((node.style ?? {}) as WebStyle)) {
      keys.add(`property:${property}`)
      const key = valueKey(property, value)
      if (key !== undefined) keys.add(key)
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
 * set (a finding 20 fixture sets `height`, `flexDirection` and more, and none of those is the cause). For a finding with no
 * entry here, and for a difference nobody explained, every used feature is blamed: conservative, and visible in the table.
 */
export function blamedFeatures(finding: number | null, fixture: Fixture): FeatureKey[] {
  if (fixture.webResetWithoutMinSize === true) return []
  const used = usedFeatures(fixture)
  const pick = (test: (key: FeatureKey) => boolean) => {
    const picked = used.filter(test)
    return picked.length > 0 ? picked : used
  }
  switch (finding) {
    case 3:
      return pick((key) => /^value:justifyContent:space-/.test(key))
    case 4:
      return ['property:flexShrink']
    case 11:
      return pick((key) => /^value:[^:]+:percent$/.test(key))
    case 14:
      return ['property:aspectRatio']
    case 17:
      return pick((key) => /^property:(min|max)(Width|Height)$/.test(key))
    case 18:
      return ['value:margin:auto', 'value:position:absolute']
    case 19:
      return ['value:position:absolute']
    case 20:
      return ['value:width:auto', 'value:height:auto']
    default:
      return used
  }
}


