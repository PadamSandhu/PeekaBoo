import { colorOf } from '@peekaboo/report/src/colors.js'

export const METRICS = {
  rps: { label: 'Requests/sec', pick: (s) => s?.rps },
  p50: { label: 'p50 latency (ms)', pick: (s) => s?.p50 },
  p95: { label: 'p95 latency (ms)', pick: (s) => s?.p95 },
  p99: { label: 'p99 latency (ms)', pick: (s) => s?.p99 },
  maxMemMB: { label: 'Max memory (MB)', pick: (s) => s?.maxMemMB },
}

const TEXT = '#c9d1d9'
const MUTED = '#8b949e'
const GRID_LINE = '#21262d'

const BASE = {
  animation: false,
  backgroundColor: 'transparent',
  textStyle: { color: TEXT },
  tooltip: { trigger: 'axis' },
  legend: { bottom: 0, textStyle: { color: TEXT } },
  grid: { left: 70, right: 24, top: 36, bottom: 64 },
}

const axis = (extra = {}) => ({
  axisLabel: { color: MUTED },
  splitLine: { lineStyle: { color: GRID_LINE } },
  ...extra,
})

// Value-axis type. Log scale is opt-in (dashboard toggle) and only meaningful for the
// positive metrics we plot; ECharts drops non-positive points on a log axis.
const valueType = (log) => (log ? 'log' : 'value')

export function okTargets(run, enabled = null) {
  return run.targets.filter((t) => !t.error && (!enabled || enabled.includes(t.name)))
}

export function scenarioNames(run, enabled = null) {
  return [...new Set(okTargets(run, enabled).flatMap((t) => Object.keys(t.scenarios)))]
}

// Rank a target for high→low bar ordering. With a scenario, rank by that scenario's value;
// otherwise by the summed value across scenarios (a value-based "overall" order).
function targetRank(t, metricKey, scenario) {
  const pick = METRICS[metricKey].pick
  if (scenario) return pick(t.scenarios[scenario]) ?? -Infinity
  return Object.values(t.scenarios).reduce((sum, s) => sum + (pick(s) ?? 0), 0)
}

function sortByMetric(targets, metricKey, scenario = null) {
  return [...targets].sort((a, b) => targetRank(b, metricKey, scenario) - targetRank(a, metricKey, scenario))
}

export function metricBars(run, metricKey, enabled = null, log = false) {
  const metric = METRICS[metricKey]
  const targets = sortByMetric(okTargets(run, enabled), metricKey)
  const scenarios = scenarioNames(run, enabled)
  return {
    ...BASE,
    xAxis: { type: 'category', data: scenarios, ...axis() },
    yAxis: { type: valueType(log), name: metric.label, ...axis() },
    series: targets.map((t, i) => ({
      name: t.name,
      type: 'bar',
      itemStyle: { color: colorOf(t.name, i) },
      data: scenarios.map((s) => metric.pick(t.scenarios[s]) ?? null),
    })),
  }
}

export function scenarioTargetBars(run, scenario, metricKey, enabled = null, log = false) {
  const metric = METRICS[metricKey]
  const targets = sortByMetric(okTargets(run, enabled), metricKey, scenario)
  return {
    ...BASE,
    xAxis: { type: 'category', data: [scenario], ...axis() },
    yAxis: { type: valueType(log), name: metric.label, ...axis() },
    series: targets.map((t, i) => ({
      name: t.name,
      type: 'bar',
      itemStyle: { color: colorOf(t.name, i) },
      data: [metric.pick(t.scenarios[scenario]) ?? null],
    })),
  }
}

export function memoryLines(run, scenario, enabled = null, log = false) {
  const targets = okTargets(run, enabled)
  return {
    ...BASE,
    xAxis: { type: 'value', name: 'seconds into run', ...axis() },
    yAxis: { type: valueType(log), name: 'MB', ...axis() },
    series: targets.map((t, i) => ({
      name: t.name,
      type: 'line',
      showSymbol: false,
      itemStyle: { color: colorOf(t.name, i) },
      lineStyle: { color: colorOf(t.name, i) },
      data: (t.scenarios[scenario]?.samples ?? []).map((s) => [s.t / 1000, s.memMB]),
    })),
  }
}

export function coldStartBars(run, enabled = null, log = false) {
  const targets = [...okTargets(run, enabled)].sort(
    (a, b) => (b.coldStartMs ?? -Infinity) - (a.coldStartMs ?? -Infinity)
  )
  return {
    ...BASE,
    xAxis: { type: 'category', data: targets.map((t) => t.name), ...axis() },
    yAxis: [
      { type: valueType(log), name: 'cold start (ms)', ...axis() },
      { type: valueType(log), name: 'idle mem (MB)', ...axis({ splitLine: { show: false } }) },
    ],
    series: [
      { name: 'cold start (ms)', type: 'bar', data: targets.map((t) => t.coldStartMs) },
      { name: 'idle mem (MB)', type: 'bar', yAxisIndex: 1, data: targets.map((t) => t.idleMemMB) },
    ],
  }
}

export function compareBars(runA, runB, metricKey, enabled = null, log = false) {
  const metric = METRICS[metricKey]
  const scenarios = [...new Set([...scenarioNames(runA, enabled), ...scenarioNames(runB, enabled)])]
  const names = [...new Set([...okTargets(runA, enabled), ...okTargets(runB, enabled)].map((t) => t.name))]
  const series = []
  for (const [run, tag] of [[runA, 'A'], [runB, 'B']]) {
    sortByMetric(okTargets(run, enabled), metricKey).forEach((t) => {
      series.push({
        name: `${t.name} (${tag})`,
        type: 'bar',
        itemStyle: { color: colorOf(t.name, names.indexOf(t.name)), opacity: tag === 'B' ? 0.55 : 1 },
        data: scenarios.map((s) => metric.pick(t.scenarios[s]) ?? null),
      })
    })
  }
  return {
    ...BASE,
    xAxis: { type: 'category', data: scenarios, ...axis() },
    yAxis: { type: valueType(log), name: metric.label, ...axis() },
    series,
  }
}

export function deltaRows(runA, runB, metricKey) {
  const metric = METRICS[metricKey]
  const bByName = new Map(okTargets(runB).map((t) => [t.name, t]))
  const rows = []
  for (const a of okTargets(runA)) {
    const b = bByName.get(a.name)
    if (!b) continue
    for (const scenario of Object.keys(a.scenarios)) {
      const va = metric.pick(a.scenarios[scenario])
      const vb = metric.pick(b.scenarios[scenario])
      if (va == null || vb == null || va === 0) continue
      rows.push({ target: a.name, scenario, a: va, b: vb, deltaPct: ((vb - va) / va) * 100 })
    }
  }
  return rows.sort((x, y) => y.deltaPct - x.deltaPct)
}

export function headline(run) {
  return scenarioNames(run).map((scenario) => {
    const ranked = okTargets(run)
      .map((t) => ({ name: t.name, rps: t.scenarios[scenario]?.rps ?? null }))
      .filter((x) => x.rps != null)
      .sort((x, y) => y.rps - x.rps)
    return { scenario, winner: ranked[0] ?? null, ranked }
  })
}
