import { Application, Text, View, getViewLayoutNode } from 'nitro-ui-renderer'
import ahem from '../../../assets/Ahem.ttf'
import { textFont, type WebStyle } from '../../fixture'
import type { BoxProps, DeviceRenderer, FrameSource } from '../renderer'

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

/** What a View-based renderer does to every layout node once it exists, on top of the `layout` prop. */
export type ViewOptions = {
  /** `NLSetWebSizing`: auto sizes on the parent's main axis are content sizes, as `html.*` elements will have (spec 07 finding 20). */
  webSizing?: boolean
  /** `NLSetScale` with the real display scale: frames snap to the pixel grid and not to whole points, as DOM elements will (finding 21). */
  displayScale?: boolean
}

type WithLayoutNode = Parameters<typeof getViewLayoutNode>[0]

/**
 * A device renderer built on NitroUI `View` and `Text`, which have the defaults of spec 01 (column, no shrink, border-box). The
 * options reproduce, node by node and through the layout calls the DOM runtime makes, what an `html.*` element gets, so the
 * layout engine changes can be judged before the runtime exists.
 */
export function makeViewRenderer(name: string, options: ViewOptions = {}): DeviceRenderer {
  const configure = (instance: FrameSource | null): void => {
    if (instance === null) return
    const node = getViewLayoutNode(instance as unknown as WithLayoutNode)
    if (options.displayScale === true) nitroLayout.NLSetScale(node, displayScale())
    if (options.webSizing === true) nitroLayout.NLSetWebSizing(node, true)
  }
  const refOf = (nodeRef: BoxProps['nodeRef']) =>
    options.webSizing === true || options.displayScale === true
      ? (instance: FrameSource | null) => {
          configure(instance)
          nodeRef(instance)
        }
      : nodeRef
  return {
    name: name,
    relayoutAfterMount: options.webSizing === true || options.displayScale === true,
    box({ id, style, color, nodeRef, text, children }: BoxProps) {
      if (text !== undefined) {
        return (
          <Text key={id} ref={refOf(nodeRef)} layout={toNitroLayout(style)} style={{ background: color }} font={ahem} fontSize={textFont.size} lineHeight={textFont.lineHeight}>
            {text}
          </Text>
        )
      }
      return (
        <View key={id} ref={refOf(nodeRef)} layout={toNitroLayout(style)} style={{ background: color }}>
          {children}
        </View>
      )
    },
  }
}

let cachedScale: number | undefined
/** The screen's pixels per point. */
function displayScale(): number {
  cachedScale ??= Application.displayScale
  return cachedScale
}

/** Today's baseline: NitroUI `View` as it is, with no option. */
export const viewRenderer: DeviceRenderer = makeViewRenderer('nitro-view')
