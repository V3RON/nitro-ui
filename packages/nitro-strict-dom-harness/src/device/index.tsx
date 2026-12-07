import { describe, it, render, waitFor } from 'nitro-ui-harness'
import { Platform } from 'nitro-ui-core'
import type { ReactNode } from 'react'
import { colorFor, defaultViewport, wrapperId, type Fixture, type FixtureNode, type Frames, type Rect } from '../fixture'
import type { DeviceRenderer, FrameSource, NodeRef } from './renderer'
import { plainFrame } from './frame'

export type { BoxProps, DeviceRenderer, FrameSource, NodeRef } from './renderer'

type Registry = Map<string, FrameSource>

function refFor(registry: Registry, id: string): NodeRef {
  return (instance) => {
    if (instance === null) registry.delete(id)
    else registry.set(id, instance)
  }
}

function renderNode(renderer: DeviceRenderer, node: FixtureNode, registry: Registry): ReactNode {
  return renderer.box({
    id: node.id,
    style: node.style,
    color: colorFor(node.id),
    nodeRef: refFor(registry, node.id),
    ...(node.text === undefined ? {} : { text: node.text }),
    children: node.children?.map((child) => renderNode(renderer, child, registry)),
  })
}

/** The element for one fixture: a fixed-size wrapper holding the fixture root. Frame sources are collected in `registry`. */
export function fixtureElement(renderer: DeviceRenderer, fixture: Fixture, registry: Registry): ReactNode {
  const { width, height } = fixture.viewport ?? defaultViewport
  return renderer.box({
    id: wrapperId,
    style: { width: width, height: height },
    color: 0xffffffff,
    nodeRef: refFor(registry, wrapperId),
    children: renderNode(renderer, fixture.root, registry),
  })
}

function hasText(node: FixtureNode): boolean {
  return node.text !== undefined || (node.children?.some(hasText) ?? false)
}

function readFrames(registry: Registry): Frames {
  const wrapper = registry.get(wrapperId)
  if (wrapper === undefined) return {}
  const origin = plainFrame(wrapper.getFrameInWindow())
  const frames: Frames = {}
  for (const [id, source] of registry) {
    const frame = plainFrame(source.getFrameInWindow())
    frames[id] = { x: frame.x - origin.x, y: frame.y - origin.y, width: frame.width, height: frame.height }
  }
  return frames
}

function same(a: Frames, b: Frames): boolean {
  const ids = Object.keys(a)
  if (ids.length !== Object.keys(b).length) return false
  return ids.every((id) => {
    const x: Rect | undefined = a[id]
    const y: Rect | undefined = b[id]
    return x !== undefined && y !== undefined && x.x === y.x && x.y === y.y && x.width === y.width && x.height === y.height
  })
}

export type Measurement = {
  frames: Frames
  /** How many reads it took until two consecutive reads were equal. */
  polls: number
  /** Whether the very first read after `render()` resolved already equals the final frames. */
  firstReadEqualsFinal: boolean
}

/**
 * Renders a fixture on screen, waits until its frames stop changing, and returns them relative to the wrapper.
 * `render()` unmounts the previous element, so call this once per test.
 */
export async function measureOnDevice(renderer: DeviceRenderer, fixture: Fixture): Promise<Measurement> {
  const registry: Registry = new Map()
  const result = await render(fixtureElement(renderer, fixture, registry))
  // A renderer that configures layout nodes from refs (`makeViewRenderer` with options) changed them after the solve of this commit.
  if (renderer.relayoutAfterMount === true || (renderer.relayoutForText === true && hasText(fixture.root))) await result.rerender(fixtureElement(renderer, fixture, registry))
  let previous: Frames | null = null
  let first: Frames | null = null
  let polls = 0
  const frames = await waitFor(
    async () => {
      const frames = readFrames(registry)
      polls++
      if (first === null) first = frames
      const wrapper = frames[wrapperId]
      const settled = previous !== null && same(previous, frames) && wrapper !== undefined && wrapper.width > 0
      previous = frames
      if (!settled) {
        await new Promise<void>((resolve) => setTimeout(resolve, 30))
        throw new Error('Frames are not stable yet')
      }
      return frames
    },
    { timeout: 4000, interval: 10 },
  )
  return { frames: frames, polls: polls, firstReadEqualsFinal: first !== null && same(first, frames) }
}

/**
 * Registers one test per fixture and renderer, in one `describe` block per renderer named `<label> [<renderer name>]`, so the
 * host can run one renderer or all with `nitro-ui test -t`. Each test measures the fixture and logs one `PARITY {json}` line that
 * the host's `report` command reads. The test fails only when no frames can be read: whether the frames equal the browser's is
 * judged on the host, against the expectations, so a known difference does not turn the device run red and a regression does
 * turn the report red. The tag says which renderer made the frames, so a log from `html-div` is never read as one from `View`.
 */
export function registerParityTests(label: string, renderers: DeviceRenderer | DeviceRenderer[] | Record<string, DeviceRenderer>, fixtures: Fixture[]) {
  const list = Array.isArray(renderers) ? renderers : 'box' in renderers && typeof renderers.box === 'function' ? [renderers as DeviceRenderer] : Object.values(renderers as Record<string, DeviceRenderer>)
  for (const renderer of list) {
    describe(`${label} [${renderer.name}]`, () => {
      for (const fixture of fixtures) {
        it(fixture.name, async () => {
          const { frames, polls, firstReadEqualsFinal } = await measureOnDevice(renderer, fixture)
          const line = { name: fixture.name, platform: Platform.OS, renderer: renderer.name, frames: frames, polls: polls, firstReadEqualsFinal: firstReadEqualsFinal }
          console.log(`PARITY ${JSON.stringify(line)}`)
        })
      }
    })
  }
}
