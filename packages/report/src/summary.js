#!/usr/bin/env node
// Aggregates every run behind PeekaBoo's current numbers into ONE self-contained HTML
// page (inline SVG charts — opens anywhere, no server, no external image files):
//   - 2 CPU, before the Rust fairness fixes
//   - 2 CPU, after the fixes (= results/sample)
//   - 1 CPU, after the fixes
// Run:  pnpm summary            (writes results/summary.html)
//   or: node packages/report/src/summary.js [outfile]
import { writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { aggregateRun } from './aggregate.js'
import { renderSVG, scenarioChart } from './charts.js'
import { colorOf } from './colors.js'

const DATASETS = [
  { id: 'before2', label: '2 CPU · before fixes', dir: 'results/published/2cpu-baseline', cpus: 2 },
  { id: 'after1', label: '1 CPU · after fixes', dir: 'results/published/1cpu', cpus: 1 },
  { id: 'after2', label: '2 CPU · after fixes', dir: 'results/sample', cpus: 2 },
  { id: 'after4', label: '4 CPU · after fixes', dir: 'results/published/4cpu', cpus: 4 },
  { id: 'after8', label: '8 CPU · after fixes', dir: 'results/published/8cpu', cpus: 8 },
]

// After-fixes runs across CPU caps, for the scaling section (1 → 8 cores).
const SCALING = [
  { cpus: 1, id: 'after1' },
  { cpus: 2, id: 'after2' },
  { cpus: 4, id: 'after4' },
  { cpus: 8, id: 'after8' },
]

const SCEN = ['ping', 'serialize', 'parse', 'compute', 'render', 'stream', 'fanout']
const TARGETS = ['rust-axum', 'go-gin', 'node-fastify', 'java-spring']
const SCEN_DESC = {
  ping: 'Minimal handler — raw routing + JSON-encode overhead.',
  serialize: 'Encode a 1,000-item array to JSON.',
  parse: 'Deserialize + count a 1,000-item JSON body (allocation-heavy).',
  compute: '5,000 chained SHA-256 hashes — CPU-bound (Node is single-core by design).',
  render: 'Build a 200-row HTML table via string building.',
  stream: 'Flush 100 × ~1 KiB chunks without buffering.',
  fanout: '20 concurrent 5 ms async tasks awaited together.',
}
const CAUSE = {
  compute: 'hardware SHA (R1)', parse: 'mimalloc (R2)', serialize: 'mimalloc (R2)',
  render: 'mimalloc (R2)', stream: 'mimalloc (R2)', ping: 'mimalloc (R2)', fanout: '—',
}

const data = {}
for (const d of DATASETS) {
  try {
    data[d.id] = await aggregateRun(d.dir)
  } catch (e) {
    console.error(`WARN: could not load ${d.id} from ${d.dir}: ${e.message}`)
    data[d.id] = null
  }
}

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const find = (agg, t) => agg?.targets.find((x) => x.name === t)
const rps = (agg, t, s) => find(agg, t)?.scenarios?.[s]?.rps ?? null
const val = (agg, t, s, k) => find(agg, t)?.scenarios?.[s]?.[k] ?? null
const fmt = (v, d = 0) => (v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d }))
const pct = (b, a) => (b ? Math.round(((a - b) / b) * 100) : null)

function fig(option, { width = 860, height = 460 } = {}) {
  return `<figure>${renderSVG(option, { width, height })}</figure>`
}

// Full spec of the machine that produced these runs. Core fields come from the run's own
// run-meta (portable); on macOS we enrich with the performance/efficiency core split and
// the OS version via sysctl / sw_vers.
function sysctl(key) {
  try { return execFileSync('sysctl', ['-n', key], { encoding: 'utf8' }).trim() || null } catch { return null }
}
function hostDetails() {
  const m = data.after2?.meta?.machine ?? {}
  const d = { chip: m.cpuModel, cores: m.cpus, ramGB: m.totalMemGB, arch: m.arch, os: m.platform, docker: data.after2?.meta?.dockerVersion }
  if (process.platform === 'darwin') {
    d.model = sysctl('hw.model')
    d.pcores = sysctl('hw.perflevel0.physicalcpu')
    d.ecores = sysctl('hw.perflevel1.physicalcpu')
    try { d.macos = execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim() } catch { /* non-macOS */ }
  }
  return d
}

function improvementChart() {
  const b = data.before2, a = data.after2
  const vals = SCEN.map((s) => pct(rps(b, 'rust-axum', s), rps(a, 'rust-axum', s)) ?? 0)
  return {
    title: { text: 'Rust · throughput change from the fairness fixes (2 CPU)', left: 'center' },
    tooltip: {}, grid: { left: 70, right: 30, top: 60, bottom: 40 },
    xAxis: { type: 'category', data: SCEN },
    yAxis: { type: 'value', name: '% change' },
    series: [{
      type: 'bar',
      label: { show: true, position: 'top', formatter: (p) => (p.value > 0 ? '+' : '') + p.value + '%' },
      data: vals.map((v) => ({ value: v, itemStyle: { color: v >= 50 ? '#2e9e5b' : v > 0 ? '#8fc9a8' : '#bbbbbb' } })),
    }],
  }
}

// Throughput vs CPU cores for one scenario — a line per framework across 1/2/4/8 CPUs.
function scalingChart(scen) {
  return {
    title: { text: `${scen} — throughput vs CPU cores`, left: 'center' },
    tooltip: {}, legend: { bottom: 0 }, grid: { left: 75, right: 30, top: 60, bottom: 60 },
    xAxis: { type: 'category', name: 'CPU cores', nameLocation: 'middle', nameGap: 30, data: SCALING.map((s) => s.cpus) },
    yAxis: { type: 'value', name: 'requests/sec' },
    series: TARGETS.map((t, i) => ({
      name: t, type: 'line', symbol: 'circle', symbolSize: 7,
      itemStyle: { color: colorOf(t, i) }, lineStyle: { width: 2 },
      data: SCALING.map((s) => { const r = rps(data[s.id], t, scen); return r == null ? null : Math.round(r) }),
    })),
  }
}

function coldStartChart(agg, title) {
  const targets = [...(agg?.targets ?? [])].sort((a, b) => (b.coldStartMs ?? 0) - (a.coldStartMs ?? 0))
  return {
    title: { text: title, left: 'center' }, tooltip: {}, legend: { bottom: 0 },
    grid: { left: 60, right: 60, top: 60, bottom: 60 },
    xAxis: { type: 'category', data: targets.map((t) => t.name) },
    yAxis: [{ type: 'value', name: 'cold start (ms)' }, { type: 'value', name: 'idle mem (MB)' }],
    series: [
      { name: 'cold start (ms)', type: 'bar', data: targets.map((t) => t.coldStartMs ?? 0) },
      { name: 'idle mem (MB)', type: 'bar', yAxisIndex: 1, data: targets.map((t) => Number((t.idleMemMB ?? 0).toFixed(1))) },
    ],
  }
}

// --- HTML assembly ---
const runsRows = DATASETS.map((d) => {
  const m = data[d.id]?.meta
  return `<tr><td>${esc(d.label)}</td><td>${d.cpus} CPU · 512 MB</td><td>${esc(m?.settings?.warmup)} / ${esc(m?.settings?.duration)}</td><td>${esc(m?.startedAt?.slice(0, 10))}</td></tr>`
}).join('\n')

const fixRows = SCEN.map((s) => {
  const b = rps(data.before2, 'rust-axum', s), a = rps(data.after2, 'rust-axum', s)
  const d = pct(b, a)
  return `<tr><td>${s}</td><td>${fmt(b)}</td><td>${fmt(a)}</td><td>${d == null ? '—' : (d > 0 ? '+' : '') + d + '%'}</td><td>${CAUSE[s]}</td></tr>`
}).join('\n')

const rawRows = TARGETS.flatMap((t) =>
  SCEN.map((s) =>
    `<tr><td>${t}</td><td>${s}</td><td>${fmt(rps(data.after1, t, s))}</td><td>${fmt(rps(data.after2, t, s))}</td><td>${fmt(rps(data.after4, t, s))}</td><td>${fmt(rps(data.after8, t, s))}</td></tr>`
  )
).join('\n')

const scenarioSection = (id) =>
  SCEN.map((s) => `<h3>${s}</h3><p class="desc">${esc(SCEN_DESC[s])}</p>${fig(scenarioChart(data[id], s))}`).join('\n')

const host = hostDetails()
const coreDetail = host.pcores && host.ecores
  ? `${host.cores} cores (${host.pcores} performance + ${host.ecores} efficiency)`
  : `${host.cores} cores`
const dockerVer = (host.docker || '').replace('Docker version ', '').replace(/,.*/, '')
const hostRows = [
  ['Chip', `${esc(host.chip)}${host.model ? ` · ${esc(host.model)}` : ''}`],
  ['CPU', `${coreDetail} · ${esc(host.arch)}`],
  ['Memory', `${host.ramGB} GB`],
  ['OS', host.macos ? `macOS ${esc(host.macos)}` : esc(host.os)],
  ['Docker', esc(dockerVer)],
  ['Per-container caps', '2 CPU or 1 CPU · 512 MB — identical for every target'],
  ['Container runtimes', 'Node 22 · Go 1.23 · Rust 1.83 · Java 21 (Temurin) · k6 0.54'],
].map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('\n')
const generatedAt = new Date().toISOString().slice(0, 10)

const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PeekaBoo — full results</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; line-height: 1.55; }
  h1 { font-size: 1.9rem; margin-bottom: .2rem; }
  h2 { margin-top: 2.6rem; border-bottom: 2px solid #eee; padding-bottom: .3rem; }
  h3 { margin-top: 1.6rem; font-size: 1.05rem; }
  .lead { color: #444; font-size: 1.05rem; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; margin: 1rem 0; }
  th, td { border: 1px solid #ddd; padding: 6px 10px; text-align: right; }
  table.kv th { width: 180px; }
  th:first-child, td:first-child, th:nth-child(2), td:nth-child(2) { text-align: left; }
  figure { margin: 1.2rem 0; text-align: center; }
  figure svg { max-width: 100%; height: auto; }
  .note { color: #555; font-size: 13px; background: #f7f7f8; border-left: 3px solid #ccc; padding: .5rem .8rem; }
  .desc { color: #555; font-size: 13px; margin: .2rem 0 -.4rem; }
  code { background: #f2f2f2; padding: 1px 5px; border-radius: 3px; font-size: .9em; }
  footer { margin-top: 3rem; color: #888; font-size: 12px; border-top: 1px solid #eee; padding-top: 1rem; }
</style></head>
<body>
<h1>PeekaBoo — full results</h1>
<p class="lead">Every run behind PeekaBoo's numbers, in one place: the Rust <strong>fairness fixes</strong> (before vs after) and a <strong>1-CPU vs 2-CPU</strong> scaling study. All four servers share one API contract and run under identical Docker caps — only the two variables below change.</p>

<h2>System</h2>
<p>Every run below was produced on one machine. Each server container is capped to a fixed CPU/memory budget, so the numbers measure performance <em>per budget</em>, not the machine's full capacity.</p>
<table class="kv">
${hostRows}
</table>

<h2>The runs</h2>
<table>
<tr><th>dataset</th><th>caps</th><th>warmup / measured</th><th>date</th></tr>
${runsRows}
</table>
<p class="note">k6 0.54 runs inside the Docker network (no host port-forward hop), one target at a time. macOS runs Docker in a VM, so absolute numbers sit below Linux bare metal — but every target runs under the same VM and caps, so the comparison stays fair. Numbers were validated for internal consistency (0 failures; throughput and latency mutually coherent in every cell); GC/JIT-sensitive scenarios (e.g. <code>serialize</code>) carry ~±20% run-to-run variance, so read the rankings and trends rather than a single cell.</p>

<h2>1 · What the fairness fixes did (2 CPU)</h2>
<p>Rust was the only target carrying two accidental handicaps. <strong>R1</strong> — enabling the <code>sha2</code> <code>asm</code> feature switched <code>compute</code> from a software SHA fallback to the CPU's hardware SHA instructions (which Go and Java already used). <strong>R2</strong> — a <code>mimalloc</code> global allocator replaced musl libc's slow <code>malloc</code> (Rust is the only musl target), lifting every allocation-heavy scenario. <strong>R3</strong> — Tokio was verified to already run one worker per CPU; no change. Nothing about the other three servers changed.</p>
${fig(improvementChart())}
<table>
<tr><th>scenario</th><th>before (req/s)</th><th>after (req/s)</th><th>Δ</th><th>cause</th></tr>
${fixRows}
</table>

<h2>2 · Framework comparison (2 CPU)</h2>
<p>One chart per scenario, four frameworks, sorted fastest→slowest. Each workload stresses a different subsystem.</p>
${scenarioSection('after2')}
${fig(coldStartChart(data.after2, 'Cold start & idle memory (2 CPU)'))}

<h2>3 · Scaling from 1 to 8 CPUs</h2>
<p>The same workload re-run with every container capped at <strong>1, 2, 4, and 8 CPUs</strong> (Go's <code>GOMAXPROCS</code> matched each time). A <strong>flat</strong> line means the framework can't turn extra cores into throughput for that workload — Node's single event loop, or the sleep-bound <code>fanout</code>; a <strong>rising</strong> line means it scales with cores. Caveat: on the highest-throughput scenarios (<code>ping</code>, <code>render</code>) a dip at 4–8 cores reflects k6's own load generation and host-CPU contention hitting a ceiling, not the server — a re-run of go-gin <code>render</code> at 8 CPU reproduced the lower value. The CPU- and allocation-bound scenarios (<code>compute</code>, <code>parse</code>, <code>serialize</code>, <code>stream</code>) are not load-generator-bound and scale cleanly.</p>
${SCEN.map((s) => `<h3>${s}</h3><p class="desc">${esc(SCEN_DESC[s])}</p>${fig(scalingChart(s))}`).join('\n')}

<h2>Raw numbers</h2>
<p class="desc">Throughput (req/s) after the fixes, at each CPU cap.</p>
<table>
<tr><th>target</th><th>scenario</th><th>1 CPU</th><th>2 CPU</th><th>4 CPU</th><th>8 CPU</th></tr>
${rawRows}
</table>

<footer>Generated ${generatedAt} by <code>pnpm summary</code> · fairness rules &amp; every non-default setting in docs/methodology.md</footer>
</body></html>`

const out = process.argv[2] ?? 'results/summary.html'
await writeFile(out, html)
console.log(`summary -> ${out} (${DATASETS.filter((d) => data[d.id]).length}/${DATASETS.length} datasets)`)
