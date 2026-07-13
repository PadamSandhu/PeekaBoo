import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

export async function aggregateRun(dir) {
  const meta = await readJson(path.join(dir, 'run-meta.json'))
  const files = await readdir(dir)
  const targetFiles = files.filter((f) => f.endsWith('.json') && !f.includes('.summary.') && f !== 'run-meta.json')

  const targets = []
  for (const file of targetFiles.sort()) {
    const raw = await readJson(path.join(dir, file))
    const scenarios = {}
    for (const [name, s] of Object.entries(raw.scenarios ?? {})) {
      let summary = null
      try {
        summary = await readJson(path.join(dir, s.summaryFile))
      } catch {
        // k6 run died before exporting — keep memory samples, drop latency stats
      }
      const dur = summary?.metrics?.http_req_duration ?? {}
      scenarios[name] = {
        rps: summary?.metrics?.http_reqs?.rate ?? null,
        p50: dur.med ?? null,
        p95: dur['p(95)'] ?? null,
        p99: dur['p(99)'] ?? null,
        failRate: summary?.metrics?.http_req_failed?.value ?? null,
        maxMemMB: s.samples.length ? Math.max(...s.samples.map((x) => x.memMB ?? 0)) : null,
        samples: s.samples,
      }
    }
    targets.push({
      name: raw.target,
      coldStartMs: raw.coldStartMs,
      idleMemMB: raw.idleMemMB,
      error: raw.error ?? null,
      scenarios,
    })
  }
  return { meta, targets }
}
