import { TOOL_PATH } from 'nitro-ui-bundler/debugger'
import { devServerURL } from 'nitro-ui-bundler/internal'

export const DEFAULT_URL = `${devServerURL.replace('http:', 'ws:')}${TOOL_PATH}`
export const DEFAULT_CALL_TIMEOUT_S = 30

const URL_AND_JSON = `  --url <url>        The hub's tool endpoint. Default ${DEFAULT_URL}
  --json             Print JSON. The default when stdout isn't a terminal.
  --help             Show this help.`

const DEVICE = `  --device <device>  A device key or the start of one, a simulator UDID or an AVD name.`

const EXIT_CODES = `Exit codes:
  0  success
  1  bad command line, or a local failure such as writing a file
  2  no device, or more than one to choose from
  3  the hub is unreachable, or closed the connection
  4  the request failed
  5  timed out`

export const HELP = {
  debug: `Query the apps connected to the dev server's debugger hub.

Usage: nitro-ui debug <command> [options]

Commands:
  devices                      List the connected apps.
  domains                      List each app's domains and their versions.
  call <Domain.method> [json]  Send one request and print the result.
  watch [Domain...]            Print events as JSON lines until you stop it.

Options:
${URL_AND_JSON}

${EXIT_CODES}

Examples:
  nitro-ui debug devices
  nitro-ui debug call Device.state
  nitro-ui debug watch --help`,

  devices: `List the connected apps: key, name, platform, appId, model, OS version, simulator UDID or AVD name,
and domains.

Usage: nitro-ui debug devices [options]

Options:
${URL_AND_JSON}

Examples:
  nitro-ui debug devices
  nitro-ui debug devices --json`,

  domains: `List each connected app's domains and their versions.

Usage: nitro-ui debug domains [options]

Options:
${DEVICE} Default: every device.
${URL_AND_JSON}

Examples:
  nitro-ui debug domains
  nitro-ui debug domains --device Pixel_8`,

  call: `Send one request and print its result. The domain is enabled for the length of the call.

Usage: nitro-ui debug call <Domain.method> [json] [options]

  json   The params, as one JSON value.

Options:
${DEVICE}
                     Needed only when several devices are connected. Hub.* methods take none.
  --timeout <s>      Seconds the command may take, blobs included. Default ${DEFAULT_CALL_TIMEOUT_S}. The hub itself waits
                     10 s for a reply, 5 s from JavaScript.
  --out <dir>        Where to save the bytes a reply carries. Default: a new temporary folder.
${URL_AND_JSON}

In the result, each { "channel": n } becomes { "channel": n, "file": path, "byteLength": size }.

Examples:
  nitro-ui debug call Device.state
  nitro-ui debug call AcmeCart.setQuantity '{"sku":"MUG-01","quantity":2}' --device Pixel_8
  nitro-ui debug call AcmeCart.export --out ./exports`,

  watch: `Enable domains on one device and print their events, one JSON object a line, until you stop it
(Ctrl-C). Without a domain, print the devices and domains that come and go.

Usage: nitro-ui debug watch [Domain...] [options]

Options:
${DEVICE}
                     Needed only when you name a domain and several devices are connected.
  --out <dir>        Where to save the bytes an event carries. Default: a new temporary folder.
${URL_AND_JSON}

Hub, Device and Target events need no enabling, and come from every device unless you pass --device.

Examples:
  nitro-ui debug watch
  nitro-ui debug watch AcmeCart
  nitro-ui debug watch AcmeCart Target --device Pixel_8`,
} as const
