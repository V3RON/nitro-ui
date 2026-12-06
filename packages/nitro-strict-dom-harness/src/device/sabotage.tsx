import type { BoxProps, DeviceRenderer } from './renderer'

/**
 * Wraps a renderer with a deliberately wrong default, for the acceptance check of spec 02 (a flipped `flexDirection` must fail
 * the run). Every node that does not set `flexDirection` gets `row`, which is the CSS default and not the contract's.
 */
export function withFlippedFlexDirection(renderer: DeviceRenderer): DeviceRenderer {
  return {
    name: `${renderer.name}+flipped-flexDirection`,
    box(props: BoxProps) {
      return renderer.box({ ...props, style: { flexDirection: 'row', ...props.style } })
    },
  }
}
