import { test } from 'node:test'
import assert from 'node:assert'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { aggregateRun } from '../src/aggregate.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'run')

test('aggregates a run directory', async () => {
  const agg = await aggregateRun(fixtures)
  assert.equal(agg.meta.quick, true)
  assert.equal(agg.targets.length, 1)
  const gin = agg.targets[0]
  assert.equal(gin.name, 'go-gin')
  assert.equal(gin.coldStartMs, 312)
  assert.equal(gin.idleMemMB, 8.2)
  assert.strictEqual(gin.error, null)
  const ping = gin.scenarios.ping
  assert.equal(ping.rps, 12345.6)
  assert.equal(ping.p50, 3.1)
  assert.equal(ping.p95, 8.2)
  assert.equal(ping.p99, 14.0)
  assert.equal(ping.failRate, 0.0)
  assert.equal(ping.maxMemMB, 41.2)
  assert.equal(ping.samples.length, 2)
})
