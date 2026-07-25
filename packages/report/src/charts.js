import * as echarts from 'echarts'
import sharp from 'sharp'
import { colorOf, LANG_COLORS } from './colors.js'
export { LANG_COLORS }

export function renderSVG(option, { width = 900, height = 500 } = {}) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height })
  // Opaque white background so the (dark) axis text stays readable when GitHub renders
  // the README in dark mode — a transparent background would show dark-on-dark.
  chart.setOption({ animation: false, backgroundColor: '#ffffff', ...option })
  const svg = chart.renderToSVGString()
  chart.dispose()
  return svg
}

export async function svgToPng(svg, outPath) {
  // flatten() composites over opaque white and drops the alpha channel entirely, so the
  // PNG has no transparency at all — readable on GitHub's dark theme, no translucent edges.
  await sharp(Buffer.from(svg), { density: 150 }).flatten({ background: '#ffffff' }).png().toFile(outPath)
}

function barsByScenario(agg, title, yLabel, pick) {
  const scenarioNames = [...new Set(agg.targets.flatMap((t) => Object.keys(t.scenarios)))]
  // Order frameworks high→low by their summed value across scenarios.
  const rank = (t) => Object.values(t.scenarios).reduce((sum, s) => sum + (pick(s) ?? 0), 0)
  const targets = [...agg.targets].sort((a, b) => rank(b) - rank(a))
  return {
    title: { text: title, left: 'center' },
    tooltip: {},
    legend: { bottom: 0 },
    grid: { left: 70, right: 30, bottom: 60 },
    xAxis: { type: 'category', data: scenarioNames },
    yAxis: { type: 'value', name: yLabel },
    series: targets.map((t, i) => ({
      name: t.name,
      type: 'bar',
      itemStyle: { color: colorOf(t.name, i) },
      data: scenarioNames.map((s) => pick(t.scenarios[s]) ?? 0),
    })),
  }
}

export function rpsChart(agg) {
  return barsByScenario(agg, 'Throughput by scenario', 'requests/sec', (s) => s?.rps)
}

export function latencyChart(agg, percentile) {
  return barsByScenario(agg, `Latency ${percentile} by scenario`, 'ms', (s) => s?.[percentile])
}

// One scenario, all frameworks — bars sorted fastest→slowest on a linear scale. A single
// scenario's values share a magnitude, so no log-scale is needed (unlike the grouped charts,
// where ping's ~200k dwarfs parse's ~1k).
export function scenarioChart(agg, scenarioName) {
  const targets = [...agg.targets]
    .filter((t) => t.scenarios[scenarioName]?.rps != null)
    .sort((a, b) => (b.scenarios[scenarioName].rps ?? 0) - (a.scenarios[scenarioName].rps ?? 0))
  return {
    title: { text: `${scenarioName} — throughput (req/s)`, left: 'center' },
    tooltip: {},
    grid: { left: 80, right: 40, top: 60, bottom: 30 },
    xAxis: { type: 'category', data: targets.map((t) => t.name) },
    yAxis: { type: 'value', name: 'requests/sec' },
    series: [
      {
        type: 'bar',
        barMaxWidth: 96,
        label: { show: true, position: 'top', formatter: (p) => p.value.toLocaleString('en-US') },
        data: targets.map((t, i) => ({
          value: Math.round(t.scenarios[scenarioName].rps),
          itemStyle: { color: colorOf(t.name, i) },
        })),
      },
    ],
  }
}

export function startupChart(agg) {
  // Order frameworks high→low by cold-start time.
  const targets = [...agg.targets].sort((a, b) => (b.coldStartMs ?? 0) - (a.coldStartMs ?? 0))
  return {
    title: { text: 'Cold start & idle memory', left: 'center' },
    tooltip: {},
    legend: { bottom: 0 },
    grid: { left: 70, right: 70, bottom: 60 },
    xAxis: { type: 'category', data: targets.map((t) => t.name) },
    yAxis: [
      { type: 'value', name: 'cold start (ms)' },
      { type: 'value', name: 'idle mem (MB)' },
    ],
    series: [
      { name: 'cold start (ms)', type: 'bar', data: targets.map((t) => t.coldStartMs ?? 0) },
      { name: 'idle mem (MB)', type: 'bar', yAxisIndex: 1, data: targets.map((t) => t.idleMemMB ?? 0) },
    ],
  }
}

export function memoryChart(agg, scenarioName) {
  return {
    title: { text: `Memory under load — ${scenarioName}`, left: 'center' },
    tooltip: {},
    legend: { bottom: 0 },
    grid: { left: 70, right: 30, bottom: 60 },
    xAxis: { type: 'value', name: 'seconds into run' },
    yAxis: { type: 'value', name: 'MB' },
    series: agg.targets.map((t, i) => ({
      name: t.name,
      type: 'line',
      showSymbol: false,
      itemStyle: { color: colorOf(t.name, i) },
      data: (t.scenarios[scenarioName]?.samples ?? []).map((s) => [s.t / 1000, s.memMB]),
    })),
  }
}
