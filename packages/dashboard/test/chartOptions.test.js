import { test } from 'node:test'
import assert from 'node:assert'
import {
  okTargets, scenarioNames, metricBars, scenarioTargetBars, memoryLines,
  coldStartBars, compareBars, deltaRows, headline,
} from '../src/lib/chartOptions.js'

const RUN = {
  id: 'run-a',
  targets: [
    { name: 'go-gin', coldStartMs: 100, idleMemMB: 8, error: null, scenarios: { ping: { rps: 2000, p50: 1, p95: 2, p99: 3, maxMemMB: 40, samples: [{ t: 1000, memMB: 30 }] } } },
    { name: 'rust-axum', coldStartMs: 50, idleMemMB: 1, error: null, scenarios: { ping: { rps: 1500, p50: 1.5, p95: 2.5, p99: 3.5, maxMemMB: 20, samples: [{ t: 1000, memMB: 15 }] } } },
    { name: 'java-spring', coldStartMs: null, idleMemMB: null, error: 'boom', scenarios: {} },
  ],
}

const RUN_B = {
  id: 'run-b',
  targets: [
    { name: 'go-gin', coldStartMs: 90, idleMemMB: 8, error: null, scenarios: { ping: { rps: 2200, p50: 0.9, p95: 1.8, p99: 2.7, maxMemMB: 38, samples: [] } } },
  ],
}

test('okTargets excludes errored targets and honors enabled filter', () => {
  assert.deepEqual(okTargets(RUN).map((t) => t.name), ['go-gin', 'rust-axum'])
  assert.deepEqual(okTargets(RUN, ['rust-axum']).map((t) => t.name), ['rust-axum'])
})

test('scenarioNames unions scenarios across ok targets', () => {
  assert.deepEqual(scenarioNames(RUN), ['ping'])
})

test('metricBars builds one series per ok target with brand colors', () => {
  const opt = metricBars(RUN, 'rps')
  assert.equal(opt.series.length, 2)
  assert.deepEqual(opt.xAxis.data, ['ping'])
  assert.equal(opt.series[0].itemStyle.color, '#00add8')
  assert.deepEqual(opt.series[0].data, [2000])
})

test('scenarioTargetBars pins a single scenario and sorts bars high→low', () => {
  const opt = scenarioTargetBars(RUN, 'ping', 'p95')
  assert.deepEqual(opt.xAxis.data, ['ping'])
  // sorted by p95 descending: rust-axum (2.5) before go-gin (2)
  assert.deepEqual(opt.series.map((s) => s.name), ['rust-axum', 'go-gin'])
  assert.deepEqual(opt.series.map((s) => s.data[0]), [2.5, 2])
})

test('metricBars sorts frameworks high→low and supports a log value axis', () => {
  const linear = metricBars(RUN, 'rps')
  assert.deepEqual(linear.series.map((s) => s.name), ['go-gin', 'rust-axum']) // 2000 > 1500
  assert.equal(linear.yAxis.type, 'value')
  assert.equal(metricBars(RUN, 'rps', null, true).yAxis.type, 'log')
})

test('memoryLines converts samples to [seconds, MB] pairs', () => {
  const opt = memoryLines(RUN, 'ping')
  assert.deepEqual(opt.series[0].data, [[1, 30]])
})

test('coldStartBars uses dual y axes', () => {
  const opt = coldStartBars(RUN)
  assert.equal(opt.yAxis.length, 2)
  assert.equal(opt.series[1].yAxisIndex, 1)
  assert.deepEqual(opt.series[0].data, [100, 50])
})

test('compareBars tags A and B series', () => {
  const opt = compareBars(RUN, RUN_B, 'rps')
  assert.ok(opt.series.some((s) => s.name === 'go-gin (A)'))
  assert.ok(opt.series.some((s) => s.name === 'go-gin (B)'))
})

test('deltaRows computes percent change for shared targets/scenarios', () => {
  const rows = deltaRows(RUN, RUN_B, 'rps')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].target, 'go-gin')
  assert.equal(rows[0].deltaPct.toFixed(0), '10')
})

test('headline picks the highest-rps target per scenario', () => {
  const [h] = headline(RUN)
  assert.equal(h.scenario, 'ping')
  assert.equal(h.winner.name, 'go-gin')
})

test('scenarioNames respects the enabled filter', () => {
  assert.deepEqual(scenarioNames(RUN, ['rust-axum']), ['ping'])
  assert.deepEqual(metricBars(RUN, 'rps', ['rust-axum']).xAxis.data, ['ping'])
})

test('compareBars gives the same target the same color in A and B, and B is translucent', () => {
  const opt = compareBars(RUN, RUN_B, 'rps')
  const a = opt.series.find((s) => s.name === 'go-gin (A)')
  const b = opt.series.find((s) => s.name === 'go-gin (B)')
  assert.equal(a.itemStyle.color, b.itemStyle.color)
  assert.equal(b.itemStyle.opacity, 0.55)
  assert.equal(a.itemStyle.opacity, 1)
})
