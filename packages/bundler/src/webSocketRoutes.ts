import type { Server, ServerWebSocket, WebSocketHandler } from 'bun'

type RouteHandlers<Data> = Pick<WebSocketHandler<Data>, 'open' | 'message' | 'close' | 'drain' | 'pong'>

/** One kind of WebSocket on a server. */
export type WebSocketRoute<Data> = {
  /** Upgrades the request with this route's data, or returns the response that refuses it. */
  upgrade(request: Request, server: Server<Data>): Response | undefined | Promise<Response | undefined>
  websocket: RouteHandlers<Data>
}

/**
 * `serve` takes one set of WebSocket handlers, so each socket's `data.route` picks the route that handles it.
 * A route that is turned off is `undefined`, and nothing may upgrade a socket to it.
 */
export function routeWebSockets<Data extends { route: string }>(
  routes: { [Route in Data['route']]: WebSocketRoute<Extract<Data, { route: Route }>> | undefined },
): RouteHandlers<Data> {
  function handlers(socket: ServerWebSocket<Data>): RouteHandlers<Data> {
    const route: Data['route'] = socket.data.route
    const registered = routes[route]
    if (registered === undefined) throw new Error(`No WebSocket route named ${route}.`)
    return registered.websocket
  }
  return {
    open(socket) {
      return handlers(socket).open?.(socket)
    },
    message(socket, message) {
      return handlers(socket).message(socket, message)
    },
    close(socket, code, reason) {
      return handlers(socket).close?.(socket, code, reason)
    },
    drain(socket) {
      return handlers(socket).drain?.(socket)
    },
    pong(socket, data) {
      return handlers(socket).pong?.(socket, data)
    },
  }
}
