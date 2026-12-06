import { walk, type Fixture, type FixtureNode, type WebStyle } from './fixture'

/** A node. `n('a', { width: 10 }, [child])`. */
export function n(id: string, style?: WebStyle, children?: FixtureNode[]): FixtureNode {
  const node: FixtureNode = { id: id }
  if (style !== undefined) node.style = style
  if (children !== undefined) node.children = children
  return node
}

/** A text leaf, drawn in Ahem at 10 px with a 12 px line height: a character is 10 px wide, a line 12 px high. */
export function txt(id: string, text: string, style?: WebStyle): FixtureNode {
  const node: FixtureNode = { id: id, text: text }
  if (style !== undefined) node.style = style
  return node
}

/** Fixed-size leaf. */
export function box(id: string, width: number | `${number}%`, height: number | `${number}%`, extra?: WebStyle): FixtureNode {
  return n(id, { width: width, height: height, ...extra })
}

/**
 * Builds a fixture named `<group>/<name>`. Throws on a duplicate node id: ids key the frame registry on device, and a reused
 * id silently dropped a frame in spike 01.
 */
export function fixture(group: string, name: string, root: FixtureNode, extra?: Partial<Omit<Fixture, 'name' | 'group' | 'root'>>): Fixture {
  const seen = new Set<string>()
  walk(root, (node) => {
    if (seen.has(node.id)) throw new Error(`Duplicate node id "${node.id}" in fixture ${group}/${name}`)
    seen.add(node.id)
  })
  return { name: `${group}/${name}`, group: group, root: root, ...extra }
}

export const justifyValues = ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly'] as const
export const alignValues = ['flex-start', 'flex-end', 'center', 'stretch'] as const
