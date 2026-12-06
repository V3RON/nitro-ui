#!/usr/bin/env bun
import { runBrowsers } from './browser-run'

const [command = 'help'] = process.argv.slice(2)
if (command === 'browser') {
  const files = await runBrowsers()
  for (const file of files) console.log(`dpr ${file.meta.dpr}: ${file.meta.fixtureCount} fixtures, Chromium ${file.meta.chromium}, WebKit ${file.meta.webkit}, ${file.excluded.length} excluded where the browsers disagree`)
} else console.log('browser')
