import { readFileSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { resolve } from 'node:path'
import type { Platform } from '../fixture'
import { perfTags } from '../timing/tags'
import { runDevice } from './device-run'

type Tagged = { tag: string; value: unknown }

/** Pulls the tagged lines of a device log into records. A line is `<tag> <json>`, possibly after a log prefix. */
export function collectPerfLines(text: string): Tagged[] {
  const tags = Object.values(perfTags)
  const records: Tagged[] = []
  const seen = new Set<string>()
  for (const line of text.split('\n')) {
    for (const tag of tags) {
      const at = line.indexOf(`${tag} {`)
      if (at < 0) continue
      const body = line.slice(at + tag.length + 1)
      // The same line can arrive twice (a log stream and a log file). A repeated identical record is dropped.
      if (seen.has(`${tag}${body}`)) continue
      seen.add(`${tag}${body}`)
      records.push({ tag: tag, value: JSON.parse(body) })
    }
  }
  return records
}

/**
 * Runs the mount comparison on a device and writes `perf-<platform>.jsonl`: one line with the host (load before and after,
 * date), then every header, result and raw line. Raw samples are in the file, as spike 02 settled.
 * Returns a printable summary.
 */
export async function runPerf(options: { platform: Platform; device: string; outDir: string; skipBuild: boolean; verbose?: boolean }): Promise<string> {
  const loadBefore = loadavg()[0]!
  const started = new Date().toISOString()
  const { logPath } = await runDevice({ platform: options.platform, device: options.device, sets: [], patterns: ['dom.perf.mount'], skipBuild: options.skipBuild, outDir: options.outDir, logName: `perf-${options.platform}`, testTimeout: 300000, verbose: options.verbose })
  const loadAfter = loadavg()[0]!
  const records = collectPerfLines(readFileSync(logPath, 'utf8'))
  const host = { tag: 'NSD_PERF_HOST', value: { started: started, finished: new Date().toISOString(), loadBefore: loadBefore, loadAfter: loadAfter } }
  const jsonl = resolve(options.outDir, `perf-${options.platform}.jsonl`)
  writeFileSync(jsonl, `${[host, ...records].map((record) => JSON.stringify(record)).join('\n')}\n`)
  const lines: string[] = []
  for (const record of records) {
    const value = record.value as Record<string, unknown>
    if (record.tag === perfTags.header) lines.push(`Header: ${JSON.stringify(value)}`)
    if (record.tag === perfTags.result) {
      lines.push(`${String(value.label)}: ${String(value.aMedianMs)} ms vs ${String(value.bMedianMs)} ms, difference ${String(value.differencePercent)}% (IQR ${String(value.differenceIqrMs)} ms)${value.control === true ? ' [control]' : ''}${Array.isArray(value.warnings) && value.warnings.length > 0 ? `\n  WARNING: ${(value.warnings as string[]).join('\n  WARNING: ')}` : ''}`)
    }
  }
  lines.push(`Host load (1 min) before ${loadBefore.toFixed(1)}, after ${loadAfter.toFixed(1)}. Raw samples: ${jsonl}`)
  return lines.join('\n')
}
