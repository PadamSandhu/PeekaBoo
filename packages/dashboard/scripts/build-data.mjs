// Build-time aggregation for the static (GitHub Pages) dashboard.
//
// The dev server reads results from disk via Vite middleware (vite.config.js), but a
// static build has no Node backend. This script reuses the SAME listRuns/loadRun the
// middleware uses and writes their output as static JSON that the production build
// fetches. Committed runs only — CI never runs benchmarks.
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { listRuns, loadRun } from '../src/server/runs.js'

const RESULTS_ROOT = fileURLToPath(new URL('../../../results', import.meta.url))
const PUBLISHED_ROOT = path.join(RESULTS_ROOT, 'published')
const OUT_DIR = fileURLToPath(new URL('../public/data', import.meta.url))

// Collect runs from the top-level results/ (e.g. the committed `sample`) and from the
// curated results/published/ folder. First occurrence of an id wins.
const roots = [RESULTS_ROOT, PUBLISHED_ROOT]
const rootById = new Map()
const index = []
for (const root of roots) {
  for (const run of await listRuns(root)) {
    if (rootById.has(run.id)) continue
    rootById.set(run.id, root)
    index.push(run)
  }
}
index.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))

await rm(OUT_DIR, { recursive: true, force: true })
await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'index.json'), JSON.stringify(index, null, 2))
for (const run of index) {
  const data = await loadRun(rootById.get(run.id), run.id)
  await writeFile(path.join(OUT_DIR, `${run.id}.json`), JSON.stringify(data))
}

console.log(`build-data: wrote ${index.length} run(s) to packages/dashboard/public/data/`)
