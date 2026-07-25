#!/usr/bin/env node
import { mkdir, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { aggregateRun } from './aggregate.js'
import { renderSVG, svgToPng, rpsChart, latencyChart, startupChart, memoryChart, scenarioChart } from './charts.js'
import { renderHtml } from './html.js'

async function newestRun() {
  const dirs = (await readdir('results', { withFileTypes: true }))
    .filter((d) => d.isDirectory() && d.name !== 'sample')
    .map((d) => d.name)
    .sort()
  if (dirs.length === 0) throw new Error('no runs found under results/ — run `pnpm bench` first')
  return path.join('results', dirs.at(-1))
}

const dir = process.argv[2] ?? (await newestRun())
const agg = await aggregateRun(dir)
const outDir = path.join(dir, 'report')
await mkdir(outDir, { recursive: true })

const scenarioNames = [...new Set(agg.targets.flatMap((t) => Object.keys(t.scenarios)))]
const charts = [
  ...scenarioNames.map((s) => [`scenario-${s}`, scenarioChart(agg, s)]),
  ['rps', rpsChart(agg)],
  ['latency-p95', latencyChart(agg, 'p95')],
  ['latency-p99', latencyChart(agg, 'p99')],
  ['startup', startupChart(agg)],
]
if (scenarioNames.length > 0) charts.push(['memory', memoryChart(agg, scenarioNames[0])])

const svgs = []
for (const [name, option] of charts) {
  const svg = renderSVG(option)
  svgs.push(svg)
  await svgToPng(svg, path.join(outDir, `${name}.png`))
}

const tableRows = agg.targets.flatMap((t) =>
  Object.entries(t.scenarios).map(([scenario, s]) => ({
    target: t.name,
    scenario,
    rps: s.rps?.toFixed(0),
    p50: s.p50?.toFixed(1),
    p95: s.p95?.toFixed(1),
    p99: s.p99?.toFixed(1),
    maxMemMB: s.maxMemMB?.toFixed(1),
  }))
)

await writeFile(path.join(outDir, 'report.html'), renderHtml({ meta: agg.meta, svgs, tableRows }))
console.log(`report -> ${outDir}/report.html + ${charts.length} PNGs`)
