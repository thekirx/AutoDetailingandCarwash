/**
 * Groups the accessibility (axe) failures of the last page walk by cause, most frequent first, so one shared fix
 * can be found for many pages. Reads e2e/.output/results (or the folder given). Read-only.
 *   node scripts/axe-summary.mjs [results-folder]
 */
import fs from 'node:fs'
import path from 'node:path'

const dir = process.argv[2] || 'e2e/.output/results'
if (!fs.existsSync(dir)) {
  console.log(`No results in ${dir}: run the page walk first.`)
  process.exit(0)
}

const groups = new Map()
for (const run of fs.readdirSync(dir)) {
  const file = path.join(dir, run, 'error-context.md')
  if (!fs.existsSync(file)) continue
  const text = fs.readFileSync(file, 'utf8')
  const title = text.match(/^- Name: (.+)$/m)?.[1] || run
  // Each failure line looks like: "axe serious: color-contrast (2) Help text · at sel :: <html> [fg on bg = r:1] | ..."
  for (const m of text.matchAll(/axe (critical|serious): ([\w-]+) \(\d+\)[^·\n]*(?:· at ([^\n]+?))?",?$/gm)) {
    const [, impact, rule, where = ''] = m
    for (const spot of where.split(' | ').filter(Boolean)) {
      const html = spot.split(' :: ')[1] || spot
      const key = `${impact} ${rule} :: ${html.replace(/\\"/g, '"').slice(0, 220)}`
      if (!groups.has(key)) groups.set(key, new Set())
      groups.get(key).add(title)
    }
    if (!where) {
      const key = `${impact} ${rule}`
      if (!groups.has(key)) groups.set(key, new Set())
      groups.get(key).add(title)
    }
  }
}

if (!groups.size) console.log('No axe critical or serious findings in the last run.')
for (const [key, pages] of [...groups].sort((a, b) => b[1].size - a[1].size)) {
  console.log(`${String(pages.size).padStart(4)} ${key}`)
  console.log(`       e.g. ${[...pages].slice(0, 2).join(' ; ')}`)
}
