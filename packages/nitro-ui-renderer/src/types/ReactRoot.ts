import type { View } from "../specs/View.nitro";

/**
 * A native {@linkcode View} used as a React container.
 *
 * Before rendering a portal, its native owner must configure the host's
 * independent layout root. Set native-owned dimensions explicitly and leave
 * content-sized dimensions automatic. Update these styles when constraints
 * change. The renderer preserves them and writes the measured size back to the
 * view; its previous frame is not an input to the portal's next layout.
 */
export type ReactRoot = {
  rootView: View
  /**
   * The view of the main tree that this container's content belongs under, for example the list
   * of a cell. The renderer notes it on `rootView` as `portalOwner`, so a host type that walks
   * `View.parent` to find an ancestor can continue past a view that native code attached (a list
   * cell), where `parent` ends. The owner is not read by anything else.
   */
  owner?: View
}
