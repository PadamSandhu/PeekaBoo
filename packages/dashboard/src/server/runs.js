import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { aggregateRun } from '@peekaboo/report/src/aggregate.js'

export async function listRuns(resultsRoot) {
  let entries
  try {
    entries = await readdir(resultsRoot, { withFileTypes: true })
  } catch {
    return []
  }
  const runs = []
  for (const entry of entries.filter((e) => e.isDirectory())) {
    try {
      const meta = JSON.parse(await readFile(path.join(resultsRoot, entry.name, 'run-meta.json'), 'utf8'))
      runs.push({ id: entry.name, startedAt: meta.startedAt ?? null, quick: !!meta.quick, machine: meta.machine ?? null })
    } catch {
      // no run-meta.json — not a run directory
    }
  }
  return runs.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
}

export async function loadRun(resultsRoot, id) {
  if (id.includes('..') || id.includes('/') || id.includes('\\')) throw new Error('invalid run id')
  return { id, ...(await aggregateRun(path.join(resultsRoot, id))) }
}
