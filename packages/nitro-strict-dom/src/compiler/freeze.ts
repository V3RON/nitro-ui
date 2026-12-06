import type { CompiledRule } from '../shared/format'

/** `createRule` already freezes; this keeps a rule that came from elsewhere frozen too. */
export function freezeRule<T extends CompiledRule>(rule: T): T {
  return Object.isFrozen(rule) ? rule : Object.freeze(rule)
}
