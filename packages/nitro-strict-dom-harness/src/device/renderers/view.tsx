import { View } from 'nitro-ui-renderer'
import type { WebStyle } from '../../fixture'
import type { BoxProps, DeviceRenderer } from '../renderer'

type Layout = NonNullable<React.ComponentProps<typeof View>['layout']>

const renamed: Record<string, string> = {
  marginInline: 'marginHorizontal',
  marginBlock: 'marginVertical',
  paddingInline: 'paddingHorizontal',
  paddingBlock: 'paddingVertical',
}

/** The fixture style (web names) as NitroUI's `layout` prop. Only the four logical shorthands differ in name. */
export function toNitroLayout(style: WebStyle | undefined): Layout | undefined {
  if (style === undefined) return undefined
  const layout: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(style)) layout[renamed[key] ?? key] = value
  return layout as Layout
}

/** Today's device renderer: NitroUI `View`, which already has the defaults of spec 01 (column, no shrink, border-box). */
export const viewRenderer: DeviceRenderer = {
  name: 'nitro-view',
  box({ id, style, color, nodeRef, children }: BoxProps) {
    return (
      <View key={id} ref={nodeRef} layout={toNitroLayout(style)} style={{ background: color }}>
        {children}
      </View>
    )
  },
}
