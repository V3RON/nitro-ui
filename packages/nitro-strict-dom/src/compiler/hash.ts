/** FNV-1a, 32 bits, as an unsigned number. The ids of rules, variables, themes, keyframes and queries are hashes of stable text. */
export function hash32(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}
