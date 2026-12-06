import type { Rect } from '../fixture'

/**
 * Copies the four numbers of a frame into a plain object. A source that returns a getter-backed object, a hybrid object or a
 * `DOMRect` is flattened here, and a value that is not a number becomes `NaN` (which the host rejects: `JSON.stringify` writes it
 * as `null`, and the comparator treats a missing or non-finite number as a failure, never as a match).
 */
export function plainFrame(frame: unknown): Rect {
  const record = (typeof frame === 'object' && frame !== null ? frame : {}) as Record<string, unknown>
  const read = (key: string): number => (typeof record[key] === 'number' ? (record[key] as number) : NaN)
  return { x: read('x'), y: read('y'), width: read('width'), height: read('height') }
}
