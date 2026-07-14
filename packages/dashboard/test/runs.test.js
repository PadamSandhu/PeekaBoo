import { test, before, after } from 'node:test'
import assert from 'node:assert'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { listRuns, loadRun } from '../src/server/runs.js'

let root

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'dash-'))
  const run = path.join(root, '2026-01-01T00-00-00')
  await mkdir(run, { recursive: true })
  await writeFile(
    path.join(run, 'run-meta.json'),
    JSON.stringify({ startedAt: '2026-01-01T00:00:00Z', quick: true, machine: { cpuModel: 'Test CPU' } })
  )
  await writeFile(
    path.join(run, 'go-gin.json'),
    JSON.stringify({
      target: 'go-gin', port: 3002, coldStartMs: 100, idleMemMB: 8, error: null,
      scenarios: { ping: { summaryFile: 'go-gin-ping.summary.json', samples: [{ t: 1000, memMB: 30, cpuPercent: 50 }] } },
    })
  )
  await writeFile(
    path.join(run, 'go-gin-ping.summary.json'),
    JSON.stringify({
      metrics: {
        http_reqs: { count: 100, rate: 1000.5 },
        http_req_duration: { med: 1.1, 'p(95)': 2.2, 'p(99)': 3.3 },
        http_req_failed: { value: 0 },
      },
    })
  )
  await mkdir(path.join(root, 'not-a-run'))
})

after(() => rm(root, { recursive: true, force: true }))

test('listRuns returns runs newest first, skipping non-run dirs', async () => {
  const runs = await listRuns(root)
  assert.equal(runs.length, 1)
  assert.equal(runs[0].id, '2026-01-01T00-00-00')
  assert.equal(runs[0].quick, true)
  assert.equal(runs[0].machine.cpuModel, 'Test CPU')
})

test('listRuns returns [] for missing root', async () => {
  assert.deepEqual(await listRuns(path.join(root, 'nope')), [])
})

test('loadRun aggregates via @peekaboo/report', async () => {
  const run = await loadRun(root, '2026-01-01T00-00-00')
  assert.equal(run.id, '2026-01-01T00-00-00')
  assert.equal(run.targets[0].scenarios.ping.rps, 1000.5)
})

test('loadRun rejects path traversal', async () => {
  await assert.rejects(() => loadRun(root, '../evil'), /invalid run id/)
})
