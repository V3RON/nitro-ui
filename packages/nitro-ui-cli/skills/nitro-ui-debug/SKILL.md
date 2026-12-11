---
name: nitro-ui-debug
description: Inspect a running NitroUI app from the command line by listing connected apps, calling their debugger methods and watching their events.
---

Run these from the app root while the dev server (`bun run start`) is running and a Debug build of the app is open. Output is JSON when stdout isn't a terminal. Errors go to stderr.

```sh
bun run nitro-ui debug devices
bun run nitro-ui debug call Device.state
bun run nitro-ui debug call <Domain.method> '<params as JSON>'
bun run nitro-ui debug watch <Domain>
```

Start with `devices`: it lists each connected app with its `deviceKey` and its domains, the named groups of methods and events that the app or one of its libraries serves. The CLI can't list a domain's methods, so look them up in the code or docs of whatever serves the domain. When several apps are connected, pass `--device` with a simulator UDID, an AVD name or the start of a `deviceKey`.

`call` enables the domain, prints the method's result and disconnects. Bytes in a reply are saved to files, in `--out <dir>` or a temporary folder, and the result names each file.

`watch` prints one JSON event per line and runs until it gets SIGINT, so run it in the background. It writes `watching ...` to stderr once the domain is enabled; trigger what you want to observe after that. If a domain collects data only while it's enabled, keep `watch` running while you `call` it.

Exit codes: 0 success, 1 bad command line or a local file error, 2 no device or several to choose from, 3 the dev server is unreachable, 4 the request failed (stderr shows `code: message`), 5 timed out.
