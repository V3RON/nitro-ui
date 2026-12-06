/** Log tags. The host's `perf` command collects lines that carry them. Kept apart from the timing code so Node can import it without `performance`. */
export const perfTags = { header: 'NSD_PERF_HEADER', result: 'NSD_PERF_RESULT', raw: 'NSD_PERF_RAW', done: 'NSD_PERF_DONE' } as const
