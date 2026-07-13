import * as echarts from 'echarts'
import sharp from 'sharp'

export const LANG_COLORS = {
  'node-fastify': '#68a063',
  'go-gin': '#00add8',
  'rust-axum': '#dea584',
  'java-spring': '#f89820',
}

const colorOf = (name, i) => LANG_COLORS[name] ?? ['#5470c6', '#91cc75', '#fac858', '#ee6666'][i % 4]

export function renderSVG(option, { width = 900, height = 500 } = {}) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height })
  chart.setOption({ animation: false, ...option })
  const svg = chart.renderToSVGString()
  chart.dispose()
  return svg
}

export async function svgToPng(svg, outPath) {
  await sharp(Buffer.from(svg), { density: 150 }).png().toFile(outPath)
}

function barsByScenario(agg, title, yLabel, pick) {
  const scenarioNames = [...new Set(agg.targets.flatMap((t) => Object.keys(t.scenarios)))]
  return {
    title: { text: title, left: 'center' },
    tooltip: {},
    legend: { bottom: 0 },
    grid: { left: 70, right: 30, bottom: 60 },
    xAxis: { type: 'category', data: scenarioNames },
    yAxis: { type: 'value', name: yLabel },
    series: agg.targets.map((t, i) => ({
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

export function startupChart(agg) {
  return {
    title: { text: 'Cold start & idle memory', left: 'center' },
    tooltip: {},
    legend: { bottom: 0 },
    grid: { left: 70, right: 70, bottom: 60 },
    xAxis: { type: 'category', data: agg.targets.map((t) => t.name) },
    yAxis: [
      { type: 'value', name: 'cold start (ms)' },
      { type: 'value', name: 'idle mem (MB)' },
    ],
    series: [
      { name: 'cold start (ms)', type: 'bar', data: agg.targets.map((t) => t.coldStartMs ?? 0) },
      { name: 'idle mem (MB)', type: 'bar', yAxisIndex: 1, data: agg.targets.map((t) => t.idleMemMB ?? 0) },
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
